import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';

import { Bid } from '../database/entities/bid.entity.js';
import { Lelang } from '../database/entities/lelang.entity.js';
import { RekberTransaksi } from '../database/entities/rekber-transaksi.entity.js';
import { BatalRekberDto } from './dto/batal-rekber.dto.js';
import { KirimRekberDto } from './dto/kirim-rekber.dto.js';
import { VerifikasiRekberDto } from './dto/verifikasi-rekber.dto.js';

const PUBLIC_USER_SELECT = {
  id: true,
  nama: true,
  foto_profil: true,
  rating_avg: true,
  rating_count: true,
  credit_score: true,
} as const;

@Injectable()
export class RekberService {
  constructor(
    @InjectRepository(RekberTransaksi)
    private readonly rekberRepo: Repository<RekberTransaksi>,
    private readonly dataSource: DataSource,
  ) {}

  private assertNumericId(id: string, label = 'ID') {
    if (!/^\d+$/.test(id)) {
      throw new BadRequestException(`${label} tidak valid.`);
    }
  }

  async createFromLelang(
    lelangId: string,
    requesterId: string,
    requesterRole?: string,
  ) {
    this.assertNumericId(lelangId, 'ID lelang');

    return this.dataSource.transaction(async (manager) => {
      const lelang = await manager
        .getRepository(Lelang)
        .createQueryBuilder('lelang')
        .innerJoinAndSelect('lelang.petani', 'petani')
        .setLock('pessimistic_write')
        .where('lelang.id = :id', { id: lelangId })
        .getOne();

      if (!lelang) {
        throw new NotFoundException('Lelang tidak ditemukan.');
      }

      if (lelang.status === 'ACTIVE') {
        const expiresAt =
          lelang.created_at.getTime() + lelang.durasi_jam * 3_600_000;
        if (Date.now() <= expiresAt) {
          throw new BadRequestException(
            'Lelang masih berlangsung dan belum ditutup.',
          );
        }
        lelang.status = 'CLOSED';
        await manager.save(Lelang, lelang);
      } else if (lelang.status !== 'CLOSED') {
        throw new BadRequestException(
          'Hanya lelang berstatus CLOSED yang dapat dibuatkan transaksi rekber.',
        );
      }

      const existing = await manager.findOne(RekberTransaksi, {
        where: { lelang_id: lelang.id },
      });
      if (existing) {
        throw new BadRequestException(
          'Transaksi rekber untuk lelang ini sudah dibuat.',
        );
      }

      const highestBid = await manager
        .getRepository(Bid)
        .createQueryBuilder('bid')
        .innerJoinAndSelect('bid.bidder', 'bidder')
        .where('bid.lelang = :lelangId', { lelangId: lelang.id })
        .orderBy('bid.nominal', 'DESC')
        .getOne();

      if (!highestBid || !highestBid.bidder) {
        throw new BadRequestException(
          'Lelang belum memiliki penawaran yang valid.',
        );
      }

      const pembeliId = highestBid.bidder.id;
      const petaniId = lelang.petani.id;
      const isAdmin =
        requesterRole === 'admin' || requesterRole === 'super_admin';

      if (
        !isAdmin &&
        requesterId !== pembeliId &&
        requesterId !== petaniId
      ) {
        throw new ForbiddenException(
          'Hanya pemenang lelang, pemilik lelang, atau admin yang dapat membuat transaksi rekber.',
        );
      }

      const nominalTotal = Number(highestBid.nominal);
      const biayaAdmin = 0;
      const nominalBersihPetani = nominalTotal - biayaAdmin;

      const tx = manager.create(RekberTransaksi, {
        lelang_id: lelang.id,
        petani_id: petaniId,
        pembeli_id: pembeliId,
        nominal_total: nominalTotal,
        biaya_admin: biayaAdmin,
        nominal_bersih_petani: nominalBersihPetani,
        metode_pembayaran: 'MANUAL_TRANSFER',
        status: 'MENUNGGU_PEMBAYARAN',
      });

      return manager.save(RekberTransaksi, tx);
    });
  }

  async uploadBuktiTransfer(
    id: string,
    pembeliId: string,
    filePath: string,
  ) {
    this.assertNumericId(id, 'ID transaksi rekber');

    return this.dataSource.transaction(async (manager) => {
      const tx = await manager.findOne(RekberTransaksi, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!tx) {
        throw new NotFoundException('Transaksi rekber tidak ditemukan.');
      }
      if (tx.pembeli_id !== pembeliId) {
        throw new ForbiddenException(
          'Anda tidak berhak mengunggah bukti transfer untuk transaksi ini.',
        );
      }
      if (tx.status !== 'MENUNGGU_PEMBAYARAN') {
        throw new BadRequestException(
          'Bukti transfer hanya dapat diunggah saat status MENUNGGU_PEMBAYARAN.',
        );
      }

      tx.bukti_transfer_path = filePath;
      tx.status = 'MENUNGGU_VERIFIKASI';
      tx.catatan_admin = null;

      return manager.save(RekberTransaksi, tx);
    });
  }

  async verifikasiPembayaran(
    id: string,
    adminId: string,
    dto: VerifikasiRekberDto,
  ) {
    this.assertNumericId(id, 'ID transaksi rekber');

    return this.dataSource.transaction(async (manager) => {
      const tx = await manager.findOne(RekberTransaksi, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!tx) {
        throw new NotFoundException('Transaksi rekber tidak ditemukan.');
      }
      if (tx.status !== 'MENUNGGU_VERIFIKASI') {
        throw new BadRequestException(
          'Transaksi tidak berada pada status MENUNGGU_VERIFIKASI.',
        );
      }

      if (dto.disetujui) {
        tx.status = 'DANA_DITAHAN';
        tx.verified_by = adminId;
        tx.verified_at = new Date();
        tx.catatan_admin = dto.catatan?.trim() || null;
      } else {
        tx.status = 'MENUNGGU_PEMBAYARAN';
        tx.catatan_admin =
          dto.catatan?.trim() ||
          'Bukti transfer ditolak, silakan unggah ulang bukti yang valid.';
      }

      return manager.save(RekberTransaksi, tx);
    });
  }

  async tandaiDikirim(id: string, petaniId: string, dto: KirimRekberDto) {
    this.assertNumericId(id, 'ID transaksi rekber');

    return this.dataSource.transaction(async (manager) => {
      const tx = await manager.findOne(RekberTransaksi, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!tx) {
        throw new NotFoundException('Transaksi rekber tidak ditemukan.');
      }
      if (tx.petani_id !== petaniId) {
        throw new ForbiddenException(
          'Hanya petani pemilik komoditas yang dapat menandai pengiriman.',
        );
      }
      if (tx.status !== 'DANA_DITAHAN') {
        throw new BadRequestException(
          'Pengiriman hanya dapat dilakukan setelah dana diverifikasi (DANA_DITAHAN).',
        );
      }

      tx.status = 'DIKIRIM';
      tx.resi_pengiriman = dto.resi_pengiriman?.trim() || null;

      return manager.save(RekberTransaksi, tx);
    });
  }

  async konfirmasiDiterima(id: string, pembeliId: string) {
    this.assertNumericId(id, 'ID transaksi rekber');

    return this.dataSource.transaction(async (manager) => {
      const tx = await manager.findOne(RekberTransaksi, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!tx) {
        throw new NotFoundException('Transaksi rekber tidak ditemukan.');
      }
      if (tx.pembeli_id !== pembeliId) {
        throw new ForbiddenException(
          'Hanya pembeli terkait yang dapat mengonfirmasi penerimaan barang.',
        );
      }
      if (tx.status !== 'DIKIRIM') {
        throw new BadRequestException(
          'Konfirmasi penerimaan hanya dapat dilakukan saat status DIKIRIM.',
        );
      }

      tx.status = 'DITERIMA_PEMBELI';
      return manager.save(RekberTransaksi, tx);
    });
  }

  async settle(id: string, adminId: string) {
    this.assertNumericId(id, 'ID transaksi rekber');

    return this.dataSource.transaction(async (manager) => {
      const tx = await manager.findOne(RekberTransaksi, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!tx) {
        throw new NotFoundException('Transaksi rekber tidak ditemukan.');
      }
      if (tx.status !== 'DITERIMA_PEMBELI') {
        throw new BadRequestException(
          'Settlement hanya dapat dilakukan setelah pembeli mengonfirmasi barang diterima (DITERIMA_PEMBELI).',
        );
      }

      tx.status = 'SELESAI';
      tx.settled_by = adminId;
      tx.settled_at = new Date();

      return manager.save(RekberTransaksi, tx);
    });
  }

  async batalkan(id: string, adminId: string, dto: BatalRekberDto) {
    this.assertNumericId(id, 'ID transaksi rekber');

    return this.dataSource.transaction(async (manager) => {
      const tx = await manager.findOne(RekberTransaksi, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!tx) {
        throw new NotFoundException('Transaksi rekber tidak ditemukan.');
      }
      if (tx.status === 'SELESAI' || tx.status === 'DIBATALKAN') {
        throw new BadRequestException(
          'Transaksi yang sudah selesai atau dibatalkan tidak dapat diubah.',
        );
      }

      tx.status = 'DIBATALKAN';
      tx.catatan_admin = dto.catatan.trim();
      tx.verified_by = adminId;

      return manager.save(RekberTransaksi, tx);
    });
  }

  async findAll(status?: string) {
    const normalizedStatus = status?.trim().toUpperCase();
    return this.rekberRepo.find({
      where: normalizedStatus ? { status: normalizedStatus } : undefined,
      relations: { petani: true, pembeli: true, lelang: true },
      select: {
        petani: PUBLIC_USER_SELECT,
        pembeli: PUBLIC_USER_SELECT,
      },
      order: { created_at: 'DESC' },
    });
  }

  async findMine(userId: string) {
    return this.rekberRepo.find({
      where: [{ pembeli_id: userId }, { petani_id: userId }],
      relations: { petani: true, pembeli: true, lelang: true },
      select: {
        petani: PUBLIC_USER_SELECT,
        pembeli: PUBLIC_USER_SELECT,
      },
      order: { created_at: 'DESC' },
    });
  }

  async findOne(id: string, requesterId: string, requesterRole?: string) {
    this.assertNumericId(id, 'ID transaksi rekber');

    const tx = await this.rekberRepo.findOne({
      where: { id },
      relations: { petani: true, pembeli: true, lelang: true },
      select: {
        petani: PUBLIC_USER_SELECT,
        pembeli: PUBLIC_USER_SELECT,
      },
    });
    if (!tx) {
      throw new NotFoundException('Transaksi rekber tidak ditemukan.');
    }

    const isAdmin =
      requesterRole === 'admin' || requesterRole === 'super_admin';
    if (
      !isAdmin &&
      tx.pembeli_id !== requesterId &&
      tx.petani_id !== requesterId
    ) {
      throw new ForbiddenException(
        'Anda tidak memiliki akses ke transaksi rekber ini.',
      );
    }

    return tx;
  }
}
