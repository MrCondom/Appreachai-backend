import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';

import { FeedbackService } from './feedback.service';
import { SubmitFeedbackDto } from './dto/submit-feedback.dto';
import { ReviewFeedbackDto } from './dto/review-feedback.dto';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';

@Controller('feedback')
@UseGuards(JwtAuthGuard)
export class FeedbackController {
  constructor(
    private readonly feedbackService: FeedbackService,
  ) {}

  // USER: Submit private app feedback.
  @Post()
  submitFeedback(
    @CurrentUser() user: { sub: string },
    @Body() dto: SubmitFeedbackDto,
  ) {
    return this.feedbackService.submitFeedback(user.sub, dto);
  }

  // USER: View personal feedback history.
  @Get('my')
  getMyFeedback(
    @CurrentUser() user: { sub: string },
  ) {
    return this.feedbackService.getMyFeedback(user.sub);
  }

  // USER: View one personal feedback submission.
  @Get('my/:feedbackId')
  getMyFeedbackById(
    @CurrentUser() user: { sub: string },
    @Param('feedbackId') feedbackId: string,
  ) {
    return this.feedbackService.getMyFeedbackById(
      user.sub,
      feedbackId,
    );
  }

  // ADMIN: View all feedback, optionally filtered by status.
  @Get('admin/all')
  @Roles('ADMIN')
  @UseGuards(RolesGuard)
  getAllFeedback(
    @Query('status') status?: string,
  ) {
    return this.feedbackService.getAllFeedback(status);
  }

  // ADMIN: Approve or reject a feedback submission.
  @Post('admin/:feedbackId/review')
  @Roles('ADMIN')
  @UseGuards(RolesGuard)
  reviewFeedback(
    @CurrentUser() user: { sub: string },
    @Param('feedbackId') feedbackId: string,
    @Body() dto: ReviewFeedbackDto,
  ) {
    return this.feedbackService.reviewFeedback(
      user.sub,
      feedbackId,
      dto,
    );
  }
}