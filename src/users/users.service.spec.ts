import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NotFoundException } from '@nestjs/common';
import type { Cache } from 'cache-manager';
import type { Repository } from 'typeorm';

import { UsersService } from './users.service.js';
import type { Users } from '../database/entities/users.entity.js';

describe('UsersService (with Cache)', () => {
  let usersRepo: {
    find: ReturnType<typeof vi.fn>;
    findOne: ReturnType<typeof vi.fn>;
  };
  let cacheManager: {
    get: ReturnType<typeof vi.fn>;
    set: ReturnType<typeof vi.fn>;
    del: ReturnType<typeof vi.fn>;
  };
  let service: UsersService;

  beforeEach(() => {
    usersRepo = {
      find: vi.fn(),
      findOne: vi.fn(),
    };
    cacheManager = {
      get: vi.fn(),
      set: vi.fn(),
      del: vi.fn(),
    };

    service = new UsersService(
      usersRepo as unknown as Repository<Users>,
      cacheManager as unknown as Cache,
    );
  });

  it('returns cached users list on cache hit without querying DB', async () => {
    const cachedUsers = [{ id: '1', nama: 'Budi' }];
    cacheManager.get.mockResolvedValue(cachedUsers);

    const res = await service.findAll();
    expect(res).toEqual(cachedUsers);
    expect(usersRepo.find).not.toHaveBeenCalled();
  });

  it('queries DB and caches users list on cache miss', async () => {
    const dbUsers = [{ id: '1', nama: 'Budi' }];
    cacheManager.get.mockResolvedValue(undefined);
    usersRepo.find.mockResolvedValue(dbUsers);

    const res = await service.findAll();
    expect(res).toEqual(dbUsers);
    expect(usersRepo.find).toHaveBeenCalledTimes(1);
    expect(cacheManager.set).toHaveBeenCalledWith('users:all', dbUsers, 60000);
  });

  it('caches individual user profile and throws NotFoundException if missing', async () => {
    cacheManager.get.mockResolvedValue(undefined);
    usersRepo.findOne.mockResolvedValue(null);

    await expect(service.findByIdCached('99')).rejects.toThrow(
      NotFoundException,
    );

    const user = { id: '5', nama: 'Siti' };
    usersRepo.findOne.mockResolvedValue(user);
    const res = await service.findByIdCached('5');
    expect(res).toEqual(user);
    expect(cacheManager.set).toHaveBeenCalledWith('users:profile:5', user, 60000);
  });

  it('invalidates both list cache and specific user profile cache', async () => {
    await service.invalidateUserCache('5');
    expect(cacheManager.del).toHaveBeenCalledWith('users:all');
    expect(cacheManager.del).toHaveBeenCalledWith('users:profile:5');
  });
});
