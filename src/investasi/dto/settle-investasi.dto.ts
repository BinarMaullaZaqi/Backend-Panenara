import { Type } from 'class-transformer';
import { IsNumber, IsOptional, IsString, Min } from 'class-validator';

export class SettleInvestasiDto {
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  total_hasil_panen: number;

  @IsOptional()
  @IsString()
  catatan_admin?: string;
}
