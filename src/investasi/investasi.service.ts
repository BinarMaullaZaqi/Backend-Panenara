import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';

import { Investasi } from '../database/entities/investasi.entity.js';
import { RabItem } from '../database/entities/rab-item.entity.js';
import { Users } from '../database/entities/users.entity.js';
import { CreateInvestasiDto, type RabItemDto } from './dto/create-investasi.dto.js';
import { UpdateInvestasiDto } from './dto/update-investasi.dto.js';

const PUBLIC_PETANI_SELECT = {
  id: true,
  nama: true,
  foto_profil: true,
  rating_avg: true,
  rating_count: true,
  credit_score: true,
} as const;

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

    investasi.status = 'OPEN';
    const saved = await this.investasiRepo.save(investasi);
    return {
      id: saved.id,
      status: saved.status,
      total_rab: saved.total_rab,
      updated_at: saved.updated_at,
    };
  }
}
