import {
  IsInt,
  IsNotEmpty,
  IsString,
  IsIn,
  MaxLength,
} from 'class-validator';

export class CreateAdvertisementDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  appId: string;

  @IsInt()
  @IsIn([24, 168, 720])
  durationHours: number;
}