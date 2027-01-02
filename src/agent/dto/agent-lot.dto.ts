import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class AgentLotDto {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  pesan?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  komoditas?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @IsPositive()
  jumlah_kg?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @IsPositive()
  harga_awal?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  durasi_jam?: number;

  @IsOptional()
  @IsIn(['GOOD', 'BAD', 'good', 'bad'])
  grade?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  deskripsi_kondisi?: string;
}
