import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Bid } from '../database/entities/bid.entity.js';
import { Lelang } from '../database/entities/lelang.entity.js';
import { Users } from '../database/entities/users.entity.js';
import { AuthModule } from '../auth/auth.module.js';
import { AiModule } from '../ai/ai.module.js';
import { LelangController } from './lelang.controller.js';
import { LelangService } from './lelang.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Lelang, Bid, Users]), AuthModule, AiModule],
  controllers: [LelangController],
  providers: [LelangService],
  exports: [LelangService],
})
export class LelangModule {}
