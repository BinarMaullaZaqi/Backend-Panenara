import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';

import { Investasi } from './investasi.entity.js';

@Entity({ name: 'rab_item' })
export class RabItem {
  @PrimaryGeneratedColumn('identity', {
    type: 'bigint',
    generatedIdentity: 'ALWAYS',
  })
  id: string;

  @Column({ type: 'bigint' })
  investasi_id: string;

  @ManyToOne(() => Investasi, (investasi) => investasi.rab_items, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'investasi_id' })
  investasi: Relation<Investasi>;

  @Column({ type: 'varchar', length: 50 })
  kategori: string; // bibit | pupuk | pestisida | tenaga_kerja | peralatan | lainnya

  @Column({ type: 'varchar', length: 150 })
  nama_item: string;

  @Column({ type: 'numeric', precision: 10, scale: 2 })
  jumlah: number;

  @Column({ type: 'varchar', length: 30 })
  satuan: string;

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  harga_satuan: number;

  @Column({ type: 'numeric', precision: 14, scale: 2 })
  subtotal: number;

  @Column({ type: 'text', nullable: true })
  catatan: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;
}
