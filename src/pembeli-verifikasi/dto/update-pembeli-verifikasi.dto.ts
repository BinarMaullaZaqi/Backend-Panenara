import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdatePembeliVerifikasiDto {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  alamat?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  nama_usaha?: string;

  @IsOptional()
  @IsIn(['menunggu', 'terverifikasi', 'ditolak'], {
    message: 'Status harus menunggu, terverifikasi, atau ditolak.',
  })
  status?: 'menunggu' | 'terverifikasi' | 'ditolak';

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  catatan?: string;
}
