import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

export class VerifikasiRekberDto {
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean({ message: 'Field disetujui harus berupa boolean.' })
  disetujui: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  catatan?: string;
}
