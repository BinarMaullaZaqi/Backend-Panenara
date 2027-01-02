import { Type } from 'class-transformer';
import { IsInt, IsNotEmpty, IsString, Max, Min } from 'class-validator';

export class CreateProgressTanamDto {
  @IsString()
  @IsNotEmpty()
  investasi_id: string;

  @IsString()
  @IsNotEmpty()
  fase: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  persentase: number;

  @IsString()
  @IsNotEmpty()
  catatan: string;
}
