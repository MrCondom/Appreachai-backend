import {
Injectable,
BadRequestException,
ConflictException,
NotFoundException,
InternalServerErrorException,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service';
import { SerpApiService } from '../serpapi/serpapi.service';

import { LookupAppDto } from './dto/lookup-app.dto';
import { AddAppDto } from './dto/add-app.dto';

@Injectable()
export class AppsService {
constructor(
private readonly prisma: PrismaService,
private readonly serpApiService: SerpApiService,
) {}

private extractPackageName(playStoreUrl: string): string {
let parsedUrl: URL;

try {
  parsedUrl = new URL(playStoreUrl);
} catch {
  throw new BadRequestException(
    'Please provide a valid Google Play Store URL.',
  );
}

if (
  parsedUrl.protocol !== 'https:' ||
  parsedUrl.hostname !== 'play.google.com' ||
  parsedUrl.pathname !== '/store/apps/details'
) {
  throw new BadRequestException(
    'Only official Google Play Store app URLs are accepted.',
  );
}

const packageName = parsedUrl.searchParams.get('id');

if (
  !packageName ||
  packageName.length > 255 ||
  !/^[a-zA-Z0-9_]+(?:\.[a-zA-Z0-9_]+)+$/.test(packageName)
) {
  throw new BadRequestException(
    'The Google Play Store URL does not contain a valid package name.',
  );
}

return packageName;

}

private canonicalPlayStoreUrl(
packageName: string,
storeCountry = 'us',
listingLanguage = 'en',
): string {
const url = new URL(
'https://play.google.com/store/apps/details',
);

url.searchParams.set('id', packageName);
url.searchParams.set('gl', storeCountry.toLowerCase());
url.searchParams.set('hl', listingLanguage);

return url.toString();

}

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

  if (cleaned.length > 0 && Number.isFinite(parsed)) {
    return parsed;
  }
}

return null;

}

private normalizeListing(
result: Awaited<
ReturnType<SerpApiService['getAppDetails']>
>,
packageName: string,
storeCountry: string,
listingLanguage: string,
) {
const raw = result.rawJson as Record<string, any>;
const product = result.productInfo as Record<string, any>;

const about =
  (raw.about_this_app ?? {}) as Record<string, any>;

const authors = Array.isArray(product.authors)
  ? product.authors
  : [];

const categories = Array.isArray(raw.categories)
  ? raw.categories
  : [];

const firstAuthor = authors[0];

const firstCategory = categories[0];

const contentRating =
  product.content_rating ??
  raw.content_rating ??
  null;

const developer =
  typeof firstAuthor === 'string'
    ? firstAuthor
    : firstAuthor?.name ??
      product.developer ??
      null;

const category =
  typeof firstCategory === 'string'
    ? firstCategory
    : firstCategory?.name ??
      product.category ??
      null;

const rating = this.getNumber(product.rating);

const ratingsCount = this.getNumber(
  product.reviews ??
    product.ratings_count ??
    result.ratings?.total_reviews,
);

const downloads =
  this.getString(product.downloads) ??
  this.getString(product.installs) ??
  null;

const normalizedContentRating =
  typeof contentRating === 'object'
    ? this.getString(contentRating?.text) ??
      this.getString(contentRating?.rating)
    : this.getString(contentRating);

const title = this.getString(product.title);

if (!title) {
  throw new NotFoundException(
    'Google Play Store did not provide a valid app title.',
  );
}

return {
  packageName,
  playStoreUrl: this.canonicalPlayStoreUrl(
    packageName,
    storeCountry,
    listingLanguage,
  ),
  title,
  developer: this.getString(developer),
  iconUrl: this.getString(product.thumbnail),
  description:
    this.getString(about.description) ??
    this.getString(about.snippet) ??
    this.getString(product.description),
  category: this.getString(category),
  rating,
  ratingsCount:
    ratingsCount !== null
      ? Math.round(ratingsCount)
      : null,
  downloads,
  contentRating: normalizedContentRating,
  listingLanguage,
  storeCountry,
};

}

async lookupApp(userId: string, dto: LookupAppDto) {
const packageName = this.extractPackageName(
dto.playStoreUrl,
);

const app = await this.prisma.app.findUnique({
  where: { packageName },
  select: {
    id: true,
    packageName: true,
    title: true,
    developer: true,
    iconUrl: true,
    rating: true,
    downloads: true,
    lastFetchedAt: true,
  },
});

if (!app) {
  return {
    exists: false,
    requiresConfirmation: false,
    message:
      'This app is not yet registered in AppReach AI.',
  };
}

const existingUserApp =
  await this.prisma.userApp.findUnique({
    where: {
      userId_appId: {
        userId,
        appId: app.id,
      },
    },
  });

if (existingUserApp) {
  return {
    exists: true,
    alreadyAddedByYou: true,
    requiresConfirmation: false,
    message:
      'You have already added this app to your AppReach AI account.',
    app,
  };
}

return {
  exists: true,
  alreadyAddedByYou: false,
  requiresConfirmation: true,
  message:
    'This app already exists in AppReach AI. Would you like to add it to your account?',
  app,
};

  }
  
    async getMyApps(userId: string) {
    const userApps = await this.prisma.userApp.findMany({
      where: {
        userId,
      },
      orderBy: {
        addedAt: 'desc',
      },
      include: {
        app: true,
      },
    });
  
    return {
      count: userApps.length,
      apps: userApps,
    };
  }

async addExistingApp(userId: string, dto: AddAppDto) {
const packageName = this.extractPackageName(
dto.playStoreUrl,
);

const storeCountry = (
  dto.storeCountry ?? 'us'
).toLowerCase();

const listingLanguage =
  dto.listingLanguage ?? 'en';

const app = await this.prisma.app.findUnique({
  where: { packageName },
});

// EXISTING APP: REUSE SAVED DATA

if (app) {
  const existingUserApp =
    await this.prisma.userApp.findUnique({
      where: {
        userId_appId: {
          userId,
          appId: app.id,
        },
      },
    });

  if (existingUserApp) {
    throw new ConflictException(
      'You have already added this app to your account.',
    );
  }

  if (dto.confirmExisting !== true) {
    return {
      exists: true,
      requiresConfirmation: true,
      message:
        'This app already exists in AppReach AI. Confirm that you want to add it to your account.',
      app: {
        id: app.id,
        packageName: app.packageName,
        title: app.title,
        developer: app.developer,
        iconUrl: app.iconUrl,
      },
    };
  }

  const userApp = await this.prisma.userApp.create({
    data: {
      userId,
      appId: app.id,
    },
    include: {
      app: true,
    },
  });

  return {
    exists: true,
    added: true,
    reusedExistingData: true,
    message:
      'The existing app has been successfully added to your account.',
    userApp,
  };
}

// NEW APP: FETCH FROM SERPAPI

const result = await this.serpApiService.getAppDetails(
  packageName,
  storeCountry,
  listingLanguage,
);

const listing = this.normalizeListing(
  result,
  packageName,
  storeCountry,
  listingLanguage,
);

try {
  const userApp = await this.prisma.$transaction(
    async (transaction) => {
      // Check again in case another request registered
      // this package while SerpApi was processing.

      const existingApp =
        await transaction.app.findUnique({
          where: { packageName },
        });

      if (existingApp) {
        throw new ConflictException(
          'This app was registered by another request. Please check its availability and try again.',
        );
      }

      const newApp = await transaction.app.create({
        data: {
          ...listing,
          lastFetchedAt: new Date(),
        },
      });

      await transaction.appSnapshot.create({
        data: {
          appId: newApp.id,
          title: listing.title,
          developer: listing.developer,
          description: listing.description,
          iconUrl: listing.iconUrl,
          category: listing.category,
          rating: listing.rating,
          ratingsCount: listing.ratingsCount,
          downloads: listing.downloads,
          contentRating: listing.contentRating,
          listingLanguage: listing.listingLanguage,
          storeCountry: listing.storeCountry,
          rawJson: JSON.stringify(result.rawJson),
          source: 'SERPAPI',
        },
      });

      return transaction.userApp.create({
        data: {
          userId,
          appId: newApp.id,
        },
        include: {
          app: true,
        },
      });
    },
  );

  return {
    exists: false,
    added: true,
    reusedExistingData: false,
    serpApiFetched: true,
    message:
      'Your app has been successfully retrieved and registered in AppReach AI.',
    userApp,
  };
} catch (error) {
  if (
    error instanceof ConflictException ||
    error instanceof NotFoundException ||
    error instanceof BadRequestException ||
    error instanceof InternalServerErrorException
  ) {
    throw error;
  }

  throw new InternalServerErrorException(
    'The app information was retrieved, but registration failed. Please try again.',
  );
}

}
}