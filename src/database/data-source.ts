import 'reflect-metadata';
import path from 'node:path';
import { DataSource } from 'typeorm';

import { Users } from './entities/users.entity.js';
import { Admin } from './entities/admin.entity.js';
import { SuperAdmin } from './entities/super-admin.entity.js';
import { PetaniVerifikasi } from './entities/petani-verifikasi.entity.js';
import { PembeliVerifikasi } from './entities/pembeli-verifikasi.entity.js';
import { Lelang } from './entities/lelang.entity.js';
import { Bid } from './entities/bid.entity.js';
import { LotDraft } from './entities/lot-draft.entity.js';
import { Investasi } from './entities/investasi.entity.js';
import { RabItem } from './entities/rab-item.entity.js';
import { AgentLog } from './entities/agent-log.entity.js';
import { RekberTransaksi } from './entities/rekber-transaksi.entity.js';

export default new DataSource({
  type: 'postgres',
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT ?? '5432'),
  username: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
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
    RabItem,
    AgentLog,
    RekberTransaksi,
  ],
  migrations: [path.join(import.meta.dirname, 'migrations', '*.js')],
  synchronize: false,
  logging: false,
});
