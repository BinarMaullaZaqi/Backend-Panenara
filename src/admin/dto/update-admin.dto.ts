import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  ALLOWED_USER_STATUSES,
  type AllowedUserStatus,
} from './update-user-status.dto.js';

export class UpdateAdminDto {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  nama?: string;

  @IsOptional()
  @IsEmail({}, { message: 'Format email tidak valid' })
  @MaxLength(255)
  email?: string;

  @IsOptional()
  @IsString()
  @MinLength(8, { message: 'Kata sandi baru minimal 8 karakter' })
  password?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  no_hp?: string | null;

  @IsOptional()
  @IsIn(ALLOWED_USER_STATUSES, {
    message: 'Status harus salah satu dari: active, inactive, suspended',
  })
  status?: AllowedUserStatus;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  jabatan?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  wilayah_tugas?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  keterangan?: string | null;
}
