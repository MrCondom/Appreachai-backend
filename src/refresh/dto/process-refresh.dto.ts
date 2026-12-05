import {
  IsOptional,
  IsString,
  Matches,
} from 'class-validator';

export class ProcessRefreshDto {
  @IsOptional()
  @IsString()
  @Matches(/^[a-zA-Z]{2}$/)
  storeCountry?: string;

  @IsOptional()
  @IsString()
  @Matches(/^[a-zA-Z]{2,3}(-[a-zA-Z]{2})?$/)
  listingLanguage?: string;
}