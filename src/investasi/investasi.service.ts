import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';

import type { UploadedImageFile } from '../ai/ai.service.js';
import { Investasi } from '../database/entities/investasi.entity.js';
import { InvestasiPendanaan } from '../database/entities/investasi-pendanaan.entity.js';
import { RabItem } from '../database/entities/rab-item.entity.js';
import { Users } from '../database/entities/users.entity.js';
import { CreateInvestasiDto, type RabItemDto } from './dto/create-investasi.dto.js';
import { DanaiInvestasiDto } from './dto/danai-investasi.dto.js';
import { SettleInvestasiDto } from './dto/settle-investasi.dto.js';
import { UpdateInvestasiDto } from './dto/update-investasi.dto.js';
import { VerifikasiPendanaanDto } from './dto/verifikasi-pendanaan.dto.js';

const PUBLIC_PETANI_SELECT = {
  id: true,
  nama: true,
  foto_profil: true,
  rating_avg: true,
  rating_count: true,
  credit_score: true,
} as const;

function detectTransferProofExtension(buffer: Buffer): string | null {
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return '.jpg';
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return '.png';
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return '.webp';
  }
  if (
    buffer.length >= 5 &&
    buffer.subarray(0, 5).toString('ascii') === '%PDF-'
  ) {
    return '.pdf';
  }
  return null;
}

function computeRabItems(
  items: RabItemDto[] | undefined,
): { rows: Array<Partial<RabItem>>; totalRab: number } {
  if (!items || items.length === 0) {
    return { rows: [], totalRab: 0 };
  }
  let totalRab = 0;
  const rows = items.map((item) => {
    const jumlah = Number(item.jumlah);
    const hargaSatuan = Number(item.harga_satuan);
    const subtotal = Math.round(jumlah * hargaSatuan * 100) / 100;
    totalRab += subtotal;
    return {
      kategori: item.kategori,
      nama_item: item.nama_item.trim(),
      jumlah,
      satuan: item.satuan.trim(),
      harga_satuan: hargaSatuan,
      subtotal,
      catatan: item.catatan?.trim() ?? null,
    };
  });
  return { rows, totalRab: Math.round(totalRab * 100) / 100 };
}

@Injectable()
export class InvestasiService {
  constructor(
    @InjectRepository(Investasi)
    private readonly investasiRepo: Repository<Investasi>,
    @InjectRepository(Users)
    private readonly usersRepo: Repository<Users>,
    private readonly dataSource: DataSource,
    @InjectRepository(InvestasiPendanaan)
    private readonly pendanaanRepo?: Repository<InvestasiPendanaan>,
  ) {}

  async create(petaniId: string, dto: CreateInvestasiDto) {
    const petani = await this.usersRepo.findOne({ where: { id: petaniId } });
    if (!petani) {
      throw new NotFoundException('Petani tidak ditemukan.');
    }
    if (petani.role !== 'petani') {
      throw new ForbiddenException(
        'Hanya petani yang dapat membuka pengajuan investasi.',
      );
    }

    const { rows, totalRab } = computeRabItems(dto.rab_items);

    return this.dataSource.transaction(async (manager) => {
      const investasi = manager.create(Investasi, {
        petani_id: petaniId,
        judul: dto.judul.trim(),
        komoditas: dto.komoditas.trim(),
        luas_lahan_ha: dto.luas_lahan_ha ?? null,
        deskripsi: dto.deskripsi?.trim() ?? null,
        total_rab: totalRab,
        dana_terkumpul: 0,
        estimasi_panen_hari: dto.estimasi_panen_hari ?? 90,
        bagi_hasil_persen: dto.bagi_hasil_persen ?? null,
        status: 'DRAFT',
      });

      const savedInvestasi = await manager.save(Investasi, investasi);

      let savedItems: RabItem[] = [];
      if (rows.length > 0) {
        const itemEntities = rows.map((row) =>
          manager.create(RabItem, {
            ...row,
            investasi_id: savedInvestasi.id,
          }),
        );
        savedItems = await manager.save(RabItem, itemEntities);
      }

      savedInvestasi.rab_items = savedItems;
      return savedInvestasi;
    });
  }

  async findAll(status?: string) {
    const normalizedStatus = status?.trim().toUpperCase() || 'OPEN';
    if (normalizedStatus === 'DRAFT') {
      throw new ForbiddenException(
        'Draf investasi tidak dapat diakses melalui daftar publik.',
      );
    }
    return this.investasiRepo.find({
      where: { status: normalizedStatus },
      relations: { petani: true, rab_items: true },
      select: { petani: PUBLIC_PETANI_SELECT },
      order: { created_at: 'DESC' },
    });
  }

  async findMine(petaniId: string) {
    return this.investasiRepo.find({
      where: { petani_id: petaniId },
      relations: { rab_items: true },
      order: { created_at: 'DESC' },
    });
  }

  async findOne(id: string, requesterId?: string) {
    const investasi = await this.investasiRepo.findOne({
      where: { id },
      relations: { petani: true, rab_items: true },
      select: { petani: PUBLIC_PETANI_SELECT },
    });
    if (!investasi) {
      throw new NotFoundException('Data investasi tidak ditemukan.');
    }
    if (investasi.status === 'DRAFT' && investasi.petani_id !== requesterId) {
      throw new ForbiddenException(
        'Draf investasi hanya dapat diakses oleh petani pemiliknya.',
      );
    }
    return investasi;
  }

  async updateDraft(id: string, petaniId: string, dto: UpdateInvestasiDto) {
    return this.dataSource.transaction(async (manager) => {
      const investasi = await manager.findOne(Investasi, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!investasi) {
        throw new NotFoundException('Data investasi tidak ditemukan.');
      }
      if (investasi.petani_id !== petaniId) {
        throw new ForbiddenException(
          'Anda tidak memiliki izin mengubah investasi ini.',
        );
      }
      if (investasi.status !== 'DRAFT') {
        throw new BadRequestException(
          'Hanya investasi berstatus DRAFT yang dapat diubah.',
        );
      }

      if (dto.judul !== undefined) investasi.judul = dto.judul.trim();
      if (dto.komoditas !== undefined)
        investasi.komoditas = dto.komoditas.trim();
      if (dto.luas_lahan_ha !== undefined)
        investasi.luas_lahan_ha = dto.luas_lahan_ha;
      if (dto.deskripsi !== undefined)
        investasi.deskripsi = dto.deskripsi.trim();
      if (dto.estimasi_panen_hari !== undefined)
        investasi.estimasi_panen_hari = dto.estimasi_panen_hari;
      if (dto.bagi_hasil_persen !== undefined)
        investasi.bagi_hasil_persen = dto.bagi_hasil_persen;

      let savedItems: RabItem[] | undefined;
      if (dto.rab_items !== undefined) {
        await manager.delete(RabItem, { investasi_id: investasi.id });
        const { rows, totalRab } = computeRabItems(dto.rab_items);
        investasi.total_rab = totalRab;
        if (rows.length > 0) {
          const itemEntities = rows.map((row) =>
            manager.create(RabItem, {
              ...row,
              investasi_id: investasi.id,
            }),
          );
          savedItems = await manager.save(RabItem, itemEntities);
        } else {
          savedItems = [];
        }
      }

      const saved = await manager.save(Investasi, investasi);
      const rabItems =
        savedItems ??
        (await manager.find(RabItem, { where: { investasi_id: investasi.id } }));

      saved.rab_items = rabItems;
      return saved;
    });
  }

  async publish(id: string, petaniId: string) {
    const investasi = await this.investasiRepo.findOne({
      where: { id },
      relations: { rab_items: true },
    });
    if (!investasi) {
      throw new NotFoundException('Data investasi tidak ditemukan.');
    }
    if (investasi.petani_id !== petaniId) {
      throw new ForbiddenException(
        'Anda tidak memiliki izin mempublikasikan investasi ini.',
      );
    }
    if (investasi.status !== 'DRAFT') {
      throw new BadRequestException('Investasi sudah dipublikasikan.');
    }
    if (!investasi.rab_items?.length || Number(investasi.total_rab) <= 0) {
      throw new BadRequestException(
        'Investasi harus memiliki minimal 1 item RAB dengan total lebih dari 0 sebelum dipublikasikan.',
      );
    }
    if (
      investasi.bagi_hasil_persen === null ||
      investasi.bagi_hasil_persen === undefined ||
      Number(investasi.bagi_hasil_persen) <= 0 ||
      Number(investasi.bagi_hasil_persen) > 100
    ) {
      throw new BadRequestException(
        'Persentase bagi hasil (bagi_hasil_persen) wajib diisi antara 1 hingga 100 sebelum dipublikasikan.',
      );
    }

    investasi.status = 'OPEN';
    const saved = await this.investasiRepo.save(investasi);
    return {
      id: saved.id,
      status: saved.status,
      total_rab: saved.total_rab,
      updated_at: saved.updated_at,
    };
  }

  async danai(investasiId: string, investorId: string, dto: DanaiInvestasiDto) {
    const investor = await this.usersRepo.findOne({ where: { id: investorId } });
    if (!investor) {
      throw new NotFoundException('Investor tidak ditemukan.');
    }
    if (investor.role !== 'pembeli_investor') {
      throw new ForbiddenException(
        'Hanya pembeli/investor terverifikasi yang dapat mendanai investasi.',
      );
    }

    const investasi = await this.investasiRepo.findOne({
      where: { id: investasiId },
    });
    if (!investasi) {
      throw new NotFoundException('Data investasi tidak ditemukan.');
    }
    if (investasi.status !== 'OPEN') {
      throw new BadRequestException(
        'Investasi hanya dapat didanai saat berstatus OPEN.',
      );
    }

    const nominal = Number(dto.nominal);
    const totalRab = Number(investasi.total_rab);
    const danaTerkumpul = Number(investasi.dana_terkumpul);
    const sisaTarget = Math.max(0, Math.round((totalRab - danaTerkumpul) * 100) / 100);
    if (nominal <= 0 || nominal > sisaTarget) {
      throw new BadRequestException(
        `Nominal pendanaan harus antara 1 dan sisa target (${sisaTarget}).`,
      );
    }

    const porsiPersen =
      totalRab > 0 ? Math.round((nominal / totalRab) * 10000) / 100 : 0;

    const repo = this.pendanaanRepo;
    if (!repo) {
      throw new BadRequestException('Repository pendanaan tidak tersedia.');
    }

    const pendanaan = repo.create({
      investasi_id: investasiId,
      investor_id: investorId,
      nominal,
      porsi_persen: porsiPersen,
      status: 'MENUNGGU_PEMBAYARAN',
    });

    return repo.save(pendanaan);
  }

  async findMyPendanaan(investorId: string) {
    if (!this.pendanaanRepo) return [];
    return this.pendanaanRepo.find({
      where: { investor_id: investorId },
      relations: { investasi: true },
      order: { created_at: 'DESC' },
    });
  }

  async findPendanaanByInvestasi(
    investasiId: string,
    requesterId: string,
    requesterRole?: string,
  ) {
    const investasi = await this.investasiRepo.findOne({
      where: { id: investasiId },
    });
    if (!investasi) {
      throw new NotFoundException('Data investasi tidak ditemukan.');
    }
    const isAdmin =
      requesterRole === 'admin' || requesterRole === 'super_admin';
    if (!isAdmin && investasi.petani_id !== requesterId) {
      throw new ForbiddenException(
        'Anda tidak memiliki izin melihat daftar pendanaan investasi ini.',
      );
    }
    if (!this.pendanaanRepo) return [];
    return this.pendanaanRepo.find({
      where: { investasi_id: investasiId },
      relations: { investor: true },
      select: { investor: PUBLIC_PETANI_SELECT },
      order: { created_at: 'DESC' },
    });
  }

  async uploadBuktiTransferPendanaan(
    pendanaanId: string,
    investorId: string,
    file: UploadedImageFile | undefined,
  ) {
    if (!file || !file.buffer?.length) {
      throw new BadRequestException('File bukti transfer wajib diunggah.');
    }
    if (!this.pendanaanRepo) {
      throw new BadRequestException('Repository pendanaan tidak tersedia.');
    }

    const pendanaan = await this.pendanaanRepo.findOne({
      where: { id: pendanaanId },
    });
    if (!pendanaan) {
      throw new NotFoundException('Data pendanaan tidak ditemukan.');
    }
    if (pendanaan.investor_id !== investorId) {
      throw new ForbiddenException(
        'Anda tidak memiliki izin mengunggah bukti untuk pendanaan ini.',
      );
    }
    if (pendanaan.status !== 'MENUNGGU_PEMBAYARAN') {
      throw new BadRequestException(
        'Bukti transfer hanya dapat diunggah saat status MENUNGGU_PEMBAYARAN.',
      );
    }

    const ext = detectTransferProofExtension(file.buffer);
    if (!ext) {
      throw new BadRequestException(
        'Format bukti transfer harus berupa JPG, PNG, WebP, atau PDF.',
      );
    }

    const filename = `${randomUUID()}${ext}`;
    const targetDir = join(process.cwd(), 'uploads', 'investasi-bukti');
    await mkdir(targetDir, { recursive: true });
    await writeFile(join(targetDir, filename), file.buffer);

    pendanaan.bukti_transfer_path = `uploads/investasi-bukti/${filename}`;
    pendanaan.status = 'MENUNGGU_VERIFIKASI';
    return this.pendanaanRepo.save(pendanaan);
  }

  async verifikasiPendanaan(
    pendanaanId: string,
    adminId: string,
    dto: VerifikasiPendanaanDto,
  ) {
    return this.dataSource.transaction(async (manager) => {
      const pendanaan = await manager.findOne(InvestasiPendanaan, {
        where: { id: pendanaanId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!pendanaan) {
        throw new NotFoundException('Data pendanaan tidak ditemukan.');
      }
      if (pendanaan.status !== 'MENUNGGU_VERIFIKASI') {
        throw new BadRequestException(
          'Pendanaan hanya dapat diverifikasi saat status MENUNGGU_VERIFIKASI.',
        );
      }

      const investasi = await manager.findOne(Investasi, {
        where: { id: pendanaan.investasi_id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!investasi) {
        throw new NotFoundException('Data investasi tidak ditemukan.');
      }

      pendanaan.verified_by = adminId;
      pendanaan.verified_at = new Date();
      pendanaan.catatan_admin = dto.catatan_admin?.trim() ?? null;

      if (!dto.disetujui) {
        pendanaan.status = 'DIBATALKAN';
        const savedPendanaan = await manager.save(InvestasiPendanaan, pendanaan);
        return { pendanaan: savedPendanaan, investasi };
      }

      if (investasi.status !== 'OPEN') {
        throw new BadRequestException(
          'Pendanaan hanya dapat disetujui untuk investasi berstatus OPEN.',
        );
      }

      const sisaTarget = Math.max(
        0,
        Math.round(
          (Number(investasi.total_rab) - Number(investasi.dana_terkumpul)) *
            100,
        ) / 100,
      );
      if (Number(pendanaan.nominal) > sisaTarget) {
        throw new BadRequestException(
          `Nominal pendanaan (${pendanaan.nominal}) melebihi sisa target (${sisaTarget}).`,
        );
      }

      pendanaan.status = 'TERVERIFIKASI';
      const newDana =
        Math.round(
          (Number(investasi.dana_terkumpul) + Number(pendanaan.nominal)) * 100,
        ) / 100;
      investasi.dana_terkumpul = newDana;
      if (newDana >= Number(investasi.total_rab)) {
        investasi.status = 'FUNDED';
      }

      const savedPendanaan = await manager.save(InvestasiPendanaan, pendanaan);
      const savedInvestasi = await manager.save(Investasi, investasi);
      return { pendanaan: savedPendanaan, investasi: savedInvestasi };
    });
  }

  async settleInvestasi(
    investasiId: string,
    adminId: string,
    dto: SettleInvestasiDto,
  ) {
    return this.dataSource.transaction(async (manager) => {
      const investasi = await manager.findOne(Investasi, {
        where: { id: investasiId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!investasi) {
        throw new NotFoundException('Data investasi tidak ditemukan.');
      }
      if (investasi.status !== 'FUNDED') {
        throw new BadRequestException(
          'Hanya investasi berstatus FUNDED yang dapat di-settle.',
        );
      }

      const pendanaans = await manager.find(InvestasiPendanaan, {
        where: { investasi_id: investasiId, status: 'TERVERIFIKASI' },
      });
      if (pendanaans.length === 0) {
        throw new BadRequestException(
          'Tidak ada pendanaan terverifikasi untuk di-settle.',
        );
      }

      const totalDana = pendanaans.reduce(
        (sum, p) => sum + Number(p.nominal),
        0,
      );
      const totalHasil = Number(dto.total_hasil_panen);
      if (
        investasi.bagi_hasil_persen === null ||
        investasi.bagi_hasil_persen === undefined
      ) {
        throw new BadRequestException(
          'Persentase bagi hasil investasi belum ditentukan.',
        );
      }
      const bagiHasilPersen = Number(investasi.bagi_hasil_persen);
      const poolInvestor =
        Math.round(totalHasil * (bagiHasilPersen / 100) * 100) / 100;

      const settledAt = new Date();
      for (const p of pendanaans) {
        const share = totalDana > 0 ? Number(p.nominal) / totalDana : 0;
        p.nominal_bagi_hasil = Math.round(poolInvestor * share * 100) / 100;
        p.status = 'SETTLED';
        p.settled_by = adminId;
        p.settled_at = settledAt;
        if (dto.catatan_admin) {
          p.catatan_admin = dto.catatan_admin.trim();
        }
      }

      const savedPendanaans = await manager.save(InvestasiPendanaan, pendanaans);
      investasi.status = 'CLOSED';
      const savedInvestasi = await manager.save(Investasi, investasi);

      return {
        investasi: savedInvestasi,
        pool_investor: poolInvestor,
        pendanaan_settled: savedPendanaans,
      };
    });
  }
}
