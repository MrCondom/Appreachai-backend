import { Module } from '@nestjs/common';

import { RefreshController } from './refresh.controller';
import { RefreshService } from './refresh.service';

import { AuthModule } from '../auth/auth.module';
import { SerpApiModule } from '../serpapi/serpapi.module';

@Module({
  imports: [AuthModule, SerpApiModule],
  controllers: [RefreshController],
  providers: [RefreshService],
  exports: [RefreshService],
})
export class RefreshModule {}