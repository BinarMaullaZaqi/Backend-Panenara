import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
} from 'typeorm';
import type { Relation } from 'typeorm';

import { Users } from './users.entity.js';
import { Lelang } from './lelang.entity.js';

@Entity({ name: 'bid' })
export class Bid {
  @PrimaryGeneratedColumn('identity', { type: 'bigint', generatedIdentity: 'ALWAYS' })
  id: string;

  @ManyToOne(() => Lelang, (lelang) => lelang.bids, { onDelete: 'CASCADE' })
  lelang: Relation<Lelang>;

  @ManyToOne(() => Users, (user) => user.bids, { onDelete: 'CASCADE' })
  bidder: Relation<Users>;

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  nominal: number;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;
}
