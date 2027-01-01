import { Type } from 'class-transformer';
import {
  IsArray,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { RabItemDto } from './create-investasi.dto.js';

export class UpdateInvestasiDto {
  @IsOptional()
  @IsString()
  @MaxLength(150)
  judul?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  komoditas?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @IsPositive()
  luas_lahan_ha?: number;

  @IsOptional()
  @IsString()
  deskripsi?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  estimasi_panen_hari?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(100)
  bagi_hasil_persen?: number;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RabItemDto)
  rab_items?: RabItemDto[];
}
