import { Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export class CreateRatingDto {
  @IsString()
  @IsNotEmpty()
  rekber_id: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  skor: number;

  @IsOptional()
  @IsString()
  ulasan?: string;
}
