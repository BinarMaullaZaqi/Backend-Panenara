import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { DataSource, Repository } from 'typeorm';

import { BidEventsService } from './bid-events.service.js';
import { BidService } from './bid.service.js';
import type { Bid } from '../database/entities/bid.entity.js';
import type { Users } from '../database/entities/users.entity.js';

describe('BidService', () => {
  let bidRepo: {
    find: ReturnType<typeof vi.fn>;
    findOne: ReturnType<typeof vi.fn>;
  };
  let usersRepo: {
    findOne: ReturnType<typeof vi.fn>;
  };
  let manager: {
    getRepository: ReturnType<typeof vi.fn>;
    findOne: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
  };
  let lelangQb: {
    innerJoinAndSelect: ReturnType<typeof vi.fn>;
    setLock: ReturnType<typeof vi.fn>;
    where: ReturnType<typeof vi.fn>;
    getOne: ReturnType<typeof vi.fn>;
  };
  let dataSource: {
    transaction: ReturnType<typeof vi.fn>;
  };
  let bidEvents: BidEventsService;
  let service: BidService;

  beforeEach(() => {
    bidRepo = {
      find: vi.fn(),
      findOne: vi.fn(),
    };
    usersRepo = {
      findOne: vi.fn(),
    };
    lelangQb = {
      innerJoinAndSelect: vi.fn().mockReturnThis(),
      setLock: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      getOne: vi.fn(),
    };
    manager = {
      getRepository: vi.fn(() => ({
        createQueryBuilder: () => lelangQb,
      })),
      findOne: vi.fn(),
      create: vi.fn((_entity: unknown, data: unknown) => data),
      save: vi.fn(async (_entity: unknown, data: Record<string, unknown>) => ({
        id: '99',
        created_at: new Date('2027-01-01T01:00:00Z'),
        ...data,
      })),
    };
    dataSource = {
      transaction: vi.fn(async (cb: (m: typeof manager) => Promise<unknown>) =>
        cb(manager),
      ),
    };

    bidEvents = new BidEventsService();
    service = new BidService(
      bidRepo as unknown as Repository<Bid>,
      usersRepo as unknown as Repository<Users>,
      dataSource as unknown as DataSource,
      bidEvents,
    );
  });

  it('throws NotFoundException when bidder does not exist', async () => {
    usersRepo.findOne.mockResolvedValue(null);
    await expect(
      service.placeBid('2', { lelang_id: '10', nominal: 100000 }),
    ).rejects.toThrow(NotFoundException);
  });

  it('throws ForbiddenException when bidder account is inactive', async () => {
    usersRepo.findOne.mockResolvedValue({ id: '2', status: 'suspended' });
    await expect(
      service.placeBid('2', { lelang_id: '10', nominal: 100000 }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('throws ForbiddenException when bidder role is not pembeli_investor', async () => {
    usersRepo.findOne.mockResolvedValue({
      id: '2',
      status: 'active',
      role: 'guest',
    });
    await expect(
      service.placeBid('2', { lelang_id: '10', nominal: 100000 }),
    ).rejects.toThrow(ForbiddenException);

    usersRepo.findOne.mockResolvedValue({
      id: '3',
      status: 'active',
      role: 'petani',
    });
    await expect(
      service.placeBid('3', { lelang_id: '10', nominal: 100000 }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects self-bidding by lelang owner', async () => {
    usersRepo.findOne.mockResolvedValue({
      id: '1',
      status: 'active',
      role: 'pembeli_investor',
    });
    lelangQb.getOne.mockResolvedValue({
      id: '10',
      status: 'ACTIVE',
      harga_awal: 50000,
      durasi_jam: 24,
      created_at: new Date(),
      petani: { id: '1' },
    });

    await expect(
      service.placeBid('1', { lelang_id: '10', nominal: 60000 }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects bid on expired lelang', async () => {
    usersRepo.findOne.mockResolvedValue({
      id: '2',
      status: 'active',
      role: 'pembeli_investor',
    });
    lelangQb.getOne.mockResolvedValue({
      id: '10',
      status: 'ACTIVE',
      harga_awal: 50000,
      durasi_jam: 1,
      created_at: new Date(Date.now() - 2 * 3_600_000),
      petani: { id: '1' },
    });

    await expect(
      service.placeBid('2', { lelang_id: '10', nominal: 60000 }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects first bid below harga_awal and accepts >= harga_awal', async () => {
    usersRepo.findOne.mockResolvedValue({
      id: '2',
      status: 'active',
      role: 'pembeli_investor',
    });
    lelangQb.getOne.mockResolvedValue({
      id: '10',
      status: 'ACTIVE',
      harga_awal: 50000,
      durasi_jam: 24,
      created_at: new Date(),
      petani: { id: '1' },
    });
    manager.findOne.mockResolvedValue(null);

    await expect(
      service.placeBid('2', { lelang_id: '10', nominal: 40000 }),
    ).rejects.toThrow(BadRequestException);

    const res = await service.placeBid('2', { lelang_id: '10', nominal: 50000 });
    expect(res.nominal).toBe(50000);
    expect(res.highest_bid_now).toBe(50000);
  });

  it('rejects bid <= current highest and accepts higher bid', async () => {
    usersRepo.findOne.mockResolvedValue({
      id: '2',
      status: 'active',
      role: 'pembeli_investor',
    });
    lelangQb.getOne.mockResolvedValue({
      id: '10',
      status: 'ACTIVE',
      harga_awal: 50000,
      durasi_jam: 24,
      created_at: new Date(),
      petani: { id: '1' },
    });
    manager.findOne.mockResolvedValue({ id: '5', nominal: 75000 });

    await expect(
      service.placeBid('2', { lelang_id: '10', nominal: 75000 }),
    ).rejects.toThrow(BadRequestException);

    const emitSpy = vi.spyOn(bidEvents, 'emitBidUpdated');
    const res = await service.placeBid('2', { lelang_id: '10', nominal: 80000 });
    expect(res.highest_bid_now).toBe(80000);
    expect(emitSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        lelang_id: '10',
        bidder_id: '2',
        highest_bid_now: 80000,
      }),
    );
  });
});
