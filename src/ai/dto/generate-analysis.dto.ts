import {
  IsIn,
  IsNotEmpty,
  IsString,
  MaxLength,
} from 'class-validator';

export class GenerateAnalysisDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  appId: string;

  @IsString()
  @IsNotEmpty()
  @IsIn([
    'COMPETITOR_ANALYSIS',
    'CUSTOMER_FEEDBACK',
    'GROWTH_RECOMMENDATIONS',
  ])
  analysisType: string;
}