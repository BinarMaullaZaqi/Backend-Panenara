import {
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  ALLOWED_USER_STATUSES,
  type AllowedUserStatus,
} from './update-user-status.dto.js';

export const ALLOWED_ALL_ROLES = [
  'guest',
  'super_admin',
  'admin',
  'petani',
  'pembeli_investor',
] as const;
export type AllowedAllRole = (typeof ALLOWED_ALL_ROLES)[number];

export const ALLOWED_VERIFICATION_STATUSES = [
  'belum_verifikasi',
  'menunggu',
  'terverifikasi',
  'ditolak',
] as const;
export type AllowedVerificationStatus =
  (typeof ALLOWED_VERIFICATION_STATUSES)[number];

export class CreateUserDto {
  @IsNotEmpty({ message: 'Nama lengkap wajib diisi' })
  @IsString()
  @MaxLength(255)
  nama: string;

  @IsNotEmpty({ message: 'Email wajib diisi' })
  @IsEmail({}, { message: 'Format email tidak valid' })
  @MaxLength(255)
  email: string;

  @IsNotEmpty({ message: 'Kata sandi wajib diisi' })
  @IsString()
  @MinLength(8, { message: 'Kata sandi minimal 8 karakter' })
  password: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  no_hp?: string;

  @IsNotEmpty({ message: 'Role pengguna wajib dipilih' })
  @IsIn(ALLOWED_ALL_ROLES, {
    message:
      'Role harus salah satu dari: guest, super_admin, admin, petani, pembeli_investor',
  })
  role: AllowedAllRole;

  @IsOptional()
  @IsIn(ALLOWED_USER_STATUSES, {
    message: 'Status harus salah satu dari: active, inactive, suspended',
  })
  status?: AllowedUserStatus;

  @IsOptional()
  @IsIn(ALLOWED_VERIFICATION_STATUSES, {
    message:
      'Status verifikasi harus salah satu dari: belum_verifikasi, menunggu, terverifikasi, ditolak',
  })
  status_verifikasi?: AllowedVerificationStatus;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  credit_score?: number;
}
