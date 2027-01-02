import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthModule } from '../auth/auth.module.js';
import { Investasi } from '../database/entities/investasi.entity.js';
import { InvestasiPendanaan } from '../database/entities/investasi-pendanaan.entity.js';
import { RabItem } from '../database/entities/rab-item.entity.js';
import { Users } from '../database/entities/users.entity.js';
import { InvestasiController } from './investasi.controller.js';
import { InvestasiService } from './investasi.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Investasi, InvestasiPendanaan, RabItem, Users]),
    AuthModule,
  ],
  controllers: [InvestasiController],
  providers: [InvestasiService],
  exports: [InvestasiService],
})
export class InvestasiModule {}
