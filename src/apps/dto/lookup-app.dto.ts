import {
  IsNotEmpty,
  IsString,
  MaxLength,
} from 'class-validator';

export class LookupAppDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(2048)
  playStoreUrl: string;
}