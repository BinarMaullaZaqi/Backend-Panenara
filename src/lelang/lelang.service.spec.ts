import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { Repository } from 'typeorm';

vi.mock('../common/save-uploaded-image.js', () => ({
  saveUploadedImage: vi.fn(async () => 'uploads/lelang/mock-foto.jpg'),
}));

import { LelangService, normalizeLelangGrade } from './lelang.service.js';
import type { Bid } from '../database/entities/bid.entity.js';
import type { Lelang } from '../database/entities/lelang.entity.js';
import type { Users } from '../database/entities/users.entity.js';
import type { AiService, UploadedImageFile } from '../ai/ai.service.js';

function createSampleFile(): UploadedImageFile {
  return {
    buffer: Buffer.from([0xff, 0xd8, 0xff]),
    mimetype: 'image/jpeg',
    originalname: 'mangga.jpg',
    size: 3,
  };
}

describe('LelangService', () => {
  let lelangRepo: {
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    find: ReturnType<typeof vi.fn>;
    findOne: ReturnType<typeof vi.fn>;
  };
  let usersRepo: {
    findOne: ReturnType<typeof vi.fn>;
  };
  let aiService: {
    classifyFruit: ReturnType<typeof vi.fn>;
  };
  let bidRepo: {
    count: ReturnType<typeof vi.fn>;
  };
  let service: LelangService;

  beforeEach(() => {
    lelangRepo = {
      create: vi.fn((data: Partial<Lelang>) => data),
      save: vi.fn(async (data: Partial<Lelang>) => ({
        id: '10',
        created_at: new Date('2027-01-01T00:00:00Z'),
        updated_at: new Date('2027-01-01T00:00:00Z'),
        ...data,
      })),
      find: vi.fn(),
      findOne: vi.fn(),
    };
    usersRepo = {
      findOne: vi.fn(),
    };
    aiService = {
      classifyFruit: vi.fn(),
    };
    bidRepo = {
      count: vi.fn(),
    };

    service = new LelangService(
      lelangRepo as unknown as Repository<Lelang>,
      usersRepo as unknown as Repository<Users>,
      aiService as unknown as AiService,
      bidRepo as unknown as Repository<Bid>,
    );
  });

  describe('normalizeLelangGrade', () => {
    it('normalizes good/bad case-insensitively', () => {
      expect(normalizeLelangGrade('good')).toBe('GOOD');
      expect(normalizeLelangGrade('BAD')).toBe('BAD');
      expect(normalizeLelangGrade(undefined, 'good')).toBe('GOOD');
      expect(normalizeLelangGrade('unknown', 'bad')).toBe('BAD');
    });

    it('rejects non-good/bad grades', () => {
      expect(() => normalizeLelangGrade('A')).toThrow(BadRequestException);
      expect(() => normalizeLelangGrade(undefined, undefined)).toThrow(
        BadRequestException,
      );
    });
  });

  describe('createLelang', () => {
    it('throws NotFoundException when petani does not exist', async () => {
      usersRepo.findOne.mockResolvedValue(null);
      await expect(
        service.createLelang(
          '1',
          { komoditas: 'Mangga', jumlah_kg: 10, harga_awal: 50000, durasi_jam: 24 },
          createSampleFile(),
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws ForbiddenException when user is not a petani', async () => {
      usersRepo.findOne.mockResolvedValue({ id: '1', role: 'guest' });
      await expect(
        service.createLelang(
          '1',
          { komoditas: 'Mangga', jumlah_kg: 10, harga_awal: 50000, durasi_jam: 24 },
          createSampleFile(),
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('creates lelang with normalized GOOD/BAD grade for supported fruit', async () => {
      usersRepo.findOne.mockResolvedValue({ id: '1', role: 'petani' });
      aiService.classifyFruit.mockResolvedValue({
        success: true,
        fruit: 'apel',
        grade: 'good',
        confidence: 0.91,
        price_multiplier: 1,
        predicted_price: 55000,
        grade_note: 'Mutu baik',
        needs_review: false,
      });

      const result = await service.createLelang(
        '1',
        { komoditas: ' Apel ', jumlah_kg: 10, harga_awal: 50000, durasi_jam: 24 },
        createSampleFile(),
      );

      expect(result.grade).toBe('GOOD');
      expect(result.komoditas).toBe('Apel');
      expect(result.status).toBe('ACTIVE');
      expect(result.predicted_price).toBe(55000);
      expect(result.foto_path).toBe('uploads/lelang/mock-foto.jpg');
      expect(result.is_outside_model).toBe(false);
      expect(result.sumber_grade).toBe('AI_MODEL');
      expect(lelangRepo.save).toHaveBeenCalledTimes(1);
    });

    it('treats mangga as outside-model fruit (requires manual grade)', async () => {
      usersRepo.findOne.mockResolvedValue({ id: '1', role: 'petani' });

      await expect(
        service.createLelang(
          '1',
          { komoditas: 'Mangga', jumlah_kg: 10, harga_awal: 50000, durasi_jam: 24 },
          createSampleFile(),
        ),
      ).rejects.toThrow(BadRequestException);

      const result = await service.createLelang(
        '1',
        {
          komoditas: 'Mangga Harum Manis',
          jumlah_kg: 10,
          harga_awal: 50000,
          durasi_jam: 24,
          grade: 'GOOD',
        },
        createSampleFile(),
      );

      expect(aiService.classifyFruit).not.toHaveBeenCalled();
      expect(result.is_outside_model).toBe(true);
      expect(result.sumber_grade).toBe('MANUAL_PETANI');
      expect(result.foto_path).toBe('uploads/lelang/mock-foto.jpg');
    });

    it('handles outside-model fruit with manual grade without calling AI classifier', async () => {
      usersRepo.findOne.mockResolvedValue({ id: '1', role: 'petani' });

      await expect(
        service.createLelang(
          '1',
          { komoditas: 'Durian', jumlah_kg: 15, harga_awal: 80000, durasi_jam: 24 },
          undefined,
        ),
      ).rejects.toThrow(BadRequestException);

      const result = await service.createLelang(
        '1',
        {
          komoditas: 'Durian Montong',
          jumlah_kg: 15,
          harga_awal: 80000,
          durasi_jam: 24,
          grade: 'GOOD',
        },
        undefined,
      );

      expect(aiService.classifyFruit).not.toHaveBeenCalled();
      expect(result.is_outside_model).toBe(true);
      expect(result.sumber_grade).toBe('MANUAL_PETANI');
      expect(result.confidence_score).toBeNull();
      expect(result.grade).toBe('GOOD');
    });
  });

  describe('getFotoFileInfo', () => {
    it('throws NotFoundException when lelang or foto_path is missing', async () => {
      lelangRepo.findOne.mockResolvedValue({ id: '10', foto_path: null });
      await expect(service.getFotoFileInfo('10')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('rejects path traversal in foto_path', async () => {
      lelangRepo.findOne.mockResolvedValue({
        id: '10',
        foto_path: '../../.env',
      });
      await expect(service.getFotoFileInfo('10')).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('closeLelang', () => {
    it('allows owner petani to close an active lelang', async () => {
      lelangRepo.findOne.mockResolvedValue({
        id: '10',
        status: 'ACTIVE',
        petani: { id: '1' },
      });

      const res = await service.closeLelang('10', '1', 'petani');
      expect(res.status).toBe('CLOSED');
    });

    it('rejects closing by another user who is not admin', async () => {
      lelangRepo.findOne.mockResolvedValue({
        id: '10',
        status: 'ACTIVE',
        petani: { id: '1' },
      });

      await expect(service.closeLelang('10', '2', 'petani')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('rejects closing an already closed lelang', async () => {
      lelangRepo.findOne.mockResolvedValue({
        id: '10',
        status: 'CLOSED',
        petani: { id: '1' },
      });

      await expect(service.closeLelang('10', '1', 'petani')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('closeExpiredLelangs', () => {
    it('closes expired lelangs as CLOSED when bids exist and TIDAK_LAKU when no bids exist', async () => {
      const expiredWithBid = {
        id: '1',
        status: 'ACTIVE',
        durasi_jam: 2,
        created_at: new Date(Date.now() - 3 * 3_600_000),
      };
      const expiredNoBid = {
        id: '2',
        status: 'ACTIVE',
        durasi_jam: 2,
        created_at: new Date(Date.now() - 3 * 3_600_000),
      };
      const stillActive = {
        id: '3',
        status: 'ACTIVE',
        durasi_jam: 24,
        created_at: new Date(),
      };

      lelangRepo.find.mockResolvedValue([
        expiredWithBid,
        expiredNoBid,
        stillActive,
      ]);
      bidRepo.count
        .mockResolvedValueOnce(2)
        .mockResolvedValueOnce(0);

      const summary = await service.closeExpiredLelangs();
      expect(summary).toEqual({ closed: 1, tidak_laku: 1 });
      expect(expiredWithBid.status).toBe('CLOSED');
      expect(expiredNoBid.status).toBe('TIDAK_LAKU');
      expect(stillActive.status).toBe('ACTIVE');
      expect(lelangRepo.save).toHaveBeenCalledTimes(2);
    });
  });
});
