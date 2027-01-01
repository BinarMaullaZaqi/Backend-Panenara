import { IsNotEmpty, IsString } from 'class-validator';

export class CreatePetaniVerifikasiDto {
  @IsNotEmpty({ message: 'Alamat wajib diisi.' })
  @IsString({ message: 'Alamat harus berupa teks.' })
  alamat: string;
}
