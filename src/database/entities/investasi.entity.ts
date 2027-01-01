import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';

import { Users } from './users.entity.js';
import { RabItem } from './rab-item.entity.js';

@Entity({ name: 'investasi' })
export class Investasi {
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

  @Column({ type: 'varchar', length: 150 })
  judul: string;

  @Column({ type: 'varchar', length: 100 })
  komoditas: string;

  @Column({ type: 'numeric', precision: 10, scale: 2, nullable: true })
  luas_lahan_ha: number | null;

  @Column({ type: 'text', nullable: true })
  deskripsi: string | null;

  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0 })
  total_rab: number;

  @Column({ type: 'numeric', precision: 14, scale: 2, default: 0 })
  dana_terkumpul: number;

  @Column({ type: 'int', default: 90 })
  estimasi_panen_hari: number;

  @Column({ type: 'numeric', precision: 5, scale: 2, nullable: true })
  bagi_hasil_persen: number | null;

  @Column({ type: 'varchar', length: 20, default: 'DRAFT' })
  status: string; // DRAFT | OPEN | FUNDED | CLOSED

  @OneToMany(() => RabItem, (item) => item.investasi, { cascade: true })
  rab_items: Relation<RabItem[]>;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
