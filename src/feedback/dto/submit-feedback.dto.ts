import {
  IsNotEmpty,
  IsString,
  MaxLength,
} from 'class-validator';

export class SubmitFeedbackDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  appId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  feedback: string;
}