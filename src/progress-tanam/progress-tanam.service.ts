import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import type { UploadedImageFile } from '../ai/ai.service.js';
import { Investasi } from '../database/entities/investasi.entity.js';
import { ProgressTanam } from '../database/entities/progress-tanam.entity.js';
import { CreateProgressTanamDto } from './dto/create-progress-tanam.dto.js';

@Injectable()
export class ProgressTanamService {
  constructor(
    @InjectRepository(ProgressTanam)
    private readonly progressRepo: Repository<ProgressTanam>,
    @InjectRepository(Investasi)
    private readonly investasiRepo: Repository<Investasi>,
  ) {}

  async create(
    petaniId: string,
    dto: CreateProgressTanamDto,
    file?: UploadedImageFile,
  ) {
    const investasi = await this.investasiRepo.findOne({
      where: { id: dto.investasi_id },
    });
    if (!investasi) {
      throw new NotFoundException('Data investasi tidak ditemukan.');
    }
    if (investasi.petani_id !== petaniId) {
      throw new ForbiddenException(
        'Hanya petani pemilik investasi yang dapat mencatat progress tanam.',
      );
    }
    if (investasi.status === 'DRAFT') {
      throw new BadRequestException(
        'Progress tanam hanya dapat dicatat setelah investasi dipublikasikan.',
      );
    }

    let fotoPath: string | null = null;
    if (file && file.buffer?.length) {
      const ext = extname(file.originalname || '').toLowerCase() || '.jpg';
      const filename = `${randomUUID()}${ext}`;
      const targetDir = join(process.cwd(), 'uploads', 'progress-tanam');
      await mkdir(targetDir, { recursive: true });
      await writeFile(join(targetDir, filename), file.buffer);
      fotoPath = `uploads/progress-tanam/${filename}`;
    }

    const row = this.progressRepo.create({
      investasi_id: dto.investasi_id,
      petani_id: petaniId,
      fase: dto.fase.trim(),
      persentase: Number(dto.persentase),
      catatan: dto.catatan.trim(),
      foto_path: fotoPath,
    });

    return this.progressRepo.save(row);
  }

  async findByInvestasi(investasiId: string) {
    return this.progressRepo.find({
      where: { investasi_id: investasiId },
      order: { created_at: 'DESC' },
    });
  }
}
