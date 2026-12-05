import {
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class RequestRefreshDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  requestNote?: string;
}