import { describe, it, expect, vi, beforeEach } from 'vitest';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import type { DataSource, Repository } from 'typeorm';

import { CreatePetaniVerifikasiDto } from './dto/create-petani-verifikasi.dto.js';
import { PetaniVerifikasiService } from './petani-verifikasi.service.js';
import { PetaniVerifikasi } from '../database/entities/petani-verifikasi.entity.js';
import { Users } from '../database/entities/users.entity.js';

describe('CreatePetaniVerifikasiDto', () => {
  it('accepts body with only alamat without requiring file path fields', async () => {
    const dto = plainToInstance(CreatePetaniVerifikasiDto, {
      alamat: 'Desa Sukamaju No. 12',
    });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it('rejects empty alamat', async () => {
    const dto = plainToInstance(CreatePetaniVerifikasiDto, { alamat: '' });
    const errors = await validate(dto);
    expect(errors.length).toBeGreaterThan(0);
  });
});

describe('PetaniVerifikasiService', () => {
  let manager: {
    findOne: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  let dataSource: {
    transaction: ReturnType<typeof vi.fn>;
  };
  let service: PetaniVerifikasiService;

  beforeEach(() => {
    manager = {
      findOne: vi.fn(),
      save: vi.fn(async (_entity: unknown, data: unknown) => data),
      delete: vi.fn(async () => ({ affected: 1 })),
    };
    dataSource = {
      transaction: vi.fn(async (cb: (m: typeof manager) => Promise<unknown>) =>
        cb(manager),
      ),
    };

    service = new PetaniVerifikasiService(
      {} as Repository<PetaniVerifikasi>,
      {} as Repository<Users>,
      dataSource as unknown as DataSource,
    );
  });

  it('updateByAdmin promotes guest to petani when status set to terverifikasi and demotes when ditolak', async () => {
    const pengajuan = {
      id: '1',
      user_id: '7',
      alamat: 'Jl. Tani',
      status: 'menunggu',
      verifikasi_by: null,
      verifikasi_at: null,
      catatan: null,
    };
    const user = {
      id: '7',
      nama: 'Budi',
      role: 'guest',
      status_verifikasi: 'menunggu',
    };

    manager.findOne
      .mockResolvedValueOnce(pengajuan)
      .mockResolvedValueOnce(user);

    await service.updateByAdmin('1', '99', { status: 'terverifikasi' });
    expect(user.role).toBe('petani');
    expect(user.status_verifikasi).toBe('terverifikasi');

    manager.findOne
      .mockResolvedValueOnce(pengajuan)
      .mockResolvedValueOnce(user);

    await service.updateByAdmin('1', '99', { status: 'ditolak' });
    expect(user.role).toBe('guest');
    expect(user.status_verifikasi).toBe('ditolak');
  });

  it('removeByAdmin resets status_verifikasi and demotes petani back to guest', async () => {
    const pengajuan = { id: '1', user_id: '7' };
    const user = {
      id: '7',
      role: 'petani',
      status_verifikasi: 'terverifikasi',
    };

    manager.findOne
      .mockResolvedValueOnce(pengajuan)
      .mockResolvedValueOnce(user);

    await service.removeByAdmin('1');
    expect(user.status_verifikasi).toBe('belum_verifikasi');
    expect(user.role).toBe('guest');
    expect(manager.delete).toHaveBeenCalledWith(PetaniVerifikasi, { id: '1' });
  });
});
