import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';

import { Users } from './users.entity.js';

@Entity({ name: 'lot_draft' })
export class LotDraft {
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

  @Column({ type: 'varchar', length: 100, nullable: true })
  komoditas: string | null;

  @Column({ type: 'numeric', precision: 10, scale: 2, nullable: true })
  jumlah_kg: number | null;

  @Column({ type: 'numeric', precision: 12, scale: 2, nullable: true })
  harga_awal: number | null;

  @Column({ type: 'varchar', length: 10, nullable: true })
  grade: string | null; // GOOD | BAD

  @Column({ type: 'float', nullable: true })
  confidence_score: number | null;

  @Column({ type: 'int', nullable: true })
  durasi_jam: number | null;

  @Column({ type: 'text', nullable: true })
  catatan_ai: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  foto_path: string | null;

  @Column({ type: 'boolean', default: false })
  is_outside_model: boolean;

  @Column({ type: 'varchar', length: 30, default: 'AI_MODEL' })
  sumber_grade: string; // AI_MODEL | AGENT_RECOMMENDATION | MANUAL_PETANI

  @Column({ type: 'varchar', length: 20, default: 'DRAFT' })
  status: string; // DRAFT | PUBLISHED

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
