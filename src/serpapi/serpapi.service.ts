import {
  Injectable,
  BadGatewayException,
  InternalServerErrorException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';

import { ConfigService } from '@nestjs/config';

@Injectable()
export class SerpApiService {
  constructor(
    private readonly configService: ConfigService,
  ) {}

  async getAppDetails(
    packageName: string,
    storeCountry = 'us',
    listingLanguage = 'en',
  ) {
    const apiKey =
      this.configService.get<string>('SERPAPI_API_KEY');

    if (!apiKey) {
      throw new InternalServerErrorException(
        'SerpApi API key has not been configured.',
      );
    }

    const url = new URL(
      'https://serpapi.com/search.json',
    );

    url.searchParams.set(
      'engine',
      'google_play_product',
    );

    url.searchParams.set('product_id', packageName);
    url.searchParams.set('store', 'apps');
    url.searchParams.set('gl', storeCountry.toLowerCase());
    url.searchParams.set('hl', listingLanguage);
    url.searchParams.set('api_key', apiKey);

    let response: Response;

    try {
      response = await fetch(url.toString(), {
        method: 'GET',
        signal: AbortSignal.timeout(30000),
      });
    } catch {
      throw new ServiceUnavailableException(
        'Unable to connect to SerpApi. Please try again later.',
      );
    }

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        throw new InternalServerErrorException(
          'SerpApi rejected the API credentials. Please check the API key.',
        );
      }

      if (response.status === 429) {
        throw new ServiceUnavailableException(
          'SerpApi request limit reached. Please try again later.',
        );
      }

      throw new BadGatewayException(
        'SerpApi returned an unsuccessful response.',
      );
    }

    let result: Record<string, any>;

    try {
      result = await response.json();
    } catch {
      throw new BadGatewayException(
        'SerpApi returned an invalid response.',
      );
    }

    if (result.error) {
      const errorMessage = String(result.error);

      if (
        errorMessage.toLowerCase().includes('not found') ||
        errorMessage.toLowerCase().includes('does not exist')
      ) {
        throw new NotFoundException(
          'This app could not be found on Google Play Store.',
        );
      }

      throw new BadGatewayException(
        'SerpApi could not retrieve this app listing.',
      );
    }

    if (
      !result.product_info ||
      !result.product_info.title
    ) {
      throw new NotFoundException(
        'No Google Play Store listing information was found for this app.',
      );
    }

    return {
      rawJson: result,
      productInfo: result.product_info,
      media: result.media ?? {},
      ratings: result.ratings ?? {},
      reviews: result.reviews ?? [],
      similarResults: result.similar_results ?? [],
    };
  }
}