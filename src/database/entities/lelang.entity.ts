import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
} from 'typeorm';
import type { Relation } from 'typeorm';

import { Users } from './users.entity.js';
import { Bid } from './bid.entity.js';

@Entity({ name: 'lelang' })
export class Lelang {
  @PrimaryGeneratedColumn('identity', { type: 'bigint', generatedIdentity: 'ALWAYS' })
  id: string;

  @ManyToOne(() => Users, (user) => user.lelangs, { onDelete: 'CASCADE' })
  petani: Relation<Users>;

  @Column({ type: 'varchar', length: 100 })
  komoditas: string;

  @Column({ type: 'numeric', precision: 10, scale: 2 })
  jumlah_kg: number;

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  harga_awal: number;

  @Column({ type: 'varchar', length: 10 })
  grade: string; // GOOD atau BAD dari AI model

  @Column({ type: 'float', nullable: true })
  confidence_score: number | null; // confidence dari AI classifier (null jika manual/luar model)

  @Column({ type: 'numeric', precision: 12, scale: 2, nullable: true })
  predicted_price: number | null; // harga hasil prediksi RandomForest

  @Column({ type: 'int' })
  durasi_jam: number; // durasi lelang dalam jam

  @Column({ type: 'varchar', length: 20, default: 'DRAFT' })
  status: string; // DRAFT | ACTIVE | CLOSED | TIDAK_LAKU

  @Column({ type: 'varchar', length: 255, nullable: true })
  foto_path: string | null;

  @Column({ type: 'boolean', default: false })
  is_outside_model: boolean;

  @Column({ type: 'varchar', length: 30, default: 'AI_MODEL' })
  sumber_grade: string; // AI_MODEL | AGENT_RECOMMENDATION | MANUAL_PETANI

  @OneToMany(() => Bid, (bid) => bid.lelang)
  bids: Relation<Bid[]>;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}