import {
  IsBoolean,
  IsOptional,
  IsString,
  IsNotEmpty,
  MaxLength,
  Matches,
} from 'class-validator';

export class AddAppDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(2048)
  playStoreUrl: string;

  @IsOptional()
  @IsBoolean()
  confirmExisting?: boolean;

  @IsOptional()
  @IsString()
  @Matches(/^[a-zA-Z]{2}$/)
  storeCountry?: string;

  @IsOptional()
  @IsString()
  @Matches(/^[a-zA-Z]{2,3}(-[a-zA-Z]{2})?$/)
  listingLanguage?: string;
}