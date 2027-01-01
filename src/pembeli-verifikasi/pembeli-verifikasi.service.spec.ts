import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import type { DataSource, Repository } from 'typeorm';

import { CreatePembeliVerifikasiDto } from './dto/create-pembeli-verifikasi.dto.js';
import { PembeliVerifikasiService } from './pembeli-verifikasi.service.js';
import { PembeliVerifikasi } from '../database/entities/pembeli-verifikasi.entity.js';
import { Users } from '../database/entities/users.entity.js';

describe('CreatePembeliVerifikasiDto', () => {
  it('accepts valid alamat and optional nama_usaha without file paths', async () => {
    const dto = plainToInstance(CreatePembeliVerifikasiDto, {
      alamat: 'Jl. Merdeka No. 10, Bandung',
      nama_usaha: 'UD Segar Jaya',
    });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it('rejects empty alamat', async () => {
    const dto = plainToInstance(CreatePembeliVerifikasiDto, { alamat: '' });
    const errors = await validate(dto);
    expect(errors.length).toBeGreaterThan(0);
  });
});

describe('PembeliVerifikasiService', () => {
  let repo: {
    find: ReturnType<typeof vi.fn>;
    findOne: ReturnType<typeof vi.fn>;
  };
  let manager: {
    findOne: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  let dataSource: {
    transaction: ReturnType<typeof vi.fn>;
  };
  let service: PembeliVerifikasiService;

  beforeEach(() => {
    repo = {
      find: vi.fn(),
      findOne: vi.fn(),
    };
    manager = {
      findOne: vi.fn(),
      create: vi.fn((_entity: unknown, data: unknown) => data),
      save: vi.fn(async (_entity: unknown, data: unknown) => data),
      delete: vi.fn(async () => ({ affected: 1 })),
    };
    dataSource = {
      transaction: vi.fn(async (cb: (m: typeof manager) => Promise<unknown>) =>
        cb(manager),
      ),
    };

    service = new PembeliVerifikasiService(
      repo as unknown as Repository<PembeliVerifikasi>,
      dataSource as unknown as DataSource,
    );
  });

  it('rejects petani role from submitting pembeli verification', async () => {
    manager.findOne.mockResolvedValueOnce({
      id: '5',
      role: 'petani',
      status_verifikasi: 'terverifikasi',
    });

    await expect(
      service.create(
        '5',
        { alamat: 'Jl. Tani' },
        {
          ktp_file_path: 'a.jpg',
          npwp_file_path: 'b.jpg',
          selfie_file_path: 'c.jpg',
          surat_usaha_file_path: null,
        },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('creates verification submission for guest and sets status menunggu', async () => {
    const user = {
      id: '8',
      role: 'guest',
      status_verifikasi: 'belum_verifikasi',
    };
    manager.findOne.mockResolvedValueOnce(user).mockResolvedValueOnce(null);

    const res = await service.create(
      '8',
      { alamat: 'Jl. Pasar Baru', nama_usaha: 'Toko Buah' },
      {
        ktp_file_path: 'ktp.jpg',
        npwp_file_path: 'npwp.pdf',
        selfie_file_path: 'selfie.jpg',
        surat_usaha_file_path: null,
      },
    );

    expect(user.status_verifikasi).toBe('menunggu');
    expect(res.status).toBe('menunggu');
    expect(res.nama_usaha).toBe('Toko Buah');
  });

  it('prosesVerifikasi promotes guest to pembeli_investor when approved', async () => {
    const pengajuan = {
      id: '3',
      user_id: '8',
      status: 'menunggu',
      verifikasi_by: null,
      verifikasi_at: null,
      catatan: null,
    };
    const user = {
      id: '8',
      nama: 'Siti',
      role: 'guest',
      status_verifikasi: 'menunggu',
    };

    manager.findOne.mockResolvedValueOnce(pengajuan).mockResolvedValueOnce(user);

    const res = await service.prosesVerifikasi(
      '3',
      '99',
      'terverifikasi',
      'Dokumen valid',
    );

    expect(user.role).toBe('pembeli_investor');
    expect(user.status_verifikasi).toBe('terverifikasi');
    expect(res.pembeli.role).toBe('pembeli_investor');
  });

  it('rejects non-numeric id on findOne, updateByAdmin, and removeByAdmin', async () => {
    await expect(service.findOne('abc')).rejects.toThrow(BadRequestException);
    await expect(service.updateByAdmin('abc', '99', {})).rejects.toThrow(
      BadRequestException,
    );
    await expect(service.removeByAdmin('abc')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('removeByAdmin resets status_verifikasi and demotes pembeli_investor to guest', async () => {
    const pengajuan = { id: '3', user_id: '8' };
    const user = {
      id: '8',
      role: 'pembeli_investor',
      status_verifikasi: 'terverifikasi',
    };

    manager.findOne.mockResolvedValueOnce(pengajuan).mockResolvedValueOnce(user);

    await service.removeByAdmin('3');
    expect(user.status_verifikasi).toBe('belum_verifikasi');
    expect(user.role).toBe('guest');
    expect(manager.delete).toHaveBeenCalledWith(PembeliVerifikasi, { id: '3' });
    expect(manager.save).toHaveBeenCalledWith(Users, user);
  });
});
