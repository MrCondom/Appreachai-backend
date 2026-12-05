import {
  IsNotEmpty,
  IsString,
  MaxLength,
} from 'class-validator';

export class VerifyGooglePurchaseDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  productId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  purchaseToken: string;
}