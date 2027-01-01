import type { Cache } from 'cache-manager';

export const USER_CACHE_TTL_MS = 60_000;
export const USERS_ALL_CACHE_KEY = 'users:all';

export function userProfileCacheKey(userId: string): string {
  return `users:profile:${userId}`;
}

export async function invalidateUserCache(
  cacheManager: Cache | undefined,
  userId?: string,
): Promise<void> {
  if (!cacheManager) return;
  await cacheManager.del(USERS_ALL_CACHE_KEY);
  if (userId) {
    await cacheManager.del(userProfileCacheKey(userId));
  }
}
