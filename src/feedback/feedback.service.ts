import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { SubmitFeedbackDto } from './dto/submit-feedback.dto';
import { ReviewFeedbackDto } from './dto/review-feedback.dto';

@Injectable()
export class FeedbackService {
  constructor(private readonly prisma: PrismaService) {}

  // Submit private feedback about a registered app.
  async submitFeedback(
    userId: string,
    dto: SubmitFeedbackDto,
  ) {
    const userApp = await this.prisma.userApp.findUnique({
      where: {
        userId_appId: {
          userId,
          appId: dto.appId,
        },
      },
    });

    if (!userApp) {
      throw new NotFoundException(
        'You can only submit feedback for apps registered in your account.',
      );
    }

    const feedback = await this.prisma.appFeedback.create({
      data: {
        appId: dto.appId,
        userId,
        feedback: dto.feedback.trim(),
        status: 'PENDING',
      },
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

    return {
      message: 'Your private feedback has been submitted for review.',
      feedback,
    };
  }

  // View feedback submitted by the logged-in user.
  async getMyFeedback(userId: string) {
    const feedback = await this.prisma.appFeedback.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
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

    return {
      count: feedback.length,
      feedback,
    };
  }

  // View one feedback submission belonging to the logged-in user.
  async getMyFeedbackById(
    userId: string,
    feedbackId: string,
  ) {
    const feedback = await this.prisma.appFeedback.findFirst({
      where: {
        id: feedbackId,
        userId,
      },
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

    if (!feedback) {
      throw new NotFoundException('Feedback not found.');
    }

    return feedback;
  }

  // ADMIN: View all feedback submissions.
  async getAllFeedback(status?: string) {
    const allowedStatuses = [
      'PENDING',
      'APPROVED',
      'REJECTED',
    ];

    if (status && !allowedStatuses.includes(status)) {
      throw new BadRequestException('Invalid feedback status.');
    }

    const feedback = await this.prisma.appFeedback.findMany({
      where: status ? { status } : undefined,
      orderBy: { createdAt: 'desc' },
      include: {
        app: {
          select: {
            id: true,
            title: true,
            packageName: true,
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

    return {
      count: feedback.length,
      feedback,
    };
  }

  // ADMIN: Approve or reject feedback and optionally award credits.
  async reviewFeedback(
    adminId: string,
    feedbackId: string,
    dto: ReviewFeedbackDto,
  ) {
    const rewardCredits =
      dto.status === 'APPROVED'
        ? (dto.rewardCredits ?? 0)
        : 0;

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.appFeedback.findUnique({
        where: { id: feedbackId },
      });

      if (!existing) {
        throw new NotFoundException('Feedback not found.');
      }

      if (existing.status !== 'PENDING') {
        throw new BadRequestException(
          'This feedback has already been reviewed.',
        );
      }

      // Claim the pending submission to prevent duplicate rewards.
      const claimed = await tx.appFeedback.updateMany({
        where: {
          id: feedbackId,
          status: 'PENDING',
        },
        data: {
          status: dto.status,
          reviewedById: adminId,
          reviewedAt: new Date(),
          rewardCredits,
          rewardIssued: rewardCredits > 0,
        },
      });

      if (claimed.count !== 1) {
        throw new BadRequestException(
          'This feedback has already been reviewed.',
        );
      }

      let walletBalance: number | null = null;

      if (rewardCredits > 0) {
        const wallet = await tx.creditWallet.upsert({
          where: {
            userId: existing.userId,
          },
          create: {
            userId: existing.userId,
            aiCredits: 0,
            advertisingCredits: rewardCredits,
          },
          update: {
            advertisingCredits: {
              increment: rewardCredits,
            },
          },
        });

        walletBalance = wallet.advertisingCredits;

        await tx.creditTransaction.create({
          data: {
            userId: existing.userId,
            walletId: wallet.id,
            creditType: 'ADVERTISING',
            transactionType: 'BONUS',
            amount: rewardCredits,
            balanceAfter: wallet.advertisingCredits,
            description: `Private app feedback reward for submission ${feedbackId}`,
          },
        });
      }

      await tx.adminActivity.create({
        data: {
          adminId,
          action: dto.status === 'APPROVED'
            ? 'APPROVE_APP_FEEDBACK'
            : 'REJECT_APP_FEEDBACK',
          targetType: 'APP_FEEDBACK',
          targetId: feedbackId,
          description: rewardCredits > 0
            ? `Feedback approved and ${rewardCredits} advertising credits awarded.`
            : `Feedback ${dto.status.toLowerCase()}.`,
        },
      });

      return {
        message: rewardCredits > 0
          ? 'Feedback approved and advertising credits awarded.'
          : `Feedback ${dto.status.toLowerCase()} successfully.`,
        feedbackId,
        status: dto.status,
        rewardCredits,
        advertisingCreditsRemaining: walletBalance,
      };
    });
  }
}
