import { IsOptional, IsString, MaxLength } from 'class-validator';

export class KirimRekberDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  resi_pengiriman?: string;
}
