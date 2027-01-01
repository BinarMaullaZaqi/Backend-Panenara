import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class BatalRekberDto {
  @IsNotEmpty({ message: 'Alasan pembatalan wajib diisi.' })
  @IsString()
  @MaxLength(1000)
  catatan: string;
}
