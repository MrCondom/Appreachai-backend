import {
  Body,
  Controller,
  Get,
  Post,
  UseGuards,
} from '@nestjs/common';

import { AppsService } from './apps.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';

import { LookupAppDto } from './dto/lookup-app.dto';
import { AddAppDto } from './dto/add-app.dto';

interface AuthenticatedUser {
  sub: string;
  email: string;
  role: string;
}

@UseGuards(JwtAuthGuard)
@Controller('apps')
export class AppsController {
  constructor(
    private readonly appsService: AppsService,
  ) {}

  @Get('me')
  getMyApps(
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.appsService.getMyApps(user.sub);
  }

  
  @Post('lookup')
  lookupApp(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: LookupAppDto,
  ) {
    return this.appsService.lookupApp(
      user.sub,
      dto,
    );
  }

  @Post()
  addApp(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: AddAppDto,
  ) {
    return this.appsService.addExistingApp(
      user.sub,
      dto,
    );
  }
}