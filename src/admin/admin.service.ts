import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '@prisma/client';

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  async getDashboard() {
    const now = new Date();
  
    const [
      totalUsers,
      activeUsers,
      suspendedUsers,
      totalApps,
      totalAIReports,
      pendingRefreshRequests,
      completedRefreshRequests,
      failedRefreshRequests,
      pendingAdvertisements,
      activeAdvertisements,
      expiredAdvertisements,
      rejectedAdvertisements,
      pendingFeedback,
      approvedFeedback,
      creditTotals,
    ] = await Promise.all([
      this.prisma.user.count(),
  
      this.prisma.user.count({
        where: { status: 'ACTIVE' },
      }),
  
      this.prisma.user.count({
        where: { status: 'SUSPENDED' },
      }),
  
      this.prisma.app.count(),
  
      this.prisma.aIReport.count(),
  
      this.prisma.refreshRequest.count({
        where: { status: 'PENDING' },
      }),
  
      this.prisma.refreshRequest.count({
        where: { status: 'COMPLETED' },
      }),
  
      this.prisma.refreshRequest.count({
        where: { status: 'FAILED' },
      }),
  
      this.prisma.advertisement.count({
        where: { status: 'PENDING' },
      }),
  
      this.prisma.advertisement.count({
        where: {
          status: 'ACTIVE',
          startsAt: { lte: now },
          endsAt: { gt: now },
        },
      }),
  
      this.prisma.advertisement.count({
        where: {
          OR: [
            { status: 'EXPIRED' },
            {
              status: 'ACTIVE',
              endsAt: { lte: now },
            },
          ],
        },
      }),
  
      this.prisma.advertisement.count({
        where: { status: 'REJECTED' },
      }),
  
      this.prisma.appFeedback.count({
        where: { status: 'PENDING' },
      }),
  
      this.prisma.appFeedback.count({
        where: { status: 'APPROVED' },
      }),
  
      this.prisma.creditWallet.aggregate({
        _sum: {
          aiCredits: true,
          advertisingCredits: true,
        },
      }),
    ]);
  
    return {
      users: {
        total: totalUsers,
        active: activeUsers,
        suspended: suspendedUsers,
      },
  
      apps: {
        total: totalApps,
      },
  
      ai: {
        totalReports: totalAIReports,
        creditsInCirculation: creditTotals._sum.aiCredits ?? 0,
      },
  
      refreshRequests: {
        pending: pendingRefreshRequests,
        completed: completedRefreshRequests,
        failed: failedRefreshRequests,
      },
  
      advertisements: {
        pending: pendingAdvertisements,
        active: activeAdvertisements,
        expired: expiredAdvertisements,
        rejected: rejectedAdvertisements,
      },
  
      feedback: {
        pending: pendingFeedback,
        approved: approvedFeedback,
      },
  
      advertisingCreditsInCirculation:
        creditTotals._sum.advertisingCredits ?? 0,
  
      generatedAt: now,
    };
  }

  // View and search registered users.
  async getUsers(
    page = 1,
    limit = 20,
    search?: string,
    status?: string,
  ) {
    page = Math.max(1, Math.floor(page) || 1);
    limit = Math.min(100, Math.max(1, Math.floor(limit) || 20));

    const allowedStatuses = [
      'ACTIVE',
      'SUSPENDED',
      'INACTIVE',
    ];

    if (status && !allowedStatuses.includes(status)) {
      throw new BadRequestException('Invalid user status.');
    }

    const searchTerm = search?.trim();
    
    const where: Prisma.UserWhereInput = {
      ...(status ? { status } : {}),
      ...(searchTerm
        ? {
            OR: [
              {
                email: {
                  contains: searchTerm,
                },
              },
              {
                name: {
                  contains: searchTerm,
                },
              },
            ],
          }
        : {}),
    };

    const [users, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        orderBy: {
          createdAt: 'desc',
        },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          email: true,
          name: true,
          picture: true,
          role: true,
          status: true,
          interfaceLanguage: true,
          createdAt: true,
          creditWallet: {
            select: {
              aiCredits: true,
              advertisingCredits: true,
            },
          },
          _count: {
            select: {
              apps: true,
              aiReports: true,
              advertisements: true,
              feedbackSubmitted: true,
            },
          },
        },
      }),

      this.prisma.user.count({ where }),
    ]);

    return {
      users,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  // View one user's complete administrative profile.
  async getUserById(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        picture: true,
        role: true,
        status: true,
        interfaceLanguage: true,
        createdAt: true,
        updatedAt: true,
        creditWallet: true,
        apps: {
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
        },
        aiReports: {
          select: {
            id: true,
            analysisType: true,
            creditsCharged: true,
            status: true,
            createdAt: true,
          },
          orderBy: {
            createdAt: 'desc',
          },
          take: 20,
        },
        advertisements: {
          select: {
            id: true,
            status: true,
            creditsSpent: true,
            createdAt: true,
          },
          orderBy: {
            createdAt: 'desc',
          },
          take: 20,
        },
        _count: {
          select: {
            creditTransactions: true,
            feedbackSubmitted: true,
            refreshRequests: true,
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('User not found.');
    }

    return user;
  }

  // Suspend or reactivate a user account.
  async updateUserStatus(
    adminId: string,
    userId: string,
    status: string,
  ) {
    if (!['ACTIVE', 'SUSPENDED'].includes(status)) {
      throw new BadRequestException(
        'Only ACTIVE and SUSPENDED status values are allowed.',
      );
    }

    if (adminId === userId) {
      throw new BadRequestException(
        'You cannot change your own account status.',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({
        where: { id: userId },
      });

      if (!user) {
        throw new NotFoundException('User not found.');
      }

      if (user.role === 'ADMIN') {
        throw new BadRequestException(
          'Administrator accounts cannot be modified through user management.',
        );
      }

      if (user.status === status) {
        throw new BadRequestException(
          `This user is already ${status.toLowerCase()}.`,
        );
      }

      await tx.user.update({
        where: { id: userId },
        data: { status },
      });

      await tx.adminActivity.create({
        data: {
          adminId,
          action:
            status === 'SUSPENDED'
              ? 'SUSPEND_USER'
              : 'REACTIVATE_USER',
          targetType: 'USER',
          targetId: userId,
          description: `User account status changed from ${user.status} to ${status}.`,
        },
      });

      return {
        message: `User account ${status.toLowerCase()} successfully.`,
        userId,
        previousStatus: user.status,
        newStatus: status,
      };
    });
  }

  // List and search all apps registered on AppReach AI.
  async getApps(
    page = 1,
    limit = 20,
    search?: string,
  ) {
    page = Math.max(1, Math.floor(page) || 1);
    limit = Math.min(100, Math.max(1, Math.floor(limit) || 20));

    const searchTerm = search?.trim();
    
    const where: Prisma.AppWhereInput = searchTerm
      ? {
          OR: [
            { title: { contains: searchTerm } },
            { packageName: { contains: searchTerm } },
            { developer: { contains: searchTerm } },
          ],
        }
      : {};
    
    const [apps, total] = await Promise.all([
      this.prisma.app.findMany({
        where,
        orderBy: {
          createdAt: 'desc',
        },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          _count: {
            select: {
              users: true,
              snapshots: true,
              refreshRequests: true,
              aiReports: true,
              advertisements: true,
              feedback: true,
            },
          },
        },
      }),

      this.prisma.app.count({ where }),
    ]);

    return {
      apps,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  // View an individual app and its administrative information.
  async getAppById(appId: string) {
    const app = await this.prisma.app.findUnique({
      where: { id: appId },
      include: {
        users: {
          include: {
            user: {
              select: {
                id: true,
                name: true,
                email: true,
                status: true,
              },
            },
          },
        },
        snapshots: {
          orderBy: {
            fetchedAt: 'desc',
          },
          take: 10,
        },
        refreshRequests: {
          orderBy: {
            requestedAt: 'desc',
          },
          take: 20,
          include: {
            user: {
              select: {
                id: true,
                name: true,
                email: true,
              },
            },
          },
        },
        aiReports: {
          orderBy: {
            createdAt: 'desc',
          },
          take: 20,
          select: {
            id: true,
            analysisType: true,
            language: true,
            creditsCharged: true,
            status: true,
            createdAt: true,
          },
        },
        advertisements: {
          orderBy: {
            createdAt: 'desc',
          },
          take: 20,
          select: {
            id: true,
            status: true,
            creditsSpent: true,
            durationHours: true,
            startsAt: true,
            endsAt: true,
            createdAt: true,
          },
        },
        feedback: {
          orderBy: {
            createdAt: 'desc',
          },
          take: 20,
          select: {
            id: true,
            feedback: true,
            status: true,
            createdAt: true,
          },
        },
        _count: {
          select: {
            users: true,
            snapshots: true,
            refreshRequests: true,
            aiReports: true,
            advertisements: true,
            feedback: true,
          },
        },
      },
    });

    if (!app) {
      throw new NotFoundException('App not found.');
    }

    return app;
  }

  // Grant or deduct user credits.
  async adjustUserCredits(
    adminId: string,
    userId: string,
    creditType: string,
    action: string,
    amount: number,
    description?: string,
  ) {
    if (!['AI', 'ADVERTISING'].includes(creditType)) {
      throw new BadRequestException('Invalid credit type.');
    }
  
    if (!['GRANT', 'DEDUCT'].includes(action)) {
      throw new BadRequestException('Invalid credit action.');
    }
  
    if (
      !Number.isSafeInteger(amount) ||
      amount < 1 ||
      amount > 1000000
    ) {
      throw new BadRequestException('Invalid credit amount.');
    }
  
    if (adminId === userId) {
      throw new BadRequestException(
        'You cannot adjust your own credits.',
      );
    }
  
    return this.prisma.$transaction(async (tx) => {
      const admin = await tx.user.findUnique({
        where: { id: adminId },
        select: { id: true, role: true },
      });
  
      if (!admin || admin.role !== 'ADMIN') {
        throw new BadRequestException(
          'Administrator privileges required.',
        );
      }
  
      const user = await tx.user.findUnique({
        where: { id: userId },
        select: { id: true, email: true },
      });
  
      if (!user) {
        throw new NotFoundException('User not found.');
      }
  
      const wallet = await tx.creditWallet.upsert({
        where: { userId },
        create: { userId },
        update: {},
      });
  
      let updateResult;
  
      if (creditType === 'AI') {
        updateResult = await tx.creditWallet.updateMany({
          where: {
            userId,
            ...(action === 'DEDUCT'
              ? { aiCredits: { gte: amount } }
              : {}),
          },
          data: {
            aiCredits: {
              [action === 'GRANT' ? 'increment' : 'decrement']:
                amount,
            },
          },
        });
      } else {
        updateResult = await tx.creditWallet.updateMany({
          where: {
            userId,
            ...(action === 'DEDUCT'
              ? { advertisingCredits: { gte: amount } }
              : {}),
          },
          data: {
            advertisingCredits: {
              [action === 'GRANT' ? 'increment' : 'decrement']:
                amount,
            },
          },
        });
      }
  
      if (updateResult.count !== 1) {
        throw new BadRequestException(
          'Insufficient credits or credit adjustment failed.',
        );
      }
  
      const updatedWallet = await tx.creditWallet.findUnique({
        where: { userId },
      });
  
      if (!updatedWallet) {
        throw new NotFoundException('Credit wallet not found.');
      }
  
      const balanceAfter =
        creditType === 'AI'
          ? updatedWallet.aiCredits
          : updatedWallet.advertisingCredits;
  
      const transactionAmount =
        action === 'GRANT' ? amount : -amount;
  
      const creditTransaction = await tx.creditTransaction.create({
        data: {
          userId,
          walletId: wallet.id,
          creditType,
          transactionType: action,
          amount: transactionAmount,
          balanceAfter,
          description:
            description ||
            `Admin ${action.toLowerCase()} of ${amount} ${creditType} credits.`,
        },
      });
  
      await tx.adminActivity.create({
        data: {
          adminId,
          action: `CREDIT_${action}`,
          targetType: 'USER',
          targetId: userId,
          description:
            `${action} ${amount} ${creditType} credits for ${user.email}.`,
        },
      });
  
      return {
        message: `Successfully ${action.toLowerCase()}ed ${amount} ${creditType} credits.`,
        userId,
        creditType,
        action,
        amount,
        balanceAfter,
        wallet: {
          aiCredits: updatedWallet.aiCredits,
          advertisingCredits: updatedWallet.advertisingCredits,
        },
        transaction: creditTransaction,
      };
    });
  }

  // View AI reports generated across the platform.
  async getAIReports(
    page = 1,
    limit = 20,
    analysisType?: string,
    status?: string,
  ) {
    page = Math.max(1, Math.floor(page) || 1);
    limit = Math.min(100, Math.max(1, Math.floor(limit) || 20));

    const where = {
      ...(analysisType ? { analysisType } : {}),
      ...(status ? { status } : {}),
    };

    const [reports, total, credits] = await Promise.all([
      this.prisma.aIReport.findMany({
        where,
        orderBy: {
          createdAt: 'desc',
        },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          analysisType: true,
          language: true,
          creditsCharged: true,
          status: true,
          createdAt: true,
          user: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
          app: {
            select: {
              id: true,
              title: true,
              packageName: true,
              iconUrl: true,
            },
          },
        },
      }),

      this.prisma.aIReport.count({ where }),

      this.prisma.aIReport.aggregate({
        where,
        _sum: {
          creditsCharged: true,
        },
      }),
    ]);

    return {
      reports,
      statistics: {
        totalReports: total,
        creditsConsumed: credits._sum.creditsCharged ?? 0,
      },
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  // View administrator activity and audit history.
  async getAdminActivities(
    page = 1,
    limit = 30,
    action?: string,
    targetType?: string,
  ) {
    page = Math.max(1, Math.floor(page) || 1);
    limit = Math.min(100, Math.max(1, Math.floor(limit) || 30));

    const where = {
      ...(action ? { action } : {}),
      ...(targetType ? { targetType } : {}),
    };

    const [activities, total] = await Promise.all([
      this.prisma.adminActivity.findMany({
        where,
        orderBy: {
          createdAt: 'desc',
        },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          admin: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
      }),

      this.prisma.adminActivity.count({ where }),
    ]);

    return {
      activities,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  // View refresh requests across the entire platform.
  async getRefreshRequests(
    page = 1,
    limit = 20,
    status?: string,
  ) {
    page = Math.max(1, Math.floor(page) || 1);
    limit = Math.min(100, Math.max(1, Math.floor(limit) || 20));

    const allowedStatuses = [
      'PENDING',
      'PROCESSING',
      'COMPLETED',
      'FAILED',
    ];

    if (status && !allowedStatuses.includes(status)) {
      throw new BadRequestException('Invalid refresh request status.');
    }

    const where = status ? { status } : {};

    const [requests, total, statistics] = await Promise.all([
      this.prisma.refreshRequest.findMany({
        where,
        orderBy: {
          requestedAt: 'desc',
        },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
          app: {
            select: {
              id: true,
              title: true,
              packageName: true,
              iconUrl: true,
              developer: true,
            },
          },
          processedBy: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
      }),

      this.prisma.refreshRequest.count({ where }),

      this.prisma.refreshRequest.groupBy({
        by: ['status'],
        _count: {
          _all: true,
        },
      }),
    ]);

    return {
      requests,
      statistics: statistics.reduce(
        (result, item) => {
          result[item.status] = item._count._all;
          return result;
        },
        {} as Record<string, number>,
      ),
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }
}