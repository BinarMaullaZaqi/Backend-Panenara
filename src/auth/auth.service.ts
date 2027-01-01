import {
  Injectable,
  Inject,
  Optional,
  ConflictException,
  UnauthorizedException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { JwtService } from '@nestjs/jwt';
import { OAuth2Client } from 'google-auth-library';

import { Users } from '../database/entities/users.entity.js';
import {
  USER_CACHE_TTL_MS,
  invalidateUserCache,
  userProfileCacheKey,
} from '../users/user-cache.util.js';
import { LoginDto } from './dto/login.dto.js';
import { RegisterDto } from './dto/register.dto.js';
import { GoogleAuthDto } from './dto/google-auth.dto.js';

interface VerifiedGoogleProfile {
  googleId: string;
  email: string;
  nama: string;
  fotoProfil: string | null;
}

@Injectable()
export class AuthService {
  private readonly googleClient = new OAuth2Client();

  constructor(
    @InjectRepository(Users)
    private readonly usersRepository: Repository<Users>,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @Optional()
    @Inject(CACHE_MANAGER)
    private readonly cacheManager?: Cache,
  ) {}

  async login(data: LoginDto) {
    const normalizedEmail = data.email.trim().toLowerCase();
    const user = await this.usersRepository
      .createQueryBuilder('user')
      .addSelect('user.password_hash')
      .where('LOWER(user.email) = LOWER(:email)', { email: normalizedEmail })
      .getOne();

    // Akun Google-only tidak memiliki password_hash lokal
    if (!user || !user.password_hash) {
      throw new UnauthorizedException('Email atau password salah');
    }

    const passwordValid = await bcrypt.compare(
      data.password,
      user.password_hash,
    );

    if (!passwordValid) {
      throw new UnauthorizedException('Email atau password salah');
    }

    if (user.status !== 'active') {
      throw new UnauthorizedException(
        user.status === 'suspended'
          ? 'Akun Anda sedang ditangguhkan'
          : 'Akun tidak aktif',
      );
    }

    const token = await this.signPanennaraToken(user);

    return {
      message: 'Login berhasil',
      access_token: token,
      user: {
        id: user.id,
        nama: user.nama,
        email: user.email,
        no_hp: user.no_hp,
        role: user.role,
        status: user.status,
        status_verifikasi: user.status_verifikasi,
        foto_profil: user.foto_profil,
        provider: user.provider,
        created_at: user.created_at,
      },
    };
  }

  async register(data: RegisterDto) {
    const normalizedEmail = data.email.trim().toLowerCase();
    const emailAda = await this.usersRepository
      .createQueryBuilder('user')
      .where('LOWER(user.email) = LOWER(:email)', { email: normalizedEmail })
      .getOne();

    if (emailAda) {
      throw new ConflictException('Email sudah terdaftar');
    }

    const passwordHash = await bcrypt.hash(data.password, 10);

    // Backend selalu menjadi source of truth: setiap akun baru wajib mendapat role 'guest'.
    // Perubahan ke 'petani' atau 'pembeli_investor' dilakukan lewat alur pemilihan/verifikasi terpisah.
    const user = this.usersRepository.create({
      nama: data.nama.trim(),
      email: normalizedEmail,
      password_hash: passwordHash,
      no_hp: data.no_hp?.trim() || null,
      role: 'guest',
      status: 'active',
      status_verifikasi: 'belum_verifikasi',
      provider: 'local',
    });

    try {
      const userBaru = await this.usersRepository.save(user);
      await invalidateUserCache(this.cacheManager, userBaru.id);

      return {
        message: 'Registrasi berhasil',
        data: {
          id: userBaru.id,
          nama: userBaru.nama,
          email: userBaru.email,
          no_hp: userBaru.no_hp,
          role: userBaru.role,
          status: userBaru.status,
          status_verifikasi: userBaru.status_verifikasi,
          foto_profil: userBaru.foto_profil,
          provider: userBaru.provider,
          created_at: userBaru.created_at,
        },
      };
    } catch (error) {
      const driverCode =
        error instanceof QueryFailedError
          ? (error.driverError as { code?: string } | undefined)?.code
          : undefined;

      if (driverCode === '23505') {
        throw new ConflictException('Email sudah terdaftar');
      }

      throw error;
    }
  }

  async getProfile(userId: string) {
    const cacheKey = userProfileCacheKey(userId);
    let user: Users | null = null;
    if (this.cacheManager) {
      user = (await this.cacheManager.get<Users>(cacheKey)) ?? null;
    }

    if (!user) {
      user = await this.usersRepository.findOne({
        where: { id: userId },
        select: {
          id: true,
          nama: true,
          email: true,
          no_hp: true,
          role: true,
          status: true,
          status_verifikasi: true,
          foto_profil: true,
          provider: true,
          created_at: true,
        },
      });

      if (user && this.cacheManager) {
        await this.cacheManager.set(cacheKey, user, USER_CACHE_TTL_MS);
      }
    }

    if (!user) {
      throw new UnauthorizedException('Akun pengguna tidak ditemukan');
    }

    if (user.status !== 'active') {
      throw new UnauthorizedException(
        user.status === 'suspended'
          ? 'Akun Anda sedang ditangguhkan'
          : 'Akun tidak aktif',
      );
    }

    return {
      message: 'Token valid, akses berhasil',
      user: {
        id: user.id,
        sub: user.id,
        nama: user.nama,
        email: user.email,
        no_hp: user.no_hp,
        role: user.role,
        status: user.status,
        status_verifikasi: user.status_verifikasi,
        foto_profil: user.foto_profil,
        provider: user.provider,
        created_at: user.created_at,
      },
    };
  }

  async googleAuth(data: GoogleAuthDto) {
    const googleProfile = await this.verifyGoogleIdToken(data.idToken);

    // 1. Cari akun yang sudah terhubung dengan Google ID ini
    let user = await this.usersRepository.findOne({
      where: { google_id: googleProfile.googleId },
    });

    let isNewUser = false;

    if (user) {
      if (user.status !== 'active') {
        throw new UnauthorizedException('Akun tidak aktif');
      }

      if (!user.foto_profil && googleProfile.fotoProfil) {
        user.foto_profil = googleProfile.fotoProfil;
        user = await this.usersRepository.save(user);
      }
    } else {
      // 2. Cari akun berdasarkan email yang cocok (case-insensitive)
      //    Hanya aman dilakukan karena email dari Google sudah terverifikasi (email_verified === true)
      const existingByEmail = await this.usersRepository
        .createQueryBuilder('user')
        .addSelect('user.password_hash')
        .where('LOWER(user.email) = LOWER(:email)', {
          email: googleProfile.email,
        })
        .getOne();

      if (existingByEmail) {
        if (
          existingByEmail.google_id &&
          existingByEmail.google_id !== googleProfile.googleId
        ) {
          throw new ConflictException(
            'Email ini sudah terhubung dengan akun Google lain',
          );
        }

        if (existingByEmail.status !== 'active') {
          throw new UnauthorizedException('Akun tidak aktif');
        }

        existingByEmail.google_id = googleProfile.googleId;
        if (!existingByEmail.foto_profil && googleProfile.fotoProfil) {
          existingByEmail.foto_profil = googleProfile.fotoProfil;
        }
        // Pertahankan role lama (mis. admin/super_admin/petani) dan tandai provider
        existingByEmail.provider = existingByEmail.password_hash
          ? 'both'
          : 'google';

        user = await this.usersRepository.save(existingByEmail);
      } else {
        // 3. Pengguna baru -> default role WAJIB 'guest' (tidak boleh dari client)
        const newUser = this.usersRepository.create({
          nama: googleProfile.nama,
          email: googleProfile.email,
          password_hash: null,
          no_hp: null,
          google_id: googleProfile.googleId,
          foto_profil: googleProfile.fotoProfil,
          provider: 'google',
          role: 'guest',
          status: 'active',
          status_verifikasi: 'belum_verifikasi',
        });

        try {
          user = await this.usersRepository.save(newUser);
          isNewUser = true;
        } catch (error) {
          const driverCode =
            error instanceof QueryFailedError
              ? (error.driverError as { code?: string } | undefined)?.code
              : undefined;

          if (driverCode === '23505') {
            throw new ConflictException(
              'Akun Google atau email ini sudah terdaftar. Silakan coba login kembali.',
            );
          }

          throw error;
        }
      }
    }

    const token = await this.signPanennaraToken(user);

    return {
      message: isNewUser
        ? 'Registrasi dengan Google berhasil'
        : 'Login dengan Google berhasil',
      is_new_user: isNewUser,
      access_token: token,
      user: {
        id: user.id,
        nama: user.nama,
        email: user.email,
        no_hp: user.no_hp,
        role: user.role,
        status: user.status,
        status_verifikasi: user.status_verifikasi,
        foto_profil: user.foto_profil,
        provider: user.provider,
        created_at: user.created_at,
      },
    };
  }

  private async verifyGoogleIdToken(
    idToken: string,
  ): Promise<VerifiedGoogleProfile> {
    const googleClientId = this.configService
      .get<string>('GOOGLE_CLIENT_ID')
      ?.trim();

    if (!googleClientId) {
      throw new ServiceUnavailableException(
        'Konfigurasi Google Login belum tersedia di server',
      );
    }

    let payload;
    try {
      const ticket = await this.googleClient.verifyIdToken({
        idToken,
        audience: googleClientId,
      });
      payload = ticket.getPayload();
    } catch {
      throw new UnauthorizedException(
        'Token Google tidak valid atau kedaluwarsa',
      );
    }

    if (!payload?.sub || !payload.email || payload.email_verified !== true) {
      throw new UnauthorizedException(
        'Email Google belum terverifikasi atau token tidak valid',
      );
    }

    const normalizedEmail = payload.email.trim().toLowerCase();
    const rawName = payload.name?.trim();
    const fallbackName = normalizedEmail.split('@')[0] || 'Pengguna Google';

    return {
      googleId: payload.sub,
      email: normalizedEmail,
      nama: (rawName || fallbackName).slice(0, 255),
      fotoProfil: payload.picture ?? null,
    };
  }

  private async signPanennaraToken(user: Pick<Users, 'id' | 'email' | 'role'>) {
    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role,
    };

    return this.jwtService.signAsync(payload);
  }
}
