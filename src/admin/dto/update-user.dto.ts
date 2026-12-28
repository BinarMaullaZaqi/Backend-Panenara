import {
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  ALLOWED_ALL_ROLES,
  ALLOWED_VERIFICATION_STATUSES,
  type AllowedAllRole,
  type AllowedVerificationStatus,
} from './create-user.dto.js';
import {
  ALLOWED_USER_STATUSES,
  type AllowedUserStatus,
} from './update-user-status.dto.js';

export class UpdateUserDto {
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
  @IsIn(ALLOWED_ALL_ROLES, {
    message:
      'Role harus salah satu dari: guest, super_admin, admin, petani, pembeli_investor',
  })
  role?: AllowedAllRole;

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
