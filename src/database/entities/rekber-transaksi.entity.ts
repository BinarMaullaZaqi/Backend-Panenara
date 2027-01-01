import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToOne,
  JoinColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';

import { Lelang } from './lelang.entity.js';
import { Users } from './users.entity.js';

@Entity({ name: 'rekber_transaksi' })
export class RekberTransaksi {
  @PrimaryGeneratedColumn('identity', {
    type: 'bigint',
    generatedIdentity: 'ALWAYS',
  })
  id: string;

  @Column({ type: 'bigint', unique: true })
  lelang_id: string;

  @OneToOne(() => Lelang, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'lelang_id' })
  lelang: Relation<Lelang>;

  @Column({ type: 'bigint' })
  petani_id: string;

  @ManyToOne(() => Users, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'petani_id' })
  petani: Relation<Users>;

  @Column({ type: 'bigint' })
  pembeli_id: string;

  @ManyToOne(() => Users, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'pembeli_id' })
  pembeli: Relation<Users>;

  @Column({ type: 'numeric', precision: 14, scale: 2 })
  nominal_total: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0 })
  biaya_admin: number;

  @Column({ type: 'numeric', precision: 14, scale: 2 })
  nominal_bersih_petani: number;

  @Column({ type: 'varchar', length: 30, default: 'MANUAL_TRANSFER' })
  metode_pembayaran: string; // MANUAL_TRANSFER | PAYMENT_GATEWAY

  @Column({ type: 'varchar', length: 150, nullable: true })
  referensi_eksternal: string | null;

  @Column({ type: 'varchar', nullable: true })
  bukti_transfer_path: string | null;

  @Column({ type: 'varchar', length: 30, default: 'MENUNGGU_PEMBAYARAN' })
  status: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  resi_pengiriman: string | null;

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
