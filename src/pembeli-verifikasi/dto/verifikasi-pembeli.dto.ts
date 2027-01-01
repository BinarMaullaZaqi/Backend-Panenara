import { IsOptional, IsString, MaxLength } from 'class-validator';

export class VerifikasiPembeliDto {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  catatan?: string;
}
