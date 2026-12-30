import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { BadRequestException, Logger, ServiceUnavailableException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';

import { AiService } from './ai.service.js';

function createConfig(overrides: Record<string, string> = {}): ConfigService {
  const values: Record<string, string> = {
    AI_SERVICE_URL: 'http://127.0.0.1:8001',
    AI_INTERNAL_API_KEY: 'secret-test-key',
    ...overrides,
  };
  return {
    get: (key: string) => values[key],
  } as unknown as ConfigService;
}

describe('AiService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('normalizes unknown roles to guest', () => {
    const service = new AiService(createConfig());
    expect(service.normalizeRole('petani')).toBe('petani');
    expect(service.normalizeRole('PEMBELI_INVESTOR')).toBe('pembeli_investor');
    expect(service.normalizeRole('admin')).toBe('admin');
    expect(service.normalizeRole('super_admin')).toBe('super_admin');
    expect(service.normalizeRole('hacker')).toBe('guest');
    expect(service.normalizeRole(undefined)).toBe('guest');
  });

  it('rejects missing or invalid image uploads before calling Python service', async () => {
    const service = new AiService(createConfig());
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    await expect(service.classifyFruit(undefined)).rejects.toThrow(BadRequestException);

    await expect(
      service.classifyFruit({
        buffer: Buffer.from('not-an-image'),
        mimetype: 'application/pdf',
        originalname: 'doc.pdf',
        size: 12,
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.classifyFruit({
        buffer: Buffer.from('not-a-real-jpeg'),
        mimetype: 'image/jpeg',
        originalname: 'fake.jpg',
        size: 15,
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.classifyFruit({
        buffer: Buffer.alloc(6 * 1024 * 1024),
        mimetype: 'image/jpeg',
        originalname: 'big.jpg',
        size: 6 * 1024 * 1024,
      }),
    ).rejects.toThrow(BadRequestException);

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('accepts application/octet-stream when magic bytes are valid JPEG', async () => {
    const service = new AiService(createConfig());
    const mockPayload = {
      success: true,
      fruit: 'jeruk',
      grade: 'B',
      confidence: 0.78,
      price_multiplier: 1.15,
    };

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => mockPayload,
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await service.classifyFruit({
      buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
      mimetype: 'application/octet-stream',
      originalname: 'orange.jpg',
      size: 4,
    });

    expect(result).toEqual(mockPayload);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('forwards verified image upload with internal API key and returns classification', async () => {
    const service = new AiService(createConfig());
    const mockPayload = {
      success: true,
      fruit: 'apel',
      grade: 'A',
      confidence: 0.94,
      price_multiplier: 1.3,
    };

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => mockPayload,
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await service.classifyFruit({
      buffer: Buffer.from([0xff, 0xd8, 0xff]),
      mimetype: 'image/jpeg',
      originalname: 'apple.jpg',
      size: 3,
    });

    expect(result).toEqual(mockPayload);
    expect(fetchMock).toHaveBeenCalledWith(
      'http://127.0.0.1:8001/internal/classify-fruit',
      expect.objectContaining({
        method: 'POST',
        headers: { 'X-Internal-Api-Key': 'secret-test-key' },
      }),
    );
  });

  it('sends verified JWT role (or guest) to /internal/chat', async () => {
    const service = new AiService(createConfig());
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        answer: 'Syarat verifikasi petani: KTP, Selfie, Foto lahan.',
        sources: [],
        role: 'petani',
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const res = await service.chat('Apa syarat verifikasi petani?', 'petani');
    expect(res.role).toBe('petani');

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({
      question: 'Apa syarat verifikasi petani?',
      role: 'petani',
      top_k: 3,
    });
  });

  it('throws ServiceUnavailableException when Python AI service is unreachable', async () => {
    const service = new AiService(createConfig());
    const errorSpy = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('ECONNREFUSED')));

    await expect(service.chat('Halo panenara', 'guest')).rejects.toThrow(
      ServiceUnavailableException,
    );
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });
});
