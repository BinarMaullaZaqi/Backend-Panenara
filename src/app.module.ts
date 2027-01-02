
import { Module } from '@nestjs/common';
import { CacheModule } from '@nestjs/cache-manager';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';

import { HealthModule } from './health/health.module.js';
import { UsersModule } from './users/users.module.js';
import { AdminModule } from './admin/admin.module.js';
import { SuperAdminModule } from './super-admin/super-admin.module.js';
import { PetaniVerifikasiModule } from './petani-verifikasi/petani-verifikasi.module.js';
import { PembeliVerifikasiModule } from './pembeli-verifikasi/pembeli-verifikasi.module.js';

import { Users } from './database/entities/users.entity.js';
import { Admin } from './database/entities/admin.entity.js';
import { SuperAdmin } from './database/entities/super-admin.entity.js';
import { PetaniVerifikasi } from './database/entities/petani-verifikasi.entity.js';
import { PembeliVerifikasi } from './database/entities/pembeli-verifikasi.entity.js';
import { Lelang } from './database/entities/lelang.entity.js';
import { Bid } from './database/entities/bid.entity.js';
import { LotDraft } from './database/entities/lot-draft.entity.js';
import { Investasi } from './database/entities/investasi.entity.js';
import { InvestasiPendanaan } from './database/entities/investasi-pendanaan.entity.js';
import { RabItem } from './database/entities/rab-item.entity.js';
import { AgentLog } from './database/entities/agent-log.entity.js';
import { RekberTransaksi } from './database/entities/rekber-transaksi.entity.js';
import { Rating } from './database/entities/rating.entity.js';
import { ProgressTanam } from './database/entities/progress-tanam.entity.js';
import { AuthModule } from './auth/auth.module.js';
import { AiModule } from './ai/ai.module.js';
import { LelangModule } from './lelang/lelang.module.js';
import { BidModule } from './bid/bid.module.js';
import { InvestasiModule } from './investasi/investasi.module.js';
import { AgentModule } from './agent/agent.module.js';
import { RekberModule } from './rekber/rekber.module.js';
import { RatingModule } from './rating/rating.module.js';
import { ProgressTanamModule } from './progress-tanam/progress-tanam.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),

    CacheModule.register({
      isGlobal: true,
      ttl: 60_000,
      max: 500,
    }),

    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        type: 'postgres',
        host: configService.get<string>('DB_HOST'),
        port: Number(configService.get<string>('DB_PORT', '5432')),
        username: configService.get<string>('DB_USER'),
        password: configService.get<string>('DB_PASSWORD'),
        database: configService.get<string>('DB_NAME'),

        entities: [
          Users,
          Admin,
          SuperAdmin,
          PetaniVerifikasi,
          PembeliVerifikasi,
          Lelang,
          Bid,
          LotDraft,
          Investasi,
          InvestasiPendanaan,
          RabItem,
          AgentLog,
          RekberTransaksi,
          Rating,
          ProgressTanam,
        ],

        autoLoadEntities: true,
        synchronize: false,
        logging: false,
      }),
    }),

    HealthModule,
    UsersModule,
    AdminModule,
    SuperAdminModule,
    PetaniVerifikasiModule,
    PembeliVerifikasiModule,
    AuthModule,
    AiModule,
    LelangModule,
    BidModule,
    InvestasiModule,
    AgentModule,
    RekberModule,
    RatingModule,
    ProgressTanamModule,
  ],
})
export class AppModule {}
