import { Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { Users } from '../database/entities/users.entity.js';

const USER_SAFE_SELECT = {
  id: true,
  nama: true,
  email: true,
  no_hp: true,
  role: true,
  status: true,
  status_verifikasi: true,
  foto_profil: true,
  provider: true,
  credit_score: true,
  rating_avg: true,
  rating_count: true,
  created_at: true,
  updated_at: true,
} as const;

const CACHE_TTL_MS = 60_000;
const USERS_ALL_CACHE_KEY = 'users:all';

function userProfileCacheKey(userId: string): string {
  return `users:profile:${userId}`;
}

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(Users)
    private readonly usersRepository: Repository<Users>,
    @Optional()
    @Inject(CACHE_MANAGER)
    private readonly cacheManager?: Cache,
  ) {}

  async findAll() {
    if (this.cacheManager) {
      const cached =
        await this.cacheManager.get<Users[]>(USERS_ALL_CACHE_KEY);
      if (cached) {
        return cached;
      }
    }

    const users = await this.usersRepository.find({
      select: USER_SAFE_SELECT,
      order: { id: 'ASC' },
    });

    if (this.cacheManager) {
      await this.cacheManager.set(USERS_ALL_CACHE_KEY, users, CACHE_TTL_MS);
    }

    return users;
  }

  async findByIdCached(userId: string) {
    const key = userProfileCacheKey(userId);
    if (this.cacheManager) {
      const cached = await this.cacheManager.get<Users>(key);
      if (cached) {
        return cached;
      }
    }

    const user = await this.usersRepository.findOne({
      where: { id: userId },
      select: USER_SAFE_SELECT,
    });
    if (!user) {
      throw new NotFoundException('Pengguna tidak ditemukan.');
    }

    if (this.cacheManager) {
      await this.cacheManager.set(key, user, CACHE_TTL_MS);
    }

    return user;
  }

  async invalidateUserCache(userId?: string): Promise<void> {
    if (!this.cacheManager) return;
    await this.cacheManager.del(USERS_ALL_CACHE_KEY);
    if (userId) {
      await this.cacheManager.del(userProfileCacheKey(userId));
    }
  }
}
