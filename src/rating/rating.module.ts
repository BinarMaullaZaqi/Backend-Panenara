import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthModule } from '../auth/auth.module.js';
import { Rating } from '../database/entities/rating.entity.js';
import { RekberTransaksi } from '../database/entities/rekber-transaksi.entity.js';
import { Users } from '../database/entities/users.entity.js';
import { RatingController } from './rating.controller.js';
import { RatingService } from './rating.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Rating, RekberTransaksi, Users]),
    AuthModule,
  ],
  controllers: [RatingController],
  providers: [RatingService],
  exports: [RatingService],
})
export class RatingModule {}
