import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import type { DataSource, Repository } from 'typeorm';

import { InvestasiService } from './investasi.service.js';
import type { Investasi } from '../database/entities/investasi.entity.js';
import type { Users } from '../database/entities/users.entity.js';

describe('InvestasiService', () => {
  let investasiRepo: {
    find: ReturnType<typeof vi.fn>;
    findOne: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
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

  it('publishes DRAFT investasi to OPEN for owner petani', async () => {
    investasiRepo.findOne.mockResolvedValue({
      id: '50',
      petani_id: '1',
      status: 'DRAFT',
      total_rab: 2750000,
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
});
