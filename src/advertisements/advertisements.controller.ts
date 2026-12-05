import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  UseGuards,
  Query,
} from '@nestjs/common';

import { AdvertisementsService } from './advertisements.service';
import { CreateAdvertisementDto } from './dto/create-advertisement.dto';
import { ADVERTISING_PACKAGES } from './advertising-packages';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RecordInteractionDto } from './dto/record-interaction.dto';

@Controller('advertisements')
@UseGuards(JwtAuthGuard)
export class AdvertisementsController {
  constructor(
    private readonly advertisementsService: AdvertisementsService,
  ) {}

  // Available advertising packages.
  @Get('packages')
  getPackages() {
    return ADVERTISING_PACKAGES;
  }

  // View active advertisements in batches of five.
  @Get('active')
  getActiveAdvertisements(@Query('page') page?: string) {
    const pageNumber = Number.parseInt(page ?? '1', 10);

    return this.advertisementsService.getActiveAdvertisements(
      Number.isNaN(pageNumber) || pageNumber < 1 ? 1 : pageNumber,
    );
  }
  
  // Submit a new advertisement.
  @Post()
  createAdvertisement(
    @CurrentUser() user: { sub: string },
    @Body() dto: CreateAdvertisementDto,
  ) {
    return this.advertisementsService.createAdvertisement(
      user.sub,
      dto,
    );
  }

  // View advertisements belonging to the logged-in user.
  @Get('my')
  getMyAdvertisements(
    @CurrentUser() user: { sub: string },
  ) {
    return this.advertisementsService.getMyAdvertisements(user.sub);
  }

  // View one advertisement belonging to the logged-in user.
  @Get('my/:advertisementId')
  getMyAdvertisement(
    @CurrentUser() user: { sub: string },
    @Param('advertisementId') advertisementId: string,
  ) {
    return this.advertisementsService.getMyAdvertisement(
      user.sub,
      advertisementId,
    );
  }

  // ADMIN: View all advertisements.
  @Get('admin/all')
  @Roles('ADMIN')
  @UseGuards(RolesGuard)
  getAllAdvertisements() {
    return this.advertisementsService.getAllAdvertisements();
  }

  // ADMIN: Approve and activate an advertisement.
  @Post('admin/:advertisementId/approve')
  @Roles('ADMIN')
  @UseGuards(RolesGuard)
  approveAdvertisement(
    @CurrentUser() user: { sub: string },
    @Param('advertisementId') advertisementId: string,
  ) {
    return this.advertisementsService.approveAdvertisement(
      user.sub,
      advertisementId,
    );
  }

  // ADMIN: Reject an advertisement and refund its credits.
  @Post('admin/:advertisementId/reject')
  @Roles('ADMIN')
  @UseGuards(RolesGuard)
  rejectAdvertisement(
    @CurrentUser() user: { sub: string },
    @Param('advertisementId') advertisementId: string,
  ) {
    return this.advertisementsService.rejectAdvertisement(
      user.sub,
      advertisementId,
    );
  }

  // Record a view or click on an active advertisement.
  @Post(':advertisementId/interactions')
  recordInteraction(
    @CurrentUser() user: { sub: string },
    @Param('advertisementId') advertisementId: string,
    @Body() dto: RecordInteractionDto,
  ) {
    return this.advertisementsService.recordInteraction(
      user.sub,
      advertisementId,
      dto.interactionType,
    );
  }

  // View performance statistics for your advertisement.
  @Get('my/:advertisementId/statistics')
  getAdvertisementStatistics(
    @CurrentUser() user: { sub: string },
    @Param('advertisementId') advertisementId: string,
  ) {
    return this.advertisementsService.getAdvertisementStatistics(
      user.sub,
      advertisementId,
    );
  }
}