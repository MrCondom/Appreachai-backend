import {
  IsIn,
  IsNotEmpty,
  IsString,
} from 'class-validator';

export class RecordInteractionDto {
  @IsString()
  @IsNotEmpty()
  @IsIn(['VIEW', 'CLICK'])
  interactionType: string;
}