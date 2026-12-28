import { IsIn, IsNotEmpty, IsString } from 'class-validator';

export const ALLOWED_USER_STATUSES = [
  'active',
  'inactive',
  'suspended',
] as const;

export type AllowedUserStatus = (typeof ALLOWED_USER_STATUSES)[number];

export class UpdateUserStatusDto {
  @IsNotEmpty({ message: 'Status pengguna wajib diisi' })
  @IsString({ message: 'Status pengguna harus berupa teks' })
  @IsIn(ALLOWED_USER_STATUSES, {
    message: 'Status pengguna harus salah satu dari: active, inactive, suspended',
  })
  status: AllowedUserStatus;
}
