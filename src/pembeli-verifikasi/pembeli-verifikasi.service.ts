import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';

import { PembeliVerifikasi } from '../database/entities/pembeli-verifikasi.entity.js';
import { Users } from '../database/entities/users.entity.js';
import { invalidateUserCache } from '../users/user-cache.util.js';
import { CreatePembeliVerifikasiDto } from './dto/create-pembeli-verifikasi.dto.js';
import type { UpdatePembeliVerifikasiDto } from './dto/update-pembeli-verifikasi.dto.js';

export interface PembeliVerifikasiFiles {
  ktp_file_path: string;
  npwp_file_path: string;
  selfie_file_path: string;
  surat_usaha_file_path: string | null;
}

@Injectable()
export class PembeliVerifikasiService {
  constructor(
    @InjectRepository(PembeliVerifikasi)
    private readonly pembeliVerifikasiRepo: Repository<PembeliVerifikasi>,
    private readonly dataSource: DataSource,
    @Optional()
    @Inject(CACHE_MANAGER)
    private readonly cacheManager?: Cache,
  ) {}

  private assertNumericId(id: string) {
    if (!/^\d+$/.test(id)) {
      throw new BadRequestException('ID pengajuan tidak valid.');
    }
  }

  async findAll() {
    return this.pembeliVerifikasiRepo.find({
      order: { created_at: 'DESC' },
    });
  }

  async findPending() {
    return this.pembeliVerifikasiRepo.find({
      where: { status: 'menunggu' },
      order: { created_at: 'DESC' },
    });
  }

  async findOne(id: string) {
    this.assertNumericId(id);
    const pengajuan = await this.pembeliVerifikasiRepo.findOne({
      where: { id },
    });
    if (!pengajuan) {
      throw new NotFoundException('Pengajuan verifikasi pembeli tidak ditemukan.');
    }
    return pengajuan;
  }

  async findByUserId(userId: string) {
    const pengajuan = await this.pembeliVerifikasiRepo.findOne({
      where: { user_id: userId },
    });
    if (!pengajuan) {
      throw new NotFoundException('Anda belum memiliki pengajuan verifikasi pembeli.');
    }
    return pengajuan;
  }

  async create(
    userId: string,
    data: CreatePembeliVerifikasiDto,
    files: PembeliVerifikasiFiles,
  ) {
    return this.dataSource.transaction(async (manager) => {
      const pembeli = await manager.findOne(Users, {
        where: { id: userId },
        lock: { mode: 'pessimistic_write' },
      });

      if (
        !pembeli ||
        (pembeli.role !== 'guest' && pembeli.role !== 'pembeli_investor')
      ) {
        throw new BadRequestException(
          'Akun ini tidak dapat mengajukan verifikasi pembeli.',
        );
      }

      if (
        pembeli.status_verifikasi === 'terverifikasi' ||
        pembeli.status_verifikasi === 'menunggu'
      ) {
        throw new BadRequestException(
          'Anda sudah memiliki pengajuan yang sedang diproses atau sudah terverifikasi.',
        );
      }

      const existing = await manager.findOne(PembeliVerifikasi, {
        where: { user_id: userId },
      });

      let pengajuan: PembeliVerifikasi;
      if (existing) {
        existing.alamat = data.alamat.trim();
        existing.nama_usaha = data.nama_usaha?.trim() || null;
        existing.ktp_file_path = files.ktp_file_path;
        existing.npwp_file_path = files.npwp_file_path;
        existing.selfie_file_path = files.selfie_file_path;
        existing.surat_usaha_file_path = files.surat_usaha_file_path;
        existing.status = 'menunggu';
        existing.verifikasi_by = null;
        existing.verifikasi_at = null;
        existing.catatan = null;
        pengajuan = existing;
      } else {
        pengajuan = manager.create(PembeliVerifikasi, {
          user_id: userId,
          alamat: data.alamat.trim(),
          nama_usaha: data.nama_usaha?.trim() || null,
          ktp_file_path: files.ktp_file_path,
          npwp_file_path: files.npwp_file_path,
          selfie_file_path: files.selfie_file_path,
          surat_usaha_file_path: files.surat_usaha_file_path,
          status: 'menunggu',
        });
      }

      pembeli.status_verifikasi = 'menunggu';
      await manager.save(Users, pembeli);

      return manager.save(PembeliVerifikasi, pengajuan);
    });
  }

  async prosesVerifikasi(
    id: string,
    adminId: string,
    status: 'terverifikasi' | 'ditolak',
    catatan?: string,
  ) {
    this.assertNumericId(id);

    return this.dataSource.transaction(async (manager) => {
      const pengajuan = await manager.findOne(PembeliVerifikasi, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!pengajuan) {
        throw new NotFoundException(
          'Pengajuan verifikasi pembeli tidak ditemukan.',
        );
      }

      if (pengajuan.status !== 'menunggu') {
        throw new BadRequestException('Pengajuan ini sudah pernah diproses.');
      }

      const pembeli = await manager.findOne(Users, {
        where: { id: pengajuan.user_id },
      });

      if (!pembeli) {
        throw new NotFoundException('Akun pembeli tidak ditemukan.');
      }

      if (pembeli.role !== 'guest' && pembeli.role !== 'pembeli_investor') {
        throw new BadRequestException(
          'Akun ini tidak memenuhi syarat verifikasi pembeli.',
        );
      }

      pengajuan.status = status;
      pengajuan.verifikasi_by = adminId;
      pengajuan.verifikasi_at = new Date();
      pengajuan.catatan = catatan?.trim() || null;

      pembeli.status_verifikasi = status;
      if (status === 'terverifikasi') {
        pembeli.role = 'pembeli_investor';
      }

      await manager.save(PembeliVerifikasi, pengajuan);
      await manager.save(Users, pembeli);
      await invalidateUserCache(this.cacheManager, pembeli.id);

      return {
        message:
          status === 'terverifikasi'
            ? 'Pembeli berhasil diverifikasi.'
            : 'Pengajuan verifikasi pembeli ditolak.',
        pengajuan,
        pembeli: {
          id: pembeli.id,
          nama: pembeli.nama,
          role: pembeli.role,
          status_verifikasi: pembeli.status_verifikasi,
        },
      };
    });
  }

  async updateByAdmin(
    id: string,
    adminId: string,
    data: UpdatePembeliVerifikasiDto,
  ) {
    this.assertNumericId(id);

    return this.dataSource.transaction(async (manager) => {
      const pengajuan = await manager.findOne(PembeliVerifikasi, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!pengajuan) {
        throw new NotFoundException(
          'Pengajuan verifikasi pembeli tidak ditemukan.',
        );
      }

      const pembeli = await manager.findOne(Users, {
        where: { id: pengajuan.user_id },
      });

      if (!pembeli) {
        throw new NotFoundException('Akun pembeli tidak ditemukan.');
      }

      if (data.alamat !== undefined) {
        pengajuan.alamat = data.alamat.trim();
      }
      if (data.nama_usaha !== undefined) {
        pengajuan.nama_usaha = data.nama_usaha.trim() || null;
      }
      if (data.catatan !== undefined) {
        pengajuan.catatan = data.catatan.trim() || null;
      }

      if (data.status !== undefined) {
        pengajuan.status = data.status;
        pembeli.status_verifikasi = data.status;
        if (data.status === 'terverifikasi') {
          if (pembeli.role === 'guest') {
            pembeli.role = 'pembeli_investor';
          }
          pengajuan.verifikasi_by = adminId;
          pengajuan.verifikasi_at = new Date();
        } else if (data.status === 'menunggu') {
          if (pembeli.role === 'pembeli_investor') {
            pembeli.role = 'guest';
          }
          pengajuan.verifikasi_by = null;
          pengajuan.verifikasi_at = null;
        } else {
          if (pembeli.role === 'pembeli_investor') {
            pembeli.role = 'guest';
          }
          pengajuan.verifikasi_by = adminId;
          pengajuan.verifikasi_at = new Date();
        }
        await manager.save(Users, pembeli);
      }

      const updated = await manager.save(PembeliVerifikasi, pengajuan);

      return {
        message: 'Data verifikasi pembeli berhasil diperbarui.',
        pengajuan: updated,
        pembeli: {
          id: pembeli.id,
          nama: pembeli.nama,
          role: pembeli.role,
          status_verifikasi: pembeli.status_verifikasi,
        },
      };
    });
  }

  async removeByAdmin(id: string) {
    this.assertNumericId(id);

    return this.dataSource.transaction(async (manager) => {
      const pengajuan = await manager.findOne(PembeliVerifikasi, {
        where: { id },
      });

      if (!pengajuan) {
        throw new NotFoundException(
          'Pengajuan verifikasi pembeli tidak ditemukan.',
        );
      }

      await manager.delete(PembeliVerifikasi, { id });

      const pembeli = await manager.findOne(Users, {
        where: { id: pengajuan.user_id },
      });
      if (pembeli) {
        pembeli.status_verifikasi = 'belum_verifikasi';
        if (pembeli.role === 'pembeli_investor') {
          pembeli.role = 'guest';
        }
        await manager.save(Users, pembeli);
      }

      return {
        message: 'Data verifikasi pembeli berhasil dihapus.',
        deleted_id: id,
      };
    });
  }
}
