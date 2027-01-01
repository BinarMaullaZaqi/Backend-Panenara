import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class AgentRabDto {
  @IsNotEmpty({ message: 'Pesan atau kebutuhan RAB wajib diisi.' })
  @IsString()
  @MaxLength(2000)
  pesan: string;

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
  @Type(() => Number)
  @IsNumber()
  @IsPositive()
  target_dana?: number;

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
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  simpan_draf?: boolean;
}
