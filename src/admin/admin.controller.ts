import {
  Controller,
  Get,
  Post,
  Patch,
  Param,
  Query,
  Body,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { AdminService } from './admin.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { AdjustCreditsDto } from './dto/adjust-credits.dto';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    role: string;
  };
}

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  // Dashboard statistics.
  @Get('dashboard')
  getDashboard() {
    return this.adminService.getDashboard();
  }

  // List, search and filter users.
  @Get('users')
  getUsers(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
    @Query('status') status?: string,
  ) {
    return this.adminService.getUsers(
      Number(page) || 1,
      Number(limit) || 20,
      search,
      status,
    );
  }

  // View an individual user's profile.
  @Get('users/:userId')
  getUserById(@Param('userId') userId: string) {
    return this.adminService.getUserById(userId);
  }

  // Suspend or reactivate a user.
  @Patch('users/:userId/status')
  updateUserStatus(
    @Req() req: AuthenticatedRequest,
    @Param('userId') userId: string,
    @Body('status') status: string,
  ) {
    return this.adminService.updateUserStatus(
      req.user.id,
      userId,
      status,
    );
  }

  // List and search all registered apps.
  @Get('apps')
  getApps(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('search') search?: string,
  ) {
    return this.adminService.getApps(
      Number(page) || 1,
      Number(limit) || 20,
      search,
    );
  }

  // View detailed information about an app.
  @Get('apps/:appId')
  getAppById(@Param('appId') appId: string) {
    return this.adminService.getAppById(appId);
  }

  // Grant or deduct AI and advertising credits.
  @Post('users/:userId/credits')
  adjustUserCredits(
    @Req() req: AuthenticatedRequest,
    @Param('userId') userId: string,
    @Body() dto: AdjustCreditsDto,
  ) {
    return this.adminService.adjustUserCredits(
      req.user.id,
      userId,
      dto.creditType,
      dto.action,
      dto.amount,
      dto.description,
    );
  }

  // View AI reports across the platform.
  @Get('ai-reports')
  getAIReports(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('analysisType') analysisType?: string,
    @Query('status') status?: string,
  ) {
    return this.adminService.getAIReports(
      Number(page) || 1,
      Number(limit) || 20,
      analysisType,
      status,
    );
  }

  // View administrative audit history.
  @Get('activities')
  getAdminActivities(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('action') action?: string,
    @Query('targetType') targetType?: string,
  ) {
    return this.adminService.getAdminActivities(
      Number(page) || 1,
      Number(limit) || 30,
      action,
      targetType,
    );
  }

  // View refresh requests across the platform.
  @Get('refresh-requests')
  getRefreshRequests(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('status') status?: string,
  ) {
    return this.adminService.getRefreshRequests(
      Number(page) || 1,
      Number(limit) || 20,
      status,
    );
  }
}