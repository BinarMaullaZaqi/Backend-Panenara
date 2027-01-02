import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { Bid } from '../database/entities/bid.entity.js';
import { Lelang } from '../database/entities/lelang.entity.js';
import { Users } from '../database/entities/users.entity.js';
import { AiService, type UploadedImageFile } from '../ai/ai.service.js';
import { saveUploadedImage } from '../common/save-uploaded-image.js';
import { CreateLelangDto } from './dto/create-lelang.dto.js';

export type LelangGrade = 'GOOD' | 'BAD';

const PUBLIC_USER_SELECT = {
  id: true,
  nama: true,
  foto_profil: true,
  rating_avg: true,
  rating_count: true,
  credit_score: true,
} as const;

export function normalizeLelangGrade(
  rawGrade?: string,
  rawQuality?: string,
): LelangGrade {
  const candidates = [rawGrade, rawQuality];
  for (const candidate of candidates) {
    if (typeof candidate !== 'string') continue;
    const upper = candidate.trim().toUpperCase();
    if (upper === 'GOOD' || upper === 'BAD') {
      return upper;
    }
  }
  throw new BadRequestException(
    'Hasil klasifikasi AI harus menghasilkan grade GOOD atau BAD.',
  );
}

const AUTO_CLOSE_INTERVAL_MS = 60_000;

@Injectable()
export class LelangService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LelangService.name);
  private autoCloseTimer?: ReturnType<typeof setInterval>;

  constructor(
    @InjectRepository(Lelang)
    private readonly lelangRepo: Repository<Lelang>,
    @InjectRepository(Users)
    private readonly usersRepo: Repository<Users>,
    private readonly aiService: AiService,
    @InjectRepository(Bid)
    private readonly bidRepo?: Repository<Bid>,
  ) {}

  onModuleInit(): void {
    if (process.env.VITEST || process.env.NODE_ENV === 'test') {
      return;
    }
    this.autoCloseTimer = setInterval(() => {
      void this.closeExpiredLelangs().catch((err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        this.logger.warn(`Gagal menutup lelang kedaluwarsa: ${message}`);
      });
    }, AUTO_CLOSE_INTERVAL_MS);
    this.autoCloseTimer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.autoCloseTimer) {
      clearInterval(this.autoCloseTimer);
      this.autoCloseTimer = undefined;
    }
  }

  async closeExpiredLelangs(): Promise<{ closed: number; tidak_laku: number }> {
    const activeLelangs = await this.lelangRepo.find({
      where: { status: 'ACTIVE' },
    });

    const now = Date.now();
    let closed = 0;
    let tidakLaku = 0;

    for (const lelang of activeLelangs) {
      const expiresAt =
        lelang.created_at.getTime() + lelang.durasi_jam * 3_600_000;
      if (now < expiresAt) {
        continue;
      }

      const bidCount = this.bidRepo
        ? await this.bidRepo.count({ where: { lelang: { id: lelang.id } } })
        : 0;

      if (bidCount > 0) {
        lelang.status = 'CLOSED';
        closed += 1;
      } else {
        lelang.status = 'TIDAK_LAKU';
        tidakLaku += 1;
      }
      await this.lelangRepo.save(lelang);
    }

    return { closed, tidak_laku: tidakLaku };
  }

  async createLelang(
    petaniId: string,
    dto: CreateLelangDto,
    file: UploadedImageFile | undefined,
  ) {
    const petani = await this.usersRepo.findOne({ where: { id: petaniId } });
    if (!petani) {
      throw new NotFoundException('Petani tidak ditemukan.');
    }
    if (petani.role !== 'petani') {
      throw new ForbiddenException('Hanya petani yang dapat membuat lelang.');
    }

    const ai = await this.aiService.classifyFruit(file);
    const grade = normalizeLelangGrade(ai.grade, ai.quality);
    const hargaFinal = dto.harga_final ?? dto.harga_awal;
    const predictedPrice = ai.predicted_price ?? null;
    const fotoPath = file ? await saveUploadedImage(file, 'lelang') : null;

    const row = this.lelangRepo.create({
      petani: { id: petaniId } as Users,
      komoditas: dto.komoditas.trim(),
      jumlah_kg: Number(dto.jumlah_kg),
      harga_awal: Number(hargaFinal),
      grade,
      confidence_score: ai.confidence ?? 0,
      predicted_price: predictedPrice,
      durasi_jam: Number(dto.durasi_jam),
      status: 'ACTIVE',
      foto_path: fotoPath,
    });

    const saved = await this.lelangRepo.save(row);
    return {
      id: saved.id,
      petani_id: petaniId,
      komoditas: saved.komoditas,
      jumlah_kg: saved.jumlah_kg,
      harga_awal: saved.harga_awal,
      grade: saved.grade,
      confidence_score: saved.confidence_score,
      predicted_price: saved.predicted_price,
      durasi_jam: saved.durasi_jam,
      status: saved.status,
      foto_path: saved.foto_path,
      ai_recommendation: {
        grade,
        confidence: ai.confidence,
        predicted_price: predictedPrice,
        grade_note: ai.grade_note,
        needs_review: ai.needs_review,
      },
      created_at: saved.created_at,
    };
  }

  async findAll(status?: string) {
    const normalizedStatus = status?.trim().toUpperCase();
    return this.lelangRepo.find({
      where: normalizedStatus ? { status: normalizedStatus } : undefined,
      relations: { petani: true },
      select: {
        petani: PUBLIC_USER_SELECT,
      },
      order: { created_at: 'DESC' },
    });
  }

  async findOne(id: string) {
    const lelang = await this.lelangRepo.findOne({
      where: { id },
      relations: { petani: true },
      select: {
        petani: PUBLIC_USER_SELECT,
      },
    });
    if (!lelang) {
      throw new NotFoundException('Lelang tidak ditemukan.');
    }
    return lelang;
  }

  async findByPetani(petaniId: string) {
    return this.lelangRepo.find({
      where: { petani: { id: petaniId } },
      order: { created_at: 'DESC' },
    });
  }

  async closeLelang(
    id: string,
    requesterId: string,
    requesterRole?: string,
  ) {
    const lelang = await this.lelangRepo.findOne({
      where: { id },
      relations: { petani: true },
    });
    if (!lelang) {
      throw new NotFoundException('Lelang tidak ditemukan.');
    }

    const isAdmin =
      requesterRole === 'admin' || requesterRole === 'super_admin';
    if (!isAdmin && lelang.petani?.id !== requesterId) {
      throw new ForbiddenException(
        'Anda tidak memiliki izin untuk menutup lelang ini.',
      );
    }

    if (lelang.status === 'CLOSED' || lelang.status === 'TIDAK_LAKU') {
      throw new BadRequestException('Lelang sudah ditutup.');
    }

    lelang.status = 'CLOSED';
    const saved = await this.lelangRepo.save(lelang);
    return {
      id: saved.id,
      status: saved.status,
      updated_at: saved.updated_at,
    };
  }
}
