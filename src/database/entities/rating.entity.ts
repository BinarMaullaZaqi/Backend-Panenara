import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import type { Relation } from 'typeorm';

import { RekberTransaksi } from './rekber-transaksi.entity.js';
import { Users } from './users.entity.js';

@Entity({ name: 'ratings' })
@Unique('uq_ratings_rekber_reviewer', ['rekber_id', 'reviewer_id'])
export class Rating {
  @PrimaryGeneratedColumn('identity', {
    type: 'bigint',
    generatedIdentity: 'ALWAYS',
  })
  id: string;

  @Column({ type: 'bigint' })
  rekber_id: string;

  @ManyToOne(() => RekberTransaksi, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'rekber_id' })
  rekber: Relation<RekberTransaksi>;

  @Column({ type: 'bigint' })
  reviewer_id: string;

  @ManyToOne(() => Users, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'reviewer_id' })
  reviewer: Relation<Users>;

  @Column({ type: 'bigint' })
  target_user_id: string;

  @ManyToOne(() => Users, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'target_user_id' })
  target_user: Relation<Users>;

  @Column({ type: 'int' })
  skor: number;

  @Column({ type: 'text', nullable: true })
  ulasan: string | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;
}
