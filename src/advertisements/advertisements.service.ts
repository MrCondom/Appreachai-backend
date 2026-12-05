import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateAdvertisementDto } from './dto/create-advertisement.dto';
import { getAdvertisingPackage } from './advertising-packages';

@Injectable()
export class AdvertisementsService {
  constructor(private readonly prisma: PrismaService) {}

  async createAdvertisement(
    userId: string,
    dto: CreateAdvertisementDto,
  ) {
    const selectedPackage = getAdvertisingPackage(dto.durationHours);

    if (!selectedPackage) {
      throw new BadRequestException('Invalid advertising package.');
    }

    return this.prisma.$transaction(async (tx) => {
      // Confirm that this app belongs to the requesting user.
      const userApp = await tx.userApp.findUnique({
        where: {
          userId_appId: {
            userId,
            appId: dto.appId,
          },
        },
      });

      if (!userApp) {
        throw new NotFoundException(
          'This app is not registered in your account.',
        );
      }

      // Check the user's advertising wallet.
      const wallet = await tx.creditWallet.findUnique({
        where: { userId },
      });

      if (!wallet) {
        throw new NotFoundException('Credit wallet not found.');
      }

      // Deduct credits only if the balance is sufficient.
      const deduction = await tx.creditWallet.updateMany({
        where: {
          userId,
          advertisingCredits: {
            gte: selectedPackage.credits,
          },
        },
        data: {
          advertisingCredits: {
            decrement: selectedPackage.credits,
          },
        },
      });

      if (deduction.count !== 1) {
        throw new BadRequestException(
          'Insufficient advertising credits.',
        );
      }

      const updatedWallet = await tx.creditWallet.findUniqueOrThrow({
        where: { userId },
      });

      // Create the advertisement for admin review.
      const advertisement = await tx.advertisement.create({
        data: {
          appId: dto.appId,
          userId,
          status: 'PENDING',
          creditsSpent: selectedPackage.credits,
          durationHours: selectedPackage.durationHours,
        },
        include: {
          app: {
            select: {
              id: true,
              title: true,
              packageName: true,
              iconUrl: true,
            },
          },
        },
      });

      // Record the credit deduction in the transaction ledger.
      await tx.creditTransaction.create({
        data: {
          userId,
          walletId: updatedWallet.id,
          creditType: 'ADVERTISING',
          transactionType: 'SPEND',
          amount: -selectedPackage.credits,
          balanceAfter: updatedWallet.advertisingCredits,
          description: `Advertisement package: ${selectedPackage.label}`,
        },
      });

      return {
        message: 'Advertisement submitted for admin approval.',
        advertisement,
        creditsSpent: selectedPackage.credits,
        advertisingCreditsRemaining: updatedWallet.advertisingCredits,
      };
    });
  }

  async getMyAdvertisements(userId: string) {
    const advertisements = await this.prisma.advertisement.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: {
        app: {
          select: {
            id: true,
            title: true,
            packageName: true,
            iconUrl: true,
          },
        },
      },
    });

    return {
      count: advertisements.length,
      advertisements,
    };
  }

  async getMyAdvertisement(userId: string, advertisementId: string) {
    const advertisement = await this.prisma.advertisement.findFirst({
      where: {
        id: advertisementId,
        userId,
      },
      include: {
        app: {
          select: {
            id: true,
            title: true,
            packageName: true,
            iconUrl: true,
          },
        },
        interactions: {
          select: {
            interactionType: true,
            createdAt: true,
          },
          orderBy: {
            createdAt: 'desc',
          },
        },
      },
    });

    if (!advertisement) {
      throw new NotFoundException('Advertisement not found.');
    }

    return advertisement;
  }

  async getAllAdvertisements() {
    return this.prisma.advertisement.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        app: {
          select: {
            id: true,
            title: true,
            packageName: true,
            iconUrl: true,
          },
        },
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });
  }

  async approveAdvertisement(
    adminId: string,
    advertisementId: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const now = new Date();

      const advertisement = await tx.advertisement.findUnique({
        where: { id: advertisementId },
      });

      if (!advertisement) {
        throw new NotFoundException('Advertisement not found.');
      }

      if (advertisement.status !== 'PENDING') {
        throw new BadRequestException(
          'Only pending advertisements can be approved.',
        );
      }

      const result = await tx.advertisement.updateMany({
        where: {
          id: advertisementId,
          status: 'PENDING',
        },
        data: {
          status: 'ACTIVE',
          startsAt: now,
          endsAt: new Date(
            now.getTime() + advertisement.durationHours * 60 * 60 * 1000,
          ),
        },
      });

      if (result.count !== 1) {
        throw new BadRequestException(
          'This advertisement has already been processed.',
        );
      }

      await tx.adminActivity.create({
        data: {
          adminId,
          action: 'APPROVE_ADVERTISEMENT',
          targetType: 'ADVERTISEMENT',
          targetId: advertisementId,
          description: 'Advertisement approved and activated.',
        },
      });

      return tx.advertisement.findUnique({
        where: { id: advertisementId },
        include: {
          app: {
            select: {
              id: true,
              title: true,
              packageName: true,
            },
          },
        },
      });
    });
  }

  async rejectAdvertisement(
    adminId: string,
    advertisementId: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const advertisement = await tx.advertisement.findUnique({
        where: { id: advertisementId },
      });

      if (!advertisement) {
        throw new NotFoundException('Advertisement not found.');
      }

      if (advertisement.status !== 'PENDING') {
        throw new BadRequestException(
          'Only pending advertisements can be rejected.',
        );
      }

      const result = await tx.advertisement.updateMany({
        where: {
          id: advertisementId,
          status: 'PENDING',
        },
        data: {
          status: 'REJECTED',
        },
      });

      if (result.count !== 1) {
        throw new BadRequestException(
          'This advertisement has already been processed.',
        );
      }

      const wallet = await tx.creditWallet.update({
        where: {
          userId: advertisement.userId,
        },
        data: {
          advertisingCredits: {
            increment: advertisement.creditsSpent,
          },
        },
      });

      await tx.creditTransaction.create({
        data: {
          userId: advertisement.userId,
          walletId: wallet.id,
          creditType: 'ADVERTISING',
          transactionType: 'REFUND',
          amount: advertisement.creditsSpent,
          balanceAfter: wallet.advertisingCredits,
          description: `Refund for rejected advertisement ${advertisement.id}`,
        },
      });

      await tx.adminActivity.create({
        data: {
          adminId,
          action: 'REJECT_ADVERTISEMENT',
          targetType: 'ADVERTISEMENT',
          targetId: advertisementId,
          description: `Advertisement rejected. ${advertisement.creditsSpent} advertising credits refunded.`,
        },
      });

      return {
        message: 'Advertisement rejected and credits refunded.',
        advertisementId,
        creditsRefunded: advertisement.creditsSpent,
        advertisingCreditsRemaining: wallet.advertisingCredits,
      };
    });
  }

  // Mark advertisements as expired when their promotion period ends.
  async expireAdvertisements() {
    const now = new Date();

    const result = await this.prisma.advertisement.updateMany({
      where: {
        status: 'ACTIVE',
        endsAt: {
          lte: now,
        },
      },
      data: {
        status: 'EXPIRED',
      },
    });

    return result.count;
  }

  // Return active advertisements in batches of five.
  async getActiveAdvertisements(page = 1) {
    await this.expireAdvertisements();

    const now = new Date();
    const pageSize = 5;

    const currentPage = Math.max(1, Math.floor(page));

    const where = {
      status: 'ACTIVE' as const,
      startsAt: {
        lte: now,
      },
      endsAt: {
        gt: now,
      },
    };

    const [advertisements, totalCount] = await Promise.all([
      this.prisma.advertisement.findMany({
        where,
        skip: (currentPage - 1) * pageSize,
        take: pageSize,
        orderBy: {
          startsAt: 'desc',
        },
        include: {
          app: {
            select: {
              id: true,
              title: true,
              packageName: true,
              iconUrl: true,
              developer: true,
              description: true,
              rating: true,
            },
          },
        },
      }),

      this.prisma.advertisement.count({ where }),
    ]);

    return {
      count: totalCount,
      page: currentPage,
      pageSize,
      hasMore: currentPage * pageSize < totalCount,
      advertisements,
    };
  }

  async recordInteraction(
    userId: string,
    advertisementId: string,
    interactionType: string,
  ) {
    const now = new Date();

    const advertisement = await this.prisma.advertisement.findFirst({
      where: {
        id: advertisementId,
        status: 'ACTIVE',
        startsAt: { lte: now },
        endsAt: { gt: now },
      },
    });

    if (!advertisement) {
      throw new NotFoundException(
        'This advertisement is not currently available.',
      );
    }

    if (advertisement.userId === userId) {
      throw new BadRequestException(
        'You cannot record interactions with your own advertisement.',
      );
    }

    const interaction = await this.prisma.advertisementInteraction.create({
      data: {
        advertisementId,
        userId,
        interactionType,
      },
    });

    return {
      message: 'Advertisement interaction recorded.',
      interaction,
    };
  }

  async getAdvertisementStatistics(
    userId: string,
    advertisementId: string,
  ) {
    const advertisement = await this.prisma.advertisement.findFirst({
      where: {
        id: advertisementId,
        userId,
      },
      select: {
        id: true,
        status: true,
        durationHours: true,
        creditsSpent: true,
        startsAt: true,
        endsAt: true,
        interactions: {
          select: {
            interactionType: true,
          },
        },
      },
    });

    if (!advertisement) {
      throw new NotFoundException('Advertisement not found.');
    }

    const views = advertisement.interactions.filter(
      (item) => item.interactionType === 'VIEW',
    ).length;

    const clicks = advertisement.interactions.filter(
      (item) => item.interactionType === 'CLICK',
    ).length;

    return {
      advertisementId: advertisement.id,
      status: advertisement.status,
      durationHours: advertisement.durationHours,
      creditsSpent: advertisement.creditsSpent,
      startsAt: advertisement.startsAt,
      endsAt: advertisement.endsAt,
      views,
      clicks,
      clickThroughRate:
        views > 0 ? Number(((clicks / views) * 100).toFixed(2)) : 0,
    };
  }
}
