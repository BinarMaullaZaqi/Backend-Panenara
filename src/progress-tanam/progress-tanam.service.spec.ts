import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { Repository } from 'typeorm';

import { ProgressTanamService } from './progress-tanam.service.js';
import type { Investasi } from '../database/entities/investasi.entity.js';
import type { ProgressTanam } from '../database/entities/progress-tanam.entity.js';

describe('ProgressTanamService', () => {
  let progressRepo: {
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    find: ReturnType<typeof vi.fn>;
  };
  let investasiRepo: { findOne: ReturnType<typeof vi.fn> };
  let service: ProgressTanamService;

  beforeEach(() => {
    progressRepo = {
      create: vi.fn((d: unknown) => d),
      save: vi.fn(async (d: Record<string, unknown>) => ({ id: '1', ...d })),
      find: vi.fn(),
    };
    investasiRepo = { findOne: vi.fn() };
    service = new ProgressTanamService(
      progressRepo as unknown as Repository<ProgressTanam>,
      investasiRepo as unknown as Repository<Investasi>,
    );
  });

  it('rejects progress update from non-owner petani', async () => {
    investasiRepo.findOne.mockResolvedValue({
      id: '50',
      petani_id: '1',
      status: 'FUNDED',
    });

    await expect(
      service.create('2', {
        investasi_id: '50',
        fase: 'PENANAMAN',
        persentase: 25,
        catatan: 'Mulai tanam',
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects progress update on DRAFT investasi', async () => {
    investasiRepo.findOne.mockResolvedValue({
      id: '50',
      petani_id: '1',
      status: 'DRAFT',
    });

    await expect(
      service.create('1', {
        investasi_id: '50',
        fase: 'PENANAMAN',
        persentase: 25,
        catatan: 'Mulai tanam',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('saves progress tanam for owner petani', async () => {
    investasiRepo.findOne.mockResolvedValue({
      id: '50',
      petani_id: '1',
      status: 'FUNDED',
    });

    const res = await service.create('1', {
      investasi_id: '50',
      fase: 'PEMELIHARAAN',
      persentase: 60,
      catatan: 'Pemupukan tahap kedua',
    });

    expect(res.fase).toBe('PEMELIHARAAN');
    expect(res.persentase).toBe(60);
    expect(res.foto_path).toBeNull();
  });
});
