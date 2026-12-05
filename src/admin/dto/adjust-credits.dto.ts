import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class AdjustCreditsDto {
  @IsIn(['AI', 'ADVERTISING'])
  creditType!: 'AI' | 'ADVERTISING';

  @IsIn(['GRANT', 'DEDUCT'])
  action!: 'GRANT' | 'DEDUCT';

  @IsInt()
  @Min(1)
  @Max(1000000)
  amount!: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}