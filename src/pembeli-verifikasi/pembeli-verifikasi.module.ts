import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { PembeliVerifikasi } from '../database/entities/pembeli-verifikasi.entity.js';
import { Users } from '../database/entities/users.entity.js';
import { AuthModule } from '../auth/auth.module.js';
import { PembeliVerifikasiController } from './pembeli-verifikasi.controller.js';
import { PembeliVerifikasiService } from './pembeli-verifikasi.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([PembeliVerifikasi, Users]), AuthModule],
  controllers: [PembeliVerifikasiController],
  providers: [PembeliVerifikasiService],
  exports: [PembeliVerifikasiService],
})
export class PembeliVerifikasiModule {}
