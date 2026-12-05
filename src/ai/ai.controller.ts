import {
  Controller,
  Post,
  Get,
  Delete,
  Body,
  Param,
  UseGuards,
} from '@nestjs/common';

import { AiService } from './ai.service';
import { GenerateAnalysisDto } from './dto/generate-analysis.dto';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';

@Controller('ai')
@UseGuards(JwtAuthGuard)
export class AiController {
  constructor(private readonly aiService: AiService) {}

  // Generate a new AI analysis
  @Post('analyze')
  generateAnalysis(
    @CurrentUser() user: { sub: string },
    @Body() dto: GenerateAnalysisDto,
  ) {
    return this.aiService.generateAnalysis(user.sub, dto);
  }

  // View all saved reports belonging to the user
  @Get('reports')
  getMyReports(@CurrentUser() user: { sub: string }) {
    return this.aiService.getMyReports(user.sub);
  }

  // View one saved report
  @Get('reports/:reportId')
  getMyReport(
    @CurrentUser() user: { sub: string },
    @Param('reportId') reportId: string,
  ) {
    return this.aiService.getMyReport(user.sub, reportId);
  }

  // Delete one of the user's reports
  @Delete('reports/:reportId')
  deleteMyReport(
    @CurrentUser() user: { sub: string },
    @Param('reportId') reportId: string,
  ) {
    return this.aiService.deleteMyReport(user.sub, reportId);
  }
}