import { Type } from 'class-transformer';
import { IsNotEmpty, IsNumber, IsNumberString, IsPositive } from 'class-validator';

export class CreateBidDto {
  @IsNotEmpty({ message: 'ID lelang wajib diisi.' })
  @IsNumberString({}, { message: 'ID lelang tidak valid.' })
  lelang_id: string;

  @Type(() => Number)
  @IsNumber({}, { message: 'Nominal bid harus berupa angka.' })
  @IsPositive({ message: 'Nominal bid harus lebih dari 0.' })
  nominal: number;
}
