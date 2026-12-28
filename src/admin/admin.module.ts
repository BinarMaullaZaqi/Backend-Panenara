import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Admin } from '../database/entities/admin.entity.js';
import { SuperAdmin } from '../database/entities/super-admin.entity.js';
import { Users } from '../database/entities/users.entity.js';
import { PetaniVerifikasi } from '../database/entities/petani-verifikasi.entity.js';
import { AuthModule } from '../auth/auth.module.js';
import { AdminService } from './admin.service.js';
import { AdminController } from './admin.controller.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Admin, SuperAdmin, Users, PetaniVerifikasi]),
    AuthModule,
  ],
  controllers: [AdminController],
  providers: [AdminService],
  exports: [AdminService],
})
export class AdminModule {}
