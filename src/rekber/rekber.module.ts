import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthModule } from '../auth/auth.module.js';
import { Bid } from '../database/entities/bid.entity.js';
import { Lelang } from '../database/entities/lelang.entity.js';
import { RekberTransaksi } from '../database/entities/rekber-transaksi.entity.js';
import { Users } from '../database/entities/users.entity.js';
import { RekberController } from './rekber.controller.js';
import { RekberService } from './rekber.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([RekberTransaksi, Lelang, Bid, Users]),
    AuthModule,
  ],
  controllers: [RekberController],
  providers: [RekberService],
  exports: [RekberService],
})
export class RekberModule {}
