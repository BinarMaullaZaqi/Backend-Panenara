import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthModule } from '../auth/auth.module.js';
import { Bid } from '../database/entities/bid.entity.js';
import { Lelang } from '../database/entities/lelang.entity.js';
import { Users } from '../database/entities/users.entity.js';
import { BidEventsService } from './bid-events.service.js';
import { BidController } from './bid.controller.js';
import { BidGateway } from './bid.gateway.js';
import { BidService } from './bid.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Bid, Lelang, Users]), AuthModule],
  controllers: [BidController],
  providers: [BidService, BidEventsService, BidGateway],
  exports: [BidService, BidEventsService],
})
export class BidModule {}
