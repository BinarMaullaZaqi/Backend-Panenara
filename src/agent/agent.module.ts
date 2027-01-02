import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuthModule } from '../auth/auth.module.js';
import { AiModule } from '../ai/ai.module.js';
import { InvestasiModule } from '../investasi/investasi.module.js';
import { AgentLog } from '../database/entities/agent-log.entity.js';
import { Lelang } from '../database/entities/lelang.entity.js';
import { LotDraft } from '../database/entities/lot-draft.entity.js';
import { Users } from '../database/entities/users.entity.js';
import { AgentController } from './agent.controller.js';
import { AgentService } from './agent.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([LotDraft, Lelang, AgentLog, Users]),
    AuthModule,
    AiModule,
    InvestasiModule,
  ],
  controllers: [AgentController],
  providers: [AgentService],
  exports: [AgentService],
})
export class AgentModule {}
