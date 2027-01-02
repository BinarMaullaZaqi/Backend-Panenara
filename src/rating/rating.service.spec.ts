import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { DataSource, Repository } from 'typeorm';

import { RatingService } from './rating.service.js';
import type { Rating } from '../database/entities/rating.entity.js';
import type { Users } from '../database/entities/users.entity.js';

describe('RatingService', () => {
  let ratingRepo: { find: ReturnType<typeof vi.fn> };
  let usersRepo: { findOne: ReturnType<typeof vi.fn> };
  let manager: {
    findOne: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
  };
  let dataSource: { transaction: ReturnType<typeof vi.fn> };
  let service: RatingService;

  beforeEach(() => {
    ratingRepo = { find: vi.fn() };
    usersRepo = { findOne: vi.fn() };
    manager = {
      findOne: vi.fn(),
      create: vi.fn((_e: unknown, d: unknown) => d),
      save: vi.fn(async (_e: unknown, d: Record<string, unknown>) => ({
        id: '1',
        ...d,
      })),
    };
    dataSource = {
      transaction: vi.fn(async (cb: (m: typeof manager) => Promise<unknown>) =>
        cb(manager),
      ),
    };

    service = new RatingService(
      ratingRepo as unknown as Repository<Rating>,
      usersRepo as unknown as Repository<Users>,
      dataSource as unknown as DataSource,
    );
  });

  it('rejects rating when rekber is not SELESAI', async () => {
    manager.findOne.mockResolvedValueOnce({
      id: '10',
      status: 'MENUNGGU_PEMBAYARAN',
      petani_id: '1',
      pembeli_id: '2',
    });

    await expect(
      service.createRating('2', { rekber_id: '10', skor: 5 }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects rating from user not involved in rekber', async () => {
    manager.findOne.mockResolvedValueOnce({
      id: '10',
      status: 'SELESAI',
      petani_id: '1',
      pembeli_id: '2',
    });

    await expect(
      service.createRating('99', { rekber_id: '10', skor: 5 }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('updates rating_avg, rating_count, and increases credit_score for 5-star rating', async () => {
    manager.findOne
      .mockResolvedValueOnce({
        id: '10',
        status: 'SELESAI',
        petani_id: '1',
        pembeli_id: '2',
      })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: '1',
        rating_avg: 4,
        rating_count: 1,
        credit_score: 50,
      });

    const res = await service.createRating('2', {
      rekber_id: '10',
      skor: 5,
      ulasan: 'Buah segar sesuai grade',
    });

    expect(res.target_user.rating_count).toBe(2);
    expect(res.target_user.rating_avg).toBe('4.50');
    expect(res.target_user.credit_score).toBe(52);
  });

  it('decreases credit_score for low rating (1-2 stars)', async () => {
    manager.findOne
      .mockResolvedValueOnce({
        id: '10',
        status: 'SELESAI',
        petani_id: '1',
        pembeli_id: '2',
      })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: '2',
        rating_avg: 0,
        rating_count: 0,
        credit_score: 50,
      });

    const res = await service.createRating('1', {
      rekber_id: '10',
      skor: 1,
    });

    expect(res.target_user.credit_score).toBe(46);
  });
});
