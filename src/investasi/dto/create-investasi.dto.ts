import { Type } from 'class-transformer';
import {
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export const RAB_KATEGORI_LIST = [
  'bibit',
  'pupuk',
  'pestisida',
  'tenaga_kerja',
  'peralatan',
  'lainnya',
] as const;

export class RabItemDto {
  @IsIn(RAB_KATEGORI_LIST, {
    message:
      'Kategori RAB harus salah satu dari: bibit, pupuk, pestisida, tenaga_kerja, peralatan, lainnya.',
  })
  kategori: string;

  @IsNotEmpty({ message: 'Nama item RAB wajib diisi.' })
  @IsString()
  @MaxLength(150)
  nama_item: string;

  @Type(() => Number)
  @IsNumber()
  @IsPositive({ message: 'Jumlah item RAB harus lebih dari 0.' })
  jumlah: number;

  @IsNotEmpty({ message: 'Satuan item RAB wajib diisi.' })
  @IsString()
  @MaxLength(30)
  satuan: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0, { message: 'Harga satuan tidak boleh negatif.' })
  harga_satuan: number;

  @IsOptional()
  @IsString()
  catatan?: string;
}

export class CreateInvestasiDto {
  @IsNotEmpty({ message: 'Judul investasi wajib diisi.' })
  @IsString()
  @MaxLength(150)
  judul: string;

  @IsNotEmpty({ message: 'Komoditas wajib diisi.' })
  @IsString()
  @MaxLength(100)
  komoditas: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @IsPositive({ message: 'Luas lahan harus lebih dari 0.' })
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
