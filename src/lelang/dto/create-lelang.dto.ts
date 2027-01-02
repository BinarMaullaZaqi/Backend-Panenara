import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateLelangDto {
  @IsNotEmpty({ message: 'Komoditas wajib diisi.' })
  @IsString()
  @MaxLength(100)
  komoditas: string;

  @Type(() => Number)
  @IsNumber({}, { message: 'Jumlah kg harus berupa angka.' })
  @IsPositive({ message: 'Jumlah kg harus lebih dari 0.' })
  jumlah_kg: number;

  @Type(() => Number)
  @IsNumber({}, { message: 'Harga awal harus berupa angka.' })
  @IsPositive({ message: 'Harga awal harus lebih dari 0.' })
  harga_awal: number;

  @Type(() => Number)
  @IsInt({ message: 'Durasi jam harus berupa bilangan bulat.' })
  @Min(1, { message: 'Durasi lelang minimal 1 jam.' })
  durasi_jam: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({}, { message: 'Harga final harus berupa angka.' })
  @IsPositive({ message: 'Harga final harus lebih dari 0.' })
  harga_final?: number;

  @IsOptional()
  @IsIn(['GOOD', 'BAD', 'good', 'bad'], {
    message: 'Grade harus GOOD atau BAD.',
  })
  grade?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  deskripsi_kondisi?: string;
}
