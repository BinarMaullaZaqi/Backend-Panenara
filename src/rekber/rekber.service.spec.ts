import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { DataSource, Repository } from 'typeorm';

import { RekberService } from './rekber.service.js';
import { Bid } from '../database/entities/bid.entity.js';
import { Lelang } from '../database/entities/lelang.entity.js';
import { RekberTransaksi } from '../database/entities/rekber-transaksi.entity.js';

describe('RekberService', () => {
  let rekberRepo: {
    find: ReturnType<typeof vi.fn>;
    findOne: ReturnType<typeof vi.fn>;
  };
  let lelangQb: {
    innerJoinAndSelect: ReturnType<typeof vi.fn>;
    setLock: ReturnType<typeof vi.fn>;
    where: ReturnType<typeof vi.fn>;
    getOne: ReturnType<typeof vi.fn>;
  };
  let bidQb: {
    innerJoinAndSelect: ReturnType<typeof vi.fn>;
    where: ReturnType<typeof vi.fn>;
    orderBy: ReturnType<typeof vi.fn>;
    getOne: ReturnType<typeof vi.fn>;
  };
  let manager: {
    getRepository: ReturnType<typeof vi.fn>;
    findOne: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
  };
  let dataSource: {
    transaction: ReturnType<typeof vi.fn>;
  };
  let service: RekberService;

  beforeEach(() => {
    rekberRepo = {
      find: vi.fn(),
      findOne: vi.fn(),
    };
    lelangQb = {
      innerJoinAndSelect: vi.fn().mockReturnThis(),
      setLock: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      getOne: vi.fn(),
    };
    bidQb = {
      innerJoinAndSelect: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      getOne: vi.fn(),
    };
    manager = {
      getRepository: vi.fn((entity: unknown) => {
        if (entity === Lelang) {
          return { createQueryBuilder: () => lelangQb };
        }
        if (entity === Bid) {
          return { createQueryBuilder: () => bidQb };
        }
        return {};
      }),
      findOne: vi.fn(),
      create: vi.fn((_entity: unknown, data: unknown) => data),
      save: vi.fn(async (_entity: unknown, data: Record<string, unknown>) => ({
        id: '100',
        ...data,
      })),
    };
    dataSource = {
      transaction: vi.fn(async (cb: (m: typeof manager) => Promise<unknown>) =>
        cb(manager),
      ),
    };

    service = new RekberService(
      rekberRepo as unknown as Repository<RekberTransaksi>,
      dataSource as unknown as DataSource,
    );
  });

  it('rejects creating rekber for active non-expired lelang', async () => {
    lelangQb.getOne.mockResolvedValue({
      id: '10',
      status: 'ACTIVE',
      durasi_jam: 24,
      created_at: new Date(),
      petani: { id: '1' },
    });

    await expect(
      service.createFromLelang('10', '2', 'pembeli_investor'),
    ).rejects.toThrow(BadRequestException);
  });

  it('creates rekber from closed lelang highest bid for winner', async () => {
    lelangQb.getOne.mockResolvedValue({
      id: '10',
      status: 'CLOSED',
      durasi_jam: 24,
      created_at: new Date(),
      petani: { id: '1' },
    });
    manager.findOne.mockResolvedValue(null);
    bidQb.getOne.mockResolvedValue({
      id: '55',
      nominal: 250000,
      bidder: { id: '2' },
    });

    const res = await service.createFromLelang('10', '2', 'pembeli_investor');
    expect(res.status).toBe('MENUNGGU_PEMBAYARAN');
    expect(res.nominal_total).toBe(250000);
    expect(res.pembeli_id).toBe('2');
    expect(res.petani_id).toBe('1');
  });

  it('rejects creating rekber by unrelated user', async () => {
    lelangQb.getOne.mockResolvedValue({
      id: '10',
      status: 'CLOSED',
      durasi_jam: 24,
      created_at: new Date(),
      petani: { id: '1' },
    });
    manager.findOne.mockResolvedValue(null);
    bidQb.getOne.mockResolvedValue({
      id: '55',
      nominal: 250000,
      bidder: { id: '2' },
    });

    await expect(
      service.createFromLelang('10', '999', 'pembeli_investor'),
    ).rejects.toThrow(ForbiddenException);
  });

  it('transitions MENUNGGU_PEMBAYARAN -> MENUNGGU_VERIFIKASI -> DANA_DITAHAN -> DIKIRIM -> DITERIMA_PEMBELI -> SELESAI', async () => {
    const tx = {
      id: '100',
      petani_id: '1',
      pembeli_id: '2',
      status: 'MENUNGGU_PEMBAYARAN',
      bukti_transfer_path: null as string | null,
      catatan_admin: null as string | null,
      resi_pengiriman: null as string | null,
      verified_by: null as string | null,
      verified_at: null as Date | null,
      settled_by: null as string | null,
      settled_at: null as Date | null,
    };
    manager.findOne.mockResolvedValue(tx);

    await service.uploadBuktiTransfer('100', '2', 'storage/rekber/bukti/a.jpg');
    expect(tx.status).toBe('MENUNGGU_VERIFIKASI');

    await service.verifikasiPembayaran('100', '99', { disetujui: true });
    expect(tx.status).toBe('DANA_DITAHAN');
    expect(tx.verified_by).toBe('99');

    await service.tandaiDikirim('100', '1', { resi_pengiriman: 'JNE-123' });
    expect(tx.status).toBe('DIKIRIM');
    expect(tx.resi_pengiriman).toBe('JNE-123');

    await service.konfirmasiDiterima('100', '2');
    expect(tx.status).toBe('DITERIMA_PEMBELI');

    await service.settle('100', '99');
    expect(tx.status).toBe('SELESAI');
    expect(tx.settled_by).toBe('99');
  });

  it('returns to MENUNGGU_PEMBAYARAN when admin rejects bukti transfer', async () => {
    const tx = {
      id: '100',
      status: 'MENUNGGU_VERIFIKASI',
      catatan_admin: null as string | null,
    };
    manager.findOne.mockResolvedValue(tx);

    await service.verifikasiPembayaran('100', '99', {
      disetujui: false,
      catatan: 'Nominal transfer tidak sesuai',
    });
    expect(tx.status).toBe('MENUNGGU_PEMBAYARAN');
    expect(tx.catatan_admin).toBe('Nominal transfer tidak sesuai');
  });
});
