import {
  Injectable,
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';
import { google } from 'googleapis';

import { PrismaService } from '../prisma/prisma.service';
import { VerifyGooglePurchaseDto } from './dto/initialize-payment.dto';
import { getCreditProduct } from './credit-products';

@Injectable()
export class PaymentsService {
  private publisher: ReturnType<typeof google.androidpublisher>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {
    const credentialsJson = this.configService.get<string>(
      'GOOGLE_PLAY_SERVICE_ACCOUNT_JSON',
    );

    if (credentialsJson) {
      try {
        const credentials = JSON.parse(credentialsJson);

        const auth = new google.auth.GoogleAuth({
          credentials,
          scopes: [
            'https://www.googleapis.com/auth/androidpublisher',
          ],
        });

        this.publisher = google.androidpublisher({
          version: 'v3',
          auth,
        });
      } catch {
        throw new InternalServerErrorException(
          'Google Play service account configuration is invalid.',
        );
      }
    }
  }

  // Retrieve the user's credit wallet.
  async getWallet(userId: string) {
    const wallet = await this.prisma.creditWallet.findUnique({
      where: { userId },
      select: {
        id: true,
        aiCredits: true,
        advertisingCredits: true,
        updatedAt: true,
      },
    });

    if (!wallet) {
      throw new NotFoundException('Credit wallet not found.');
    }

    return wallet;
  }

  // Retrieve the user's transaction history.
  async getTransactions(userId: string) {
    const transactions = await this.prisma.creditTransaction.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        creditType: true,
        transactionType: true,
        amount: true,
        balanceAfter: true,
        description: true,
        createdAt: true,
      },
    });

    return {
      transactions,
      count: transactions.length,
    };
  }

  // Verify a Google Play purchase and allocate credits.
  async verifyGooglePurchase(
    userId: string,
    dto: VerifyGooglePurchaseDto,
  ) {
    if (!this.publisher) {
      throw new InternalServerErrorException(
        'Google Play verification is not configured.',
      );
    }

    const packageName = this.configService.get<string>(
      'GOOGLE_PLAY_PACKAGE_NAME',
    );

    if (!packageName) {
      throw new InternalServerErrorException(
        'Google Play package name is not configured.',
      );
    }

    const product = getCreditProduct(dto.productId);

    if (!product) {
      throw new BadRequestException(
        'This Google Play product is not recognised.',
      );
    }

    // Check whether this purchase token has already been processed.
    const existingPayment = await this.prisma.payment.findUnique({
      where: { purchaseToken: dto.purchaseToken },
    });

    if (existingPayment) {
      if (existingPayment.userId !== userId) {
        throw new ConflictException(
          'This purchase has already been used by another account.',
        );
      }

      if (existingPayment.productId !== dto.productId) {
        throw new ConflictException(
          'The purchase token does not match this product.',
        );
      }

      // Retry consumption if the original consumption request failed.
      await this.consumeGooglePurchase(
        packageName,
        dto.productId,
        dto.purchaseToken,
      );

      return {
        success: true,
        alreadyProcessed: true,
        message: 'This purchase has already been credited.',
        wallet: await this.getWallet(userId),
      };
    }

    let googlePurchase;

    try {
      const response = await this.publisher.purchases.products.get({
        packageName,
        productId: dto.productId,
        token: dto.purchaseToken,
      });

      googlePurchase = response.data;
    } catch {
      throw new BadRequestException(
        'Google could not verify this purchase. Please try again.',
      );
    }

    // Google purchaseState: 0 = purchased, 1 = canceled, 2 = pending.
    if (googlePurchase.purchaseState !== 0) {
      throw new BadRequestException(
        'This purchase has not been successfully completed.',
      );
    }

    // Only process purchases that have not already been consumed.
    if (googlePurchase.consumptionState === 1) {
      throw new ConflictException(
        'This Google Play purchase has already been consumed.',
      );
    }

    const purchaseTime = googlePurchase.purchaseTimeMillis
      ? new Date(Number(googlePurchase.purchaseTimeMillis))
      : null;

    const orderId = googlePurchase.orderId ?? null;

    let wallet;

    try {
      wallet = await this.prisma.$transaction(async (tx) => {
        // Create the payment record first.
        // The unique purchase token prevents duplicate credit allocation.
        const payment = await tx.payment.create({
          data: {
            userId,
            provider: 'GOOGLE_PLAY',
            productId: product.productId,
            purchaseToken: dto.purchaseToken,
            orderId,
            purchaseTime,
            status: 'COMPLETED',
            creditsPurchased: product.credits,
            creditType: product.creditType,
          },
        });

        // Ensure the wallet exists.
        const currentWallet = await tx.creditWallet.upsert({
          where: { userId },
          create: { userId },
          update: {},
        });

        // Allocate the purchased credits.
        const updatedWallet = await tx.creditWallet.update({
          where: { userId },
          data:
            product.creditType === 'AI'
              ? {
                  aiCredits: {
                    increment: product.credits,
                  },
                }
              : {
                  advertisingCredits: {
                    increment: product.credits,
                  },
                },
        });

        const balanceAfter =
          product.creditType === 'AI'
            ? updatedWallet.aiCredits
            : updatedWallet.advertisingCredits;

        // Record the credit transaction.
        await tx.creditTransaction.create({
          data: {
            userId,
            walletId: currentWallet.id,
            paymentId: payment.id,
            creditType: product.creditType,
            transactionType: 'PURCHASE',
            amount: product.credits,
            balanceAfter,
            description: `Google Play purchase: ${product.productId}`,
          },
        });

        return updatedWallet;
      });
    } catch (error) {
      // A concurrent verification may have inserted the same token.
      const duplicate = await this.prisma.payment.findUnique({
        where: { purchaseToken: dto.purchaseToken },
      });

      if (duplicate) {
        throw new ConflictException(
          'This purchase has already been processed.',
        );
      }

      throw error;
    }

    // Consume only after the database transaction has committed.
    // If consumption fails, the recorded purchase can retry consumption.
    await this.consumeGooglePurchase(
      packageName,
      dto.productId,
      dto.purchaseToken,
    );

    return {
      success: true,
      alreadyProcessed: false,
      message: 'Purchase verified and credits allocated successfully.',
      creditsAdded: product.credits,
      creditType: product.creditType,
      wallet: {
        aiCredits: wallet.aiCredits,
        advertisingCredits: wallet.advertisingCredits,
      },
    };
  }

  // Consume a successfully processed Google Play product.
  private async consumeGooglePurchase(
    packageName: string,
    productId: string,
    purchaseToken: string,
  ) {
    try {
      await this.publisher.purchases.products.consume({
        packageName,
        productId,
        token: purchaseToken,
      });
    } catch {
      // Credits have already been allocated.
      // A later verification retry can attempt consumption again.
    }
  }
}