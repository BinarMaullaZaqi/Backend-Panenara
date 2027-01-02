import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { Relation } from 'typeorm';

import { Investasi } from './investasi.entity.js';
import { Users } from './users.entity.js';

@Entity({ name: 'progress_tanam' })
export class ProgressTanam {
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
  petani_id: string;

  @ManyToOne(() => Users, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'petani_id' })
  petani: Relation<Users>;

  @Column({ type: 'varchar', length: 50 })
  fase: string;

  @Column({ type: 'int' })
  persentase: number;

  @Column({ type: 'text' })
  catatan: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  foto_path: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;
}
