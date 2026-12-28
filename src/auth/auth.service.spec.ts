import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  ConflictException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { OAuth2Client } from 'google-auth-library';
import type { Repository } from 'typeorm';

import { AuthService } from './auth.service.js';
import type { Users } from '../database/entities/users.entity.js';

function createMockUsersRepository() {
  const queryBuilder = {
    addSelect: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    getOne: vi.fn(),
  };

  const repo = {
    findOne: vi.fn(),
    create: vi.fn((data: Partial<Users>) => ({ ...data })),
    save: vi.fn(async (entity: Partial<Users>) => ({
      id: entity.id ?? '10',
      nama: entity.nama ?? '',
      email: entity.email ?? '',
      password_hash: entity.password_hash ?? null,
      no_hp: entity.no_hp ?? null,
      google_id: entity.google_id ?? null,
      foto_profil: entity.foto_profil ?? null,
      provider: entity.provider ?? 'local',
      role: entity.role ?? 'pembeli_investor',
      status: entity.status ?? 'active',
      status_verifikasi: entity.status_verifikasi ?? 'belum_verifikasi',
    })),
    createQueryBuilder: vi.fn(() => queryBuilder),
  };

  return { repo, queryBuilder };
}

describe('AuthService (Local & Google Auth)', () => {
  let service: AuthService;
  let mockRepo: ReturnType<typeof createMockUsersRepository>['repo'];
  let mockQb: ReturnType<typeof createMockUsersRepository>['queryBuilder'];
  let jwtService: { signAsync: ReturnType<typeof vi.fn> };
  let configService: { get: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    vi.restoreAllMocks();
    const created = createMockUsersRepository();
    mockRepo = created.repo;
    mockQb = created.queryBuilder;

    jwtService = {
      signAsync: vi.fn().mockResolvedValue('mocked.panennara.jwt'),
    };

    configService = {
      get: vi.fn((key: string) =>
        key === 'GOOGLE_CLIENT_ID' ? 'test-client-id.apps.googleusercontent.com' : undefined,
      ),
    };

    service = new AuthService(
      mockRepo as unknown as Repository<Users>,
      jwtService as unknown as JwtService,
      configService as unknown as ConfigService,
    );
  });

  it('login lokal tetap berhasil untuk user dengan password_hash valid', async () => {
    const hash = await bcrypt.hash('rahasia123', 4);
    mockQb.getOne.mockResolvedValue({
      id: '1',
      nama: 'Budi',
      email: 'budi@panennara.id',
      password_hash: hash,
      role: 'petani',
      status: 'active',
    });

    const result = await service.login({
      email: 'budi@panennara.id',
      password: 'rahasia123',
    });

    expect(result.access_token).toBe('mocked.panennara.jwt');
    expect(result.user.role).toBe('petani');
    expect(result.user).not.toHaveProperty('password_hash');
    expect(jwtService.signAsync).toHaveBeenCalledWith({
      sub: '1',
      email: 'budi@panennara.id',
      role: 'petani',
    });
  });

  it('login lokal menolak akun Google-only (password_hash null) tanpa error bcrypt', async () => {
    mockQb.getOne.mockResolvedValue({
      id: '2',
      nama: 'Siti Google',
      email: 'siti@gmail.com',
      password_hash: null,
      role: 'pembeli_investor',
      status: 'active',
    });

    await expect(
      service.login({ email: 'siti@gmail.com', password: 'apa-saja' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('login lokal menolak akun yang ditangguhkan', async () => {
    const hash = await bcrypt.hash('rahasia123', 4);
    mockQb.getOne.mockResolvedValue({
      id: '3',
      nama: 'Akun Suspended',
      email: 'suspend@panennara.id',
      password_hash: hash,
      role: 'petani',
      status: 'suspended',
    });

    await expect(
      service.login({ email: 'suspend@panennara.id', password: 'rahasia123' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('register menolak email duplikat (case-insensitive)', async () => {
    mockQb.getOne.mockResolvedValue({
      id: '4',
      email: 'petani@panennara.id',
    });

    await expect(
      service.register({
        nama: 'Petani Baru',
        email: 'Petani@Panennara.id',
        password: 'Password123!',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('googleAuth mengembalikan 503 jika GOOGLE_CLIENT_ID belum dikonfigurasi', async () => {
    configService.get.mockReturnValue(undefined);

    await expect(
      service.googleAuth({ idToken: 'dummy-token' }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('googleAuth menolak token Google yang tidak valid', async () => {
    vi.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockRejectedValue(
      new Error('Wrong recipient'),
    );

    await expect(
      service.googleAuth({ idToken: 'invalid-token' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('googleAuth menolak token jika email_verified bukan true', async () => {
    vi.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockResolvedValue({
      getPayload: () => ({
        sub: 'google-sub-123',
        email: 'unverified@gmail.com',
        email_verified: false,
        name: 'Belum Verifikasi',
      }),
    } as never);

    await expect(
      service.googleAuth({ idToken: 'unverified-token' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('register menetapkan role default guest dan menyimpan nama asli', async () => {
    mockQb.getOne.mockResolvedValue(null);

    const result = await service.register({
      nama: 'Amin Hidayat',
      email: 'Amin@Gmail.com',
      password: 'Password123!',
      no_hp: '081234567890',
    });

    expect(mockRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        nama: 'Amin Hidayat',
        email: 'amin@gmail.com',
        role: 'guest',
        status: 'active',
        status_verifikasi: 'belum_verifikasi',
        provider: 'local',
      }),
    );
    expect(result.data.nama).toBe('Amin Hidayat');
    expect(result.data.role).toBe('guest');
    expect(result.data).not.toHaveProperty('password_hash');
  });

  it('getProfile mengembalikan data profil asli dari database', async () => {
    mockRepo.findOne.mockResolvedValue({
      id: '15',
      nama: 'Amin Hidayat',
      email: 'amin@gmail.com',
      no_hp: '081234567890',
      role: 'guest',
      status: 'active',
      status_verifikasi: 'belum_verifikasi',
      foto_profil: null,
      provider: 'local',
      created_at: new Date('2026-12-28T10:00:00Z'),
    });

    const result = await service.getProfile('15');
    expect(result.user.sub).toBe('15');
    expect(result.user.nama).toBe('Amin Hidayat');
    expect(result.user.role).toBe('guest');
    expect(result.user).not.toHaveProperty('password_hash');
  });

  it('googleAuth membuat akun baru dengan role default guest dan menerbitkan JWT', async () => {
    vi.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockResolvedValue({
      getPayload: () => ({
        sub: 'google-sub-new',
        email: 'Investor@Gmail.com',
        email_verified: true,
        name: 'Andi Investor',
        picture: 'https://lh3.googleusercontent.com/avatar.jpg',
      }),
    } as never);

    mockRepo.findOne.mockResolvedValue(null);
    mockQb.getOne.mockResolvedValue(null);

    const result = await service.googleAuth({ idToken: 'valid-google-token' });

    expect(mockRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        nama: 'Andi Investor',
        email: 'investor@gmail.com',
        password_hash: null,
        google_id: 'google-sub-new',
        foto_profil: 'https://lh3.googleusercontent.com/avatar.jpg',
        provider: 'google',
        role: 'guest',
        status: 'active',
        status_verifikasi: 'belum_verifikasi',
      }),
    );
    expect(result.is_new_user).toBe(true);
    expect(result.access_token).toBe('mocked.panennara.jwt');
    expect(result.user.role).toBe('guest');
    expect(result.user).not.toHaveProperty('password_hash');
  });

  it('googleAuth login ulang akun Google yang sudah terdaftar tanpa membuat duplikat', async () => {
    vi.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockResolvedValue({
      getPayload: () => ({
        sub: 'google-sub-existing',
        email: 'existing@gmail.com',
        email_verified: true,
        name: 'Andi Investor',
        picture: 'https://lh3.googleusercontent.com/avatar2.jpg',
      }),
    } as never);

    mockRepo.findOne.mockResolvedValue({
      id: '42',
      nama: 'Andi Investor',
      email: 'existing@gmail.com',
      google_id: 'google-sub-existing',
      foto_profil: 'https://lh3.googleusercontent.com/avatar.jpg',
      provider: 'google',
      role: 'pembeli_investor',
      status: 'active',
      status_verifikasi: 'belum_verifikasi',
    });

    const result = await service.googleAuth({ idToken: 'valid-google-token' });

    expect(mockRepo.create).not.toHaveBeenCalled();
    expect(result.is_new_user).toBe(false);
    expect(result.access_token).toBe('mocked.panennara.jwt');
    expect(result.user.id).toBe('42');
    expect(result.user).not.toHaveProperty('password_hash');
  });

  it('googleAuth menghubungkan akun lokal yang email-nya cocok dan mempertahankan role lama', async () => {
    vi.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockResolvedValue({
      getPayload: () => ({
        sub: 'google-sub-link',
        email: 'petani@panennara.id',
        email_verified: true,
        name: 'Pak Tani',
        picture: 'https://lh3.googleusercontent.com/tani.jpg',
      }),
    } as never);

    mockRepo.findOne.mockResolvedValue(null);
    mockQb.getOne.mockResolvedValue({
      id: '7',
      nama: 'Pak Tani',
      email: 'petani@panennara.id',
      password_hash: '$2b$10$existinghash',
      google_id: null,
      foto_profil: null,
      provider: 'local',
      role: 'petani',
      status: 'active',
      status_verifikasi: 'terverifikasi',
    });

    const result = await service.googleAuth({ idToken: 'valid-google-token' });

    expect(mockRepo.save).toHaveBeenCalledWith(
      expect.objectContaining({
        id: '7',
        google_id: 'google-sub-link',
        foto_profil: 'https://lh3.googleusercontent.com/tani.jpg',
        provider: 'both',
        role: 'petani',
      }),
    );
    expect(result.is_new_user).toBe(false);
    expect(result.user.role).toBe('petani');
    expect(result.user.provider).toBe('both');
    expect(result.user).not.toHaveProperty('password_hash');
  });

  it('googleAuth menolak jika email sudah terhubung ke google_id berbeda', async () => {
    vi.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockResolvedValue({
      getPayload: () => ({
        sub: 'google-sub-attacker',
        email: 'user@panennara.id',
        email_verified: true,
        name: 'Other',
      }),
    } as never);

    mockRepo.findOne.mockResolvedValue(null);
    mockQb.getOne.mockResolvedValue({
      id: '8',
      nama: 'User Asli',
      email: 'user@panennara.id',
      password_hash: '$2b$10$hash',
      google_id: 'google-sub-owner',
      provider: 'both',
      role: 'pembeli_investor',
      status: 'active',
    });

    await expect(
      service.googleAuth({ idToken: 'valid-google-token' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('googleAuth menolak akun yang statusnya tidak aktif', async () => {
    vi.spyOn(OAuth2Client.prototype, 'verifyIdToken').mockResolvedValue({
      getPayload: () => ({
        sub: 'google-sub-suspended',
        email: 'suspended@gmail.com',
        email_verified: true,
        name: 'Suspended User',
      }),
    } as never);

    mockRepo.findOne.mockResolvedValue({
      id: '9',
      nama: 'Suspended User',
      email: 'suspended@gmail.com',
      google_id: 'google-sub-suspended',
      provider: 'google',
      role: 'pembeli_investor',
      status: 'suspended',
      status_verifikasi: 'belum_verifikasi',
    });

    await expect(
      service.googleAuth({ idToken: 'valid-google-token' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
