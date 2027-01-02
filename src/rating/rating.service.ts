import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';

import { Rating } from '../database/entities/rating.entity.js';
import { RekberTransaksi } from '../database/entities/rekber-transaksi.entity.js';
import { Users } from '../database/entities/users.entity.js';
import { CreateRatingDto } from './dto/create-rating.dto.js';

export function computeCreditScoreDelta(skor: number): number {
  if (skor >= 4) return 2;
  if (skor === 3) return 0;
  return -4;
}

export function clampCreditScore(score: number): number {
  return Math.max(0, Math.min(100, Math.round(score)));
}

@Injectable()
export class RatingService {
  constructor(
    @InjectRepository(Rating)
    private readonly ratingRepo: Repository<Rating>,
    @InjectRepository(Users)
    private readonly usersRepo: Repository<Users>,
    private readonly dataSource: DataSource,
  ) {}

  async createRating(reviewerId: string, dto: CreateRatingDto) {
    return this.dataSource.transaction(async (manager) => {
      const rekber = await manager.findOne(RekberTransaksi, {
        where: { id: dto.rekber_id },
      });
      if (!rekber) {
        throw new NotFoundException('Transaksi rekber tidak ditemukan.');
      }
      if (rekber.status !== 'SELESAI') {
        throw new BadRequestException(
          'Rating hanya dapat diberikan setelah transaksi rekber selesai (SELESAI).',
        );
      }

      let targetUserId: string;
      if (rekber.pembeli_id === reviewerId) {
        targetUserId = rekber.petani_id;
      } else if (rekber.petani_id === reviewerId) {
        targetUserId = rekber.pembeli_id;
      } else {
        throw new ForbiddenException(
          'Anda bukan pihak dalam transaksi rekber ini.',
        );
      }

      const existing = await manager.findOne(Rating, {
        where: { rekber_id: dto.rekber_id, reviewer_id: reviewerId },
      });
      if (existing) {
        throw new BadRequestException(
          'Anda sudah memberikan rating untuk transaksi ini.',
        );
      }

      const targetUser = await manager.findOne(Users, {
        where: { id: targetUserId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!targetUser) {
        throw new NotFoundException('Pengguna target rating tidak ditemukan.');
      }

      const currentCount = Number(targetUser.rating_count ?? 0);
      const currentAvg = Number(targetUser.rating_avg ?? 0);
      const newCount = currentCount + 1;
      const newAvg =
        Math.round(((currentAvg * currentCount + dto.skor) / newCount) * 100) /
        100;
      const currentCredit = Number(targetUser.credit_score ?? 50);
      const newCredit = clampCreditScore(
        currentCredit + computeCreditScoreDelta(dto.skor),
      );

      targetUser.rating_count = newCount;
      targetUser.rating_avg = newAvg.toFixed(2);
      targetUser.credit_score = newCredit;
      await manager.save(Users, targetUser);

      const rating = manager.create(Rating, {
        rekber_id: dto.rekber_id,
        reviewer_id: reviewerId,
        target_user_id: targetUserId,
        skor: dto.skor,
        ulasan: dto.ulasan?.trim() ?? null,
      });
      const savedRating = await manager.save(Rating, rating);

      return {
        rating: savedRating,
        target_user: {
          id: targetUser.id,
          rating_avg: targetUser.rating_avg,
          rating_count: targetUser.rating_count,
          credit_score: targetUser.credit_score,
        },
      };
    });
  }

  async findByUser(userId: string) {
    const user = await this.usersRepo.findOne({
      where: { id: userId },
      select: {
        id: true,
        nama: true,
        rating_avg: true,
        rating_count: true,
        credit_score: true,
      },
    });
    if (!user) {
      throw new NotFoundException('Pengguna tidak ditemukan.');
    }

    const ratings = await this.ratingRepo.find({
      where: { target_user_id: userId },
      relations: { reviewer: true },
      select: {
        reviewer: { id: true, nama: true, foto_profil: true },
      },
      order: { created_at: 'DESC' },
    });

    return { user, ratings };
  }
}
