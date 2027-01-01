import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';

import { Users } from './users.entity.js';

@Entity({ name: 'agent_log' })
export class AgentLog {
  @PrimaryGeneratedColumn('identity', {
    type: 'bigint',
    generatedIdentity: 'ALWAYS',
  })
  id: string;

  @Column({ type: 'bigint' })
  petani_id: string;

  @ManyToOne(() => Users, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'petani_id' })
  petani: Relation<Users>;

  @Column({ type: 'varchar', length: 30 })
  workflow: string; // lot_draft | rab_investasi

  @Column({ type: 'varchar', length: 50 })
  provider: string; // gemini | fallback

  @Column({ type: 'int', default: 0 })
  steps_count: number;

  @Column({ type: 'jsonb', nullable: true })
  tool_calls: Array<{ tool: string; input: unknown; output: unknown }> | null;

  @Column({ type: 'text' })
  user_message: string;

  @Column({ type: 'text' })
  agent_reply: string;

  @Column({ type: 'bigint', nullable: true })
  target_id: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;
}
