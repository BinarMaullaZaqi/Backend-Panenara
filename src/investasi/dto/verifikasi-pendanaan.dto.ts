import { IsBoolean, IsOptional, IsString } from 'class-validator';

export class VerifikasiPendanaanDto {
  @IsBoolean()
  disetujui: boolean;

  @IsOptional()
  @IsString()
  catatan_admin?: string;
}
