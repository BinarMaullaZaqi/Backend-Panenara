import { existsSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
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
import { isFruitSupportedByModel } from '../common/supported-fruits.js';
import { CreateLelangDto } from './dto/create-lelang.dto.js';

export type LelangGrade = 'GOOD' | 'BAD';
export type SumberGrade = 'AI_MODEL' | 'AGENT_RECOMMENDATION' | 'MANUAL_PETANI';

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

    const komoditas = dto.komoditas.trim();
    const isOutsideModel = !isFruitSupportedByModel(komoditas);
    const hargaFinal = dto.harga_final ?? dto.harga_awal;

    let grade: LelangGrade;
    let confidenceScore: number | null = null;
    let predictedPrice: number | null = null;
    let sumberGrade: SumberGrade = 'AI_MODEL';
    let gradeNote: string | undefined;
    let needsReview: boolean | undefined;

    if (isOutsideModel) {
      if (!dto.grade) {
        throw new BadRequestException(
          'Komoditas di luar 6 buah model AI. Mohon pilih grade (GOOD/BAD) sebagai penilaian sendiri.',
        );
      }
      grade = normalizeLelangGrade(dto.grade);
      sumberGrade = 'MANUAL_PETANI';
      gradeNote = 'Penilaian sendiri oleh petani (komoditas di luar 6 buah model AI).';
    } else {
      const ai = await this.aiService.classifyFruit(file);
      grade = normalizeLelangGrade(ai.grade, ai.quality);
      confidenceScore = ai.confidence ?? 0;
      predictedPrice = ai.predicted_price ?? null;
      gradeNote = ai.grade_note;
      needsReview = ai.needs_review;

      if (ai.needs_review && dto.grade) {
        grade = normalizeLelangGrade(dto.grade);
        sumberGrade = 'MANUAL_PETANI';
      }
    }

    const fotoPath = file ? await saveUploadedImage(file, 'lelang') : null;

    const row = this.lelangRepo.create({
      petani: { id: petaniId } as Users,
      komoditas,
      jumlah_kg: Number(dto.jumlah_kg),
      harga_awal: Number(hargaFinal),
      grade,
      confidence_score: confidenceScore,
      predicted_price: predictedPrice,
      durasi_jam: Number(dto.durasi_jam),
      status: 'ACTIVE',
      foto_path: fotoPath,
      is_outside_model: isOutsideModel,
      sumber_grade: sumberGrade,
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
      is_outside_model: saved.is_outside_model,
      sumber_grade: saved.sumber_grade,
      grade_label:
        sumberGrade === 'MANUAL_PETANI'
          ? 'Penilaian sendiri petani (bukan hasil AI)'
          : 'Penilaian model AI',
      price_recommendation_note:
        predictedPrice === null
          ? 'Perkiraan tanpa data pasar AI. Petani menentukan harga awal.'
          : 'Berdasarkan prediksi harga model dan keputusan petani.',
      ai_recommendation: isOutsideModel
        ? null
        : {
            grade,
            confidence: confidenceScore,
            predicted_price: predictedPrice,
            grade_note: gradeNote,
            needs_review: needsReview,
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

  async getFotoFileInfo(
    id: string,
  ): Promise<{ absolutePath: string; contentType: string }> {
    const lelang = await this.lelangRepo.findOne({ where: { id } });
    if (!lelang || !lelang.foto_path) {
      throw new NotFoundException('Foto lelang tidak ditemukan.');
    }

    const uploadsRoot = resolve(process.cwd(), 'uploads', 'lelang');
    const absolutePath = resolve(process.cwd(), lelang.foto_path);
    if (!absolutePath.startsWith(`${uploadsRoot}${sep}`)) {
      throw new ForbiddenException('Akses path foto tidak diizinkan.');
    }
    if (!existsSync(absolutePath)) {
      throw new NotFoundException('Berkas foto lelang tidak ditemukan.');
    }

    const ext = extname(absolutePath).toLowerCase();
    const mimeMap: Record<string, string> = {
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.webp': 'image/webp',
    };
    return {
      absolutePath,
      contentType: mimeMap[ext] ?? 'application/octet-stream',
    };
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
