import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import type { DataSource, Repository } from 'typeorm';

import { InvestasiService } from './investasi.service.js';
import type { Investasi } from '../database/entities/investasi.entity.js';
import type { InvestasiPendanaan } from '../database/entities/investasi-pendanaan.entity.js';
import type { Users } from '../database/entities/users.entity.js';

describe('InvestasiService', () => {
  let investasiRepo: {
    find: ReturnType<typeof vi.fn>;
    findOne: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
  };
  let pendanaanRepo: {
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    find: ReturnType<typeof vi.fn>;
    findOne: ReturnType<typeof vi.fn>;
  };
  let usersRepo: {
    findOne: ReturnType<typeof vi.fn>;
  };
  let manager: {
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    findOne: ReturnType<typeof vi.fn>;
    find: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  let dataSource: {
    transaction: ReturnType<typeof vi.fn>;
  };
  let service: InvestasiService;

  beforeEach(() => {
    investasiRepo = {
      find: vi.fn(),
      findOne: vi.fn(),
      save: vi.fn(async (data: unknown) => data),
    };
    pendanaanRepo = {
      create: vi.fn((data: unknown) => data),
      save: vi.fn(async (data: Record<string, unknown>) => ({
        id: '90',
        ...data,
      })),
      find: vi.fn(),
      findOne: vi.fn(),
    };
    usersRepo = {
      findOne: vi.fn(),
    };
    manager = {
      create: vi.fn((_entity: unknown, data: unknown) => data),
      save: vi.fn(async (_entity: unknown, data: unknown) => {
        if (Array.isArray(data)) {
          return data.map((item, idx) => ({ id: String(idx + 1), ...item }));
        }
        return { id: '50', ...(data as Record<string, unknown>) };
      }),
      findOne: vi.fn(),
      find: vi.fn(),
      delete: vi.fn(),
    };
    dataSource = {
      transaction: vi.fn(async (cb: (m: typeof manager) => Promise<unknown>) =>
        cb(manager),
      ),
    };

    service = new InvestasiService(
      investasiRepo as unknown as Repository<Investasi>,
      usersRepo as unknown as Repository<Users>,
      dataSource as unknown as DataSource,
      pendanaanRepo as unknown as Repository<InvestasiPendanaan>,
    );
  });

  it('rejects non-petani users from creating investasi', async () => {
    usersRepo.findOne.mockResolvedValue({ id: '1', role: 'guest' });
    await expect(
      service.create('1', {
        judul: 'Kebun Mangga',
        komoditas: 'Mangga',
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('creates DRAFT investasi and computes total_rab from rab_items', async () => {
    usersRepo.findOne.mockResolvedValue({ id: '1', role: 'petani' });

    const res = await service.create('1', {
      judul: 'Kebun Mangga Harum Manis',
      komoditas: 'Mangga',
      luas_lahan_ha: 2,
      rab_items: [
        {
          kategori: 'bibit',
          nama_item: 'Bibit Mangga',
          jumlah: 100,
          satuan: 'batang',
          harga_satuan: 20000,
        },
        {
          kategori: 'pupuk',
          nama_item: 'Pupuk NPK',
          jumlah: 5,
          satuan: 'karung',
          harga_satuan: 150000,
        },
      ],
    });

    expect(res.status).toBe('DRAFT');
    expect(res.total_rab).toBe(2750000);
    expect(res.rab_items).toHaveLength(2);
  });

  it('rejects publishing investasi with empty RAB or zero total', async () => {
    investasiRepo.findOne.mockResolvedValue({
      id: '50',
      petani_id: '1',
      status: 'DRAFT',
      total_rab: 0,
      rab_items: [],
    });

    await expect(service.publish('50', '1')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('rejects publishing investasi without bagi_hasil_persen', async () => {
    investasiRepo.findOne.mockResolvedValue({
      id: '50',
      petani_id: '1',
      status: 'DRAFT',
      total_rab: 2750000,
      bagi_hasil_persen: null,
      rab_items: [{ id: '1' }],
    });

    await expect(service.publish('50', '1')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('publishes DRAFT investasi to OPEN for owner petani when bagi_hasil_persen is set', async () => {
    investasiRepo.findOne.mockResolvedValue({
      id: '50',
      petani_id: '1',
      status: 'DRAFT',
      total_rab: 2750000,
      bagi_hasil_persen: 40,
      rab_items: [{ id: '1' }],
    });

    const res = await service.publish('50', '1');
    expect(res.status).toBe('OPEN');
  });

  it('rejects public listing of DRAFT investasi', async () => {
    await expect(service.findAll('DRAFT')).rejects.toThrow(ForbiddenException);
    await expect(service.findAll('draft')).rejects.toThrow(ForbiddenException);
  });

  it('protects DRAFT investasi in findOne unless requested by owner', async () => {
    investasiRepo.findOne.mockResolvedValue({
      id: '50',
      petani_id: '1',
      status: 'DRAFT',
    });

    await expect(service.findOne('50')).rejects.toThrow(ForbiddenException);
    await expect(service.findOne('50', '2')).rejects.toThrow(
      ForbiddenException,
    );

    const ownDraft = await service.findOne('50', '1');
    expect(ownDraft.id).toBe('50');

    investasiRepo.findOne.mockResolvedValue({
      id: '51',
      petani_id: '1',
      status: 'OPEN',
    });
    const publicOpen = await service.findOne('51');
    expect(publicOpen.id).toBe('51');
  });

  it('allows pembeli_investor to fund OPEN investasi and rejects exceeding target', async () => {
    usersRepo.findOne.mockResolvedValue({ id: '2', role: 'pembeli_investor' });
    investasiRepo.findOne.mockResolvedValue({
      id: '50',
      status: 'OPEN',
      total_rab: 1000000,
      dana_terkumpul: 400000,
    });

    await expect(
      service.danai('50', '2', { nominal: 700000 }),
    ).rejects.toThrow(BadRequestException);

    const res = await service.danai('50', '2', { nominal: 500000 });
    expect(res.status).toBe('MENUNGGU_PEMBAYARAN');
    expect(res.porsi_persen).toBe(50);
  });

  it('verifies pendanaan, increments dana_terkumpul, and marks investasi FUNDED when target reached', async () => {
    manager.findOne
      .mockResolvedValueOnce({
        id: '90',
        investasi_id: '50',
        nominal: 600000,
        status: 'MENUNGGU_VERIFIKASI',
      })
      .mockResolvedValueOnce({
        id: '50',
        total_rab: 1000000,
        dana_terkumpul: 400000,
        status: 'OPEN',
      });

    const res = await service.verifikasiPendanaan('90', '99', {
      disetujui: true,
    });

    expect(res.pendanaan.status).toBe('TERVERIFIKASI');
    expect(res.investasi.dana_terkumpul).toBe(1000000);
    expect(res.investasi.status).toBe('FUNDED');
  });

  it('rejects verifikasiPendanaan when investasi is not OPEN or nominal exceeds sisaTarget', async () => {
    manager.findOne
      .mockResolvedValueOnce({
        id: '90',
        investasi_id: '50',
        nominal: 500000,
        status: 'MENUNGGU_VERIFIKASI',
      })
      .mockResolvedValueOnce({
        id: '50',
        total_rab: 1000000,
        dana_terkumpul: 1000000,
        status: 'FUNDED',
      });

    await expect(
      service.verifikasiPendanaan('90', '99', { disetujui: true }),
    ).rejects.toThrow(BadRequestException);

    manager.findOne
      .mockResolvedValueOnce({
        id: '91',
        investasi_id: '50',
        nominal: 700000,
        status: 'MENUNGGU_VERIFIKASI',
      })
      .mockResolvedValueOnce({
        id: '50',
        total_rab: 1000000,
        dana_terkumpul: 400000,
        status: 'OPEN',
      });

    await expect(
      service.verifikasiPendanaan('91', '99', { disetujui: true }),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects invalid transfer proof file types (only JPG/PNG/WebP/PDF allowed)', async () => {
    pendanaanRepo.findOne.mockResolvedValue({
      id: '90',
      investor_id: '2',
      status: 'MENUNGGU_PEMBAYARAN',
    });

    await expect(
      service.uploadBuktiTransferPendanaan('90', '2', {
        buffer: Buffer.from('MZ-not-an-image'),
        originalname: 'malware.exe',
        mimetype: 'application/octet-stream',
        size: 15,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('settles FUNDED investasi proportionally and marks status CLOSED', async () => {
    manager.findOne.mockResolvedValueOnce({
      id: '50',
      status: 'FUNDED',
      bagi_hasil_persen: 60,
    });
    manager.find.mockResolvedValueOnce([
      { id: '90', nominal: 600000, status: 'TERVERIFIKASI' },
      { id: '91', nominal: 400000, status: 'TERVERIFIKASI' },
    ]);

    const res = await service.settleInvestasi('50', '99', {
      total_hasil_panen: 2000000,
    });

    expect(res.pool_investor).toBe(1200000);
    expect(res.investasi.status).toBe('CLOSED');
    expect(res.pendanaan_settled[0].nominal_bagi_hasil).toBe(720000);
    expect(res.pendanaan_settled[1].nominal_bagi_hasil).toBe(480000);
  });
});
