import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  InternalServerErrorException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { SerpApiService } from '../serpapi/serpapi.service';

import { RequestRefreshDto } from './dto/request-refresh.dto';
import { ProcessRefreshDto } from './dto/process-refresh.dto';

@Injectable()
export class RefreshService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly serpApiService: SerpApiService,
  ) {}

  // ==========================================
  // USER: REQUEST LISTING REFRESH
  // ==========================================

  async requestRefresh(
    userId: string,
    appId: string,
    dto: RequestRefreshDto,
  ) {
    const userApp = await this.prisma.userApp.findUnique({
      where: {
        userId_appId: {
          userId,
          appId,
        },
      },
    });

    if (!userApp) {
      throw new NotFoundException(
        'This app is not registered in your account.',
      );
    }

    const existingRequest =
      await this.prisma.refreshRequest.findFirst({
        where: {
          userId,
          appId,
          status: {
            in: ['PENDING', 'PROCESSING'],
          },
        },
      });

    if (existingRequest) {
      throw new ConflictException(
        'You already have an active refresh request for this app.',
      );
    }

    const request =
      await this.prisma.refreshRequest.create({
        data: {
          userId,
          appId,
          requestNote: dto.requestNote?.trim() || null,
          status: 'PENDING',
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

    return {
      message:
        'Your listing refresh request has been submitted successfully.',
      request,
    };
  }

  // ==========================================
  // USER: VIEW OWN REFRESH REQUESTS
  // ==========================================

  async getMyRefreshRequests(userId: string) {
    return this.prisma.refreshRequest.findMany({
      where: {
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
        snapshot: {
          select: {
            id: true,
            fetchedAt: true,
          },
        },
      },
      orderBy: {
        requestedAt: 'desc',
      },
    });
  }

  // ==========================================
  // ADMIN: VIEW REFRESH REQUESTS
  // ==========================================

  async getAllRefreshRequests(status?: string) {
    const allowedStatuses = [
      'PENDING',
      'PROCESSING',
      'COMPLETED',
      'FAILED',
    ];

    if (
      status &&
      !allowedStatuses.includes(status.toUpperCase())
    ) {
      throw new BadRequestException(
        'Invalid refresh request status.',
      );
    }

    return this.prisma.refreshRequest.findMany({
      where: status
        ? { status: status.toUpperCase() }
        : undefined,
      include: {
        app: {
          select: {
            id: true,
            title: true,
            packageName: true,
            developer: true,
            iconUrl: true,
            lastFetchedAt: true,
          },
        },
        user: {
          select: {
            id: true,
            name: true,
            email: true,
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
      orderBy: {
        requestedAt: 'desc',
      },
    });
  }

  // ==========================================
  // NORMALIZE SERPAPI RESPONSE
  // ==========================================

  private getString(value: unknown): string | null {
    if (typeof value !== 'string') {
      return null;
    }

    const cleaned = value.trim();

    return cleaned.length > 0 ? cleaned : null;
  }

  private getNumber(value: unknown): number | null {
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }

    if (typeof value === 'string') {
      const cleaned = value.replace(/,/g, '').trim();
      const parsed = Number(cleaned);

      if (cleaned && Number.isFinite(parsed)) {
        return parsed;
      }
    }

    return null;
  }

  private normalizeListing(result: any) {
    const product = result.productInfo ?? {};
    const raw = result.rawJson ?? {};
    const about = raw.about_this_app ?? {};

    const authors = Array.isArray(product.authors)
      ? product.authors
      : [];

    const categories = Array.isArray(raw.categories)
      ? raw.categories
      : [];

    const author = authors[0];
    const category = categories[0];

    const contentRating =
      product.content_rating ??
      raw.content_rating ??
      null;

    return {
      title: this.getString(product.title),

      developer: this.getString(
        typeof author === 'string'
          ? author
          : author?.name ?? product.developer,
      ),

      iconUrl: this.getString(product.thumbnail),

      description:
        this.getString(about.description) ??
        this.getString(about.snippet) ??
        this.getString(product.description),

      category: this.getString(
        typeof category === 'string'
          ? category
          : category?.name ?? product.category,
      ),

      rating: this.getNumber(product.rating),

      ratingsCount: this.getNumber(
        product.reviews ??
          product.ratings_count ??
          result.ratings?.total_reviews,
      ),

      downloads:
        this.getString(product.downloads) ??
        this.getString(product.installs),

      contentRating:
        typeof contentRating === 'object'
          ? this.getString(contentRating?.text) ??
            this.getString(contentRating?.rating)
          : this.getString(contentRating),
    };
  }

  // ==========================================
  // ADMIN: PROCESS REFRESH REQUEST
  // ==========================================

  async processRefreshRequest(
    adminId: string,
    requestId: string,
    dto: ProcessRefreshDto,
  ) {
    const request =
      await this.prisma.refreshRequest.findUnique({
        where: {
          id: requestId,
        },
        include: {
          app: true,
        },
      });

    if (!request) {
      throw new NotFoundException(
        'Refresh request not found.',
      );
    }

    if (request.status !== 'PENDING') {
      throw new ConflictException(
        'Only pending refresh requests can be processed.',
      );
    }

    // Claim the request to prevent simultaneous processing.

    const claimed =
      await this.prisma.refreshRequest.updateMany({
        where: {
          id: requestId,
          status: 'PENDING',
        },
        data: {
          status: 'PROCESSING',
          processedById: adminId,
        },
      });

    if (claimed.count !== 1) {
      throw new ConflictException(
        'This refresh request is already being processed.',
      );
    }

    const storeCountry = (
      dto.storeCountry ??
      request.app.storeCountry ??
      'us'
    ).toLowerCase();

    const listingLanguage =
      dto.listingLanguage ??
      request.app.listingLanguage ??
      'en';

    try {
      // Retrieve updated listing information.

      const result =
        await this.serpApiService.getAppDetails(
          request.app.packageName,
          storeCountry,
          listingLanguage,
        );

      const listing = this.normalizeListing(result);

      if (!listing.title) {
        throw new Error(
          'SerpApi did not return a valid app title.',
        );
      }

      const fetchedAt = new Date();

      // Save the new snapshot and update the current listing
      // in one database transaction.

      const completed =
        await this.prisma.$transaction(
          async (transaction) => {
            const snapshot =
              await transaction.appSnapshot.create({
                data: {
                  appId: request.appId,
                  title: listing.title ?? request.app.title,
                  developer: listing.developer,
                  description: listing.description,
                  iconUrl: listing.iconUrl,
                  category: listing.category,
                  rating: listing.rating,
                  ratingsCount:
                    listing.ratingsCount !== null
                      ? Math.round(listing.ratingsCount)
                      : null,
                  downloads: listing.downloads,
                  contentRating: listing.contentRating,
                  listingLanguage,
                  storeCountry,
                  rawJson: JSON.stringify(result.rawJson),
                  source: 'SERPAPI',
                  fetchedAt,
                },
              });

            const updatedApp =
              await transaction.app.update({
                where: {
                  id: request.appId,
                },
                data: {
                  ...listing,
                  title: listing.title ?? request.app.title,
                  storeCountry,
                  listingLanguage,
                  lastFetchedAt: fetchedAt,
                },
              });

            const updatedRequest =
              await transaction.refreshRequest.update({
                where: {
                  id: requestId,
                },
                data: {
                  status: 'COMPLETED',
                  snapshotId: snapshot.id,
                  processedAt: fetchedAt,
                  processedById: adminId,
                },
              });

            return {
              snapshot,
              app: updatedApp,
              request: updatedRequest,
            };
          },
        );

      return {
        message:
          'The app listing has been refreshed successfully.',
        ...completed,
      };
    } catch (error) {
      // Release the request as FAILED if processing fails.

      await this.prisma.refreshRequest.update({
        where: {
          id: requestId,
        },
        data: {
          status: 'FAILED',
          processedAt: new Date(),
        },
      });

      if (
        error instanceof NotFoundException ||
        error instanceof BadRequestException ||
        error instanceof ConflictException
      ) {
        throw error;
      }

      throw new InternalServerErrorException(
        'The refresh failed. The previous app listing and snapshots have been preserved.',
      );
    }
  }
}