import { Module } from '@nestjs/common';

import { AppsController } from './apps.controller';
import { AppsService } from './apps.service';
import { AuthModule } from '../auth/auth.module';
import { SerpApiModule } from '../serpapi/serpapi.module';

@Module({
  imports: [
    AuthModule,
    SerpApiModule,
  ],
  controllers: [AppsController],
  providers: [AppsService],
  exports: [AppsService],
})
export class AppsModule {}