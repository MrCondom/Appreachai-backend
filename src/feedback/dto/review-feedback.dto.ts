import {
  IsIn,
  IsInt,
  IsOptional,
  Min,
  Max,
} from 'class-validator';

export class ReviewFeedbackDto {
  @IsIn(['APPROVED', 'REJECTED'])
  status: 'APPROVED' | 'REJECTED';

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1000)
  rewardCredits?: number;
}