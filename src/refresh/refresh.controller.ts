import {
  Controller,
  Post,
  Get,
  Param,
  Body,
  Query,
  UseGuards,
} from '@nestjs/common';

import { RefreshService } from './refresh.service';
import { RequestRefreshDto } from './dto/request-refresh.dto';
import { ProcessRefreshDto } from './dto/process-refresh.dto';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';

@Controller('refresh')
@UseGuards(JwtAuthGuard)
export class RefreshController {
  constructor(private readonly refreshService: RefreshService) {}

  // User requests a listing refresh
  @Post('apps/:appId')
  requestRefresh(
    @CurrentUser() user: { sub: string },
    @Param('appId') appId: string,
    @Body() dto: RequestRefreshDto,
  ) {
    return this.refreshService.requestRefresh(user.sub, appId, dto);
  }

  // User views their refresh requests
  @Get('me')
  getMyRefreshRequests(@CurrentUser() user: { sub: string }) {
    return this.refreshService.getMyRefreshRequests(user.sub);
  }

  // Admin views all refresh requests
  @Get('admin/requests')
  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  getAllRefreshRequests(@Query('status') status?: string) {
    return this.refreshService.getAllRefreshRequests(status);
  }

  // Admin processes a refresh request
  @Post('admin/requests/:requestId/process')
  @UseGuards(RolesGuard)
  @Roles('ADMIN')
  processRefreshRequest(
    @CurrentUser() user: { sub: string },
    @Param('requestId') requestId: string,
    @Body() dto: ProcessRefreshDto,
  ) {
    return this.refreshService.processRefreshRequest(
      user.sub,
      requestId,
      dto,
    );
  }
}