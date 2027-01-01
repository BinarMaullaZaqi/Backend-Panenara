import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreatePembeliVerifikasiDto {
  @IsNotEmpty({ message: 'Alamat wajib diisi.' })
  @IsString({ message: 'Alamat harus berupa teks.' })
  @MaxLength(1000)
  alamat: string;

  @IsOptional()
  @IsString({ message: 'Nama usaha harus berupa teks.' })
  @MaxLength(150)
  nama_usaha?: string;
}
