import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { Repository } from 'typeorm';

vi.mock('../common/save-uploaded-image.js', () => ({
  saveUploadedImage: vi.fn(async () => 'uploads/lelang/mock-draft.jpg'),
}));

import { AgentService } from './agent.service.js';
import type { AiService, UploadedImageFile } from '../ai/ai.service.js';
import type { AgentLog } from '../database/entities/agent-log.entity.js';
import type { Lelang } from '../database/entities/lelang.entity.js';
import type { LotDraft } from '../database/entities/lot-draft.entity.js';
import type { Users } from '../database/entities/users.entity.js';
import type { InvestasiService } from '../investasi/investasi.service.js';

function createSampleFile(): UploadedImageFile {
  return {
    buffer: Buffer.from([0xff, 0xd8, 0xff]),
    mimetype: 'image/jpeg',
    originalname: 'mangga.jpg',
    size: 3,
  };
}

describe('AgentService', () => {
  let lotDraftRepo: {
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    find: ReturnType<typeof vi.fn>;
    findOne: ReturnType<typeof vi.fn>;
  };
  let lelangRepo: {
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
  };
  let agentLogRepo: {
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
  };
  let usersRepo: {
    findOne: ReturnType<typeof vi.fn>;
  };
  let aiService: {
    classifyFruit: ReturnType<typeof vi.fn>;
  };
  let investasiService: {
    create: ReturnType<typeof vi.fn>;
  };
  let configService: ConfigService;
  let service: AgentService;

  beforeEach(() => {
    lotDraftRepo = {
      create: vi.fn((d: unknown) => d),
      save: vi.fn(async (d: Record<string, unknown>) => ({ id: '12', ...d })),
      find: vi.fn(),
      findOne: vi.fn(),
    };
    lelangRepo = {
      create: vi.fn((d: unknown) => d),
      save: vi.fn(async (d: Record<string, unknown>) => ({ id: '77', ...d })),
    };
    agentLogRepo = {
      create: vi.fn((d: unknown) => d),
      save: vi.fn(async (d: Record<string, unknown>) => ({ id: '1', ...d })),
    };
    usersRepo = {
      findOne: vi.fn(),
    };
    aiService = {
      classifyFruit: vi.fn(),
    };
    investasiService = {
      create: vi.fn(async (_petaniId: string, d: Record<string, unknown>) => ({
        id: '88',
        status: 'DRAFT',
        ...d,
      })),
    };
    configService = {
      get: vi.fn(() => ''),
    } as unknown as ConfigService;

    service = new AgentService(
      lotDraftRepo as unknown as Repository<LotDraft>,
      lelangRepo as unknown as Repository<Lelang>,
      agentLogRepo as unknown as Repository<AgentLog>,
      usersRepo as unknown as Repository<Users>,
      aiService as unknown as AiService,
      investasiService as unknown as InvestasiService,
      configService,
    );
  });

  it('rejects non-petani user', async () => {
    usersRepo.findOne.mockResolvedValue({ id: '1', role: 'guest' });
    await expect(
      service.runLotAgent('1', { pesan: 'Bantu buat lelang' }, undefined),
    ).rejects.toThrow(ForbiddenException);
  });

  it('asks petani for missing fields after classifying image when data is incomplete', async () => {
    usersRepo.findOne.mockResolvedValue({ id: '1', role: 'petani' });
    aiService.classifyFruit.mockResolvedValue({
      success: true,
      fruit: 'apel',
      grade: 'good',
      confidence: 0.92,
      price_multiplier: 1,
      grade_note: 'Mutu baik',
    });

    const res = await service.runLotAgent('1', {}, createSampleFile());
    expect(res.status).toBe('NEEDS_INPUT');
    expect(res.klasifikasi?.grade).toBe('GOOD');
    expect(res.missing_fields).toContain('jumlah_kg (berat dalam kg)');
    expect(lotDraftRepo.save).not.toHaveBeenCalled();
  });

  it('creates lot_draft in DRAFT status when photo and all fields are provided', async () => {
    usersRepo.findOne.mockResolvedValue({ id: '1', role: 'petani' });
    aiService.classifyFruit.mockResolvedValue({
      success: true,
      fruit: 'jeruk',
      grade: 'bad',
      confidence: 0.85,
      price_multiplier: 1,
    });

    const res = await service.runLotAgent(
      '1',
      { komoditas: 'Jeruk', jumlah_kg: 50, harga_awal: 300000, durasi_jam: 24 },
      createSampleFile(),
    );

    expect(res.status).toBe('DRAFT_CREATED');
    expect(res.draft?.grade).toBe('BAD');
    expect(res.draft?.status).toBe('DRAFT');
    expect(res.draft?.foto_path).toBe('uploads/lelang/mock-draft.jpg');
  });

  it('copies foto_path when publishing lot_draft to lelang', async () => {
    lotDraftRepo.findOne.mockResolvedValue({
      id: '12',
      petani_id: '1',
      komoditas: 'Jeruk',
      jumlah_kg: 50,
      harga_awal: 300000,
      grade: 'BAD',
      confidence_score: 0.85,
      durasi_jam: 24,
      foto_path: 'uploads/lelang/mock-draft.jpg',
      status: 'DRAFT',
    });

    const res = await service.publishLotDraft('12', '1');
    expect(res.lelang.foto_path).toBe('uploads/lelang/mock-draft.jpg');
  });

  it('generates RAB items and saves DRAFT investasi for Buka Investasi page', async () => {
    usersRepo.findOne.mockResolvedValue({ id: '1', role: 'petani' });

    const res = await service.runRabAgent('1', {
      pesan: 'Saya mau buka investasi tanam mangga di lahan 2 hektar',
      luas_lahan_ha: 2,
      target_dana: 10000000,
    });

    expect(res.status).toBe('DRAFT_CREATED');
    expect(res.komoditas).toBe('Mangga');
    expect(res.rab_items.length).toBeGreaterThanOrEqual(5);
    expect(investasiService.create).toHaveBeenCalledTimes(1);
    expect(res.steps_used).toBeLessThanOrEqual(8);
  });

  it('asks petani for komoditas when pesan does not mention komoditas', async () => {
    usersRepo.findOne.mockResolvedValue({ id: '1', role: 'petani' });

    const res = await service.runRabAgent('1', {
      pesan: 'Tolong buatkan RAB untuk lahan saya',
    });

    expect(res.status).toBe('NEEDS_INPUT');
    expect(res.missing_fields).toContain('komoditas');
    expect(investasiService.create).not.toHaveBeenCalled();
  });

  it('handles outside-model fruit via deskripsi_kondisi as AGENT_RECOMMENDATION', async () => {
    usersRepo.findOne.mockResolvedValue({ id: '1', role: 'petani' });

    const res = await service.runLotAgent(
      '1',
      {
        komoditas: 'Durian',
        jumlah_kg: 20,
        harga_awal: 90000,
        durasi_jam: 12,
        deskripsi_kondisi: 'Buah segar, aroma kuat, kulit mulus',
      },
      undefined,
    );

    expect(aiService.classifyFruit).not.toHaveBeenCalled();
    expect(res.status).toBe('DRAFT_CREATED');
    expect(res.draft?.is_outside_model).toBe(true);
    expect(res.draft?.sumber_grade).toBe('AGENT_RECOMMENDATION');
    expect(res.draft?.confidence_score).toBeNull();
  });

  it('treats mangga as outside-model in runLotAgent', async () => {
    usersRepo.findOne.mockResolvedValue({ id: '1', role: 'petani' });

    const res = await service.runLotAgent(
      '1',
      {
        komoditas: 'Mangga',
        jumlah_kg: 20,
        harga_awal: 75000,
        durasi_jam: 12,
        grade: 'GOOD',
      },
      undefined,
    );

    expect(aiService.classifyFruit).not.toHaveBeenCalled();
    expect(res.status).toBe('DRAFT_CREATED');
    expect(res.draft?.is_outside_model).toBe(true);
    expect(res.draft?.sumber_grade).toBe('MANUAL_PETANI');
  });
});
