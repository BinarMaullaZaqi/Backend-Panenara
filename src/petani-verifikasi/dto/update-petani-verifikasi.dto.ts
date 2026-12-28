import {
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export const ALLOWED_PV_STATUSES = [
  'menunggu',
  'terverifikasi',
  'ditolak',
] as const;

export type AllowedPvStatus = (typeof ALLOWED_PV_STATUSES)[number];

export class UpdatePetaniVerifikasiDto {
  @IsOptional()
  @IsIn(ALLOWED_PV_STATUSES, {
    message: 'Status harus salah satu dari: menunggu, terverifikasi, ditolak',
  })
  status?: AllowedPvStatus;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  catatan?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  alamat?: string;
}
