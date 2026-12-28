import {
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export const ALLOWED_ADMIN_ROLES = ['admin', 'super_admin'] as const;
export type AllowedAdminRole = (typeof ALLOWED_ADMIN_ROLES)[number];

export class CreateAdminDto {
  @IsNotEmpty({ message: 'Nama lengkap wajib diisi' })
  @IsString({ message: 'Nama lengkap harus berupa teks' })
  @MaxLength(255)
  nama: string;

  @IsNotEmpty({ message: 'Email wajib diisi' })
  @IsEmail({}, { message: 'Format email tidak valid' })
  @MaxLength(255)
  email: string;

  @IsNotEmpty({ message: 'Kata sandi wajib diisi' })
  @IsString({ message: 'Kata sandi harus berupa teks' })
  @MinLength(8, { message: 'Kata sandi minimal 8 karakter' })
  password: string;

  @IsNotEmpty({ message: 'Role admin wajib dipilih' })
  @IsIn(ALLOWED_ADMIN_ROLES, {
    message: 'Role harus salah satu dari: admin, super_admin',
  })
  role: AllowedAdminRole;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  no_hp?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  jabatan?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  wilayah_tugas?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  keterangan?: string;
}
