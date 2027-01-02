import { Type } from 'class-transformer';
import { IsNumber, Min } from 'class-validator';

export class DanaiInvestasiDto {
  @Type(() => Number)
  @IsNumber()
  @Min(1000)
  nominal: number;
}
