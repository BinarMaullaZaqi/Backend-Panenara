import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthModule } from '../auth/auth.module.js';
import { Investasi } from '../database/entities/investasi.entity.js';
import { ProgressTanam } from '../database/entities/progress-tanam.entity.js';
import { ProgressTanamController } from './progress-tanam.controller.js';
import { ProgressTanamService } from './progress-tanam.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([ProgressTanam, Investasi]),
    AuthModule,
  ],
  controllers: [ProgressTanamController],
  providers: [ProgressTanamService],
  exports: [ProgressTanamService],
})
export class ProgressTanamModule {}
