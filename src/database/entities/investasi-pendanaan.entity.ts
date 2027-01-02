import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';

import { Investasi } from './investasi.entity.js';
import { Users } from './users.entity.js';

@Entity({ name: 'investasi_pendanaan' })
export class InvestasiPendanaan {
  @PrimaryGeneratedColumn('identity', {
    type: 'bigint',
    generatedIdentity: 'ALWAYS',
  })
  id: string;

  @Column({ type: 'bigint' })
  investasi_id: string;

  @ManyToOne(() => Investasi, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'investasi_id' })
  investasi: Relation<Investasi>;

  @Column({ type: 'bigint' })
  investor_id: string;

  @ManyToOne(() => Users, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'investor_id' })
  investor: Relation<Users>;

  @Column({ type: 'numeric', precision: 14, scale: 2 })
  nominal: number;

  @Column({ type: 'numeric', precision: 7, scale: 4, nullable: true })
  porsi_persen: number | null;

  @Column({ type: 'numeric', precision: 14, scale: 2, nullable: true })
  nominal_bagi_hasil: number | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  bukti_transfer_path: string | null;

  @Column({ type: 'varchar', length: 30, default: 'MENUNGGU_PEMBAYARAN' })
  status: string; // MENUNGGU_PEMBAYARAN | MENUNGGU_VERIFIKASI | TERVERIFIKASI | SETTLED | DIBATALKAN

  @Column({ type: 'text', nullable: true })
  catatan_admin: string | null;

  @Column({ type: 'bigint', nullable: true })
  verified_by: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  verified_at: Date | null;

  @Column({ type: 'bigint', nullable: true })
  settled_by: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  settled_at: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
