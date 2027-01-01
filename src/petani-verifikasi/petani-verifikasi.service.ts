
import {
  Injectable,
  Inject,
  Optional,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from 'cache-manager';

import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';

import { PetaniVerifikasi } from '../database/entities/petani-verifikasi.entity.js';
import { Users } from '../database/entities/users.entity.js';
import { invalidateUserCache } from '../users/user-cache.util.js';

import { CreatePetaniVerifikasiDto } from './dto/create-petani-verifikasi.dto.js';
import type { UpdatePetaniVerifikasiDto } from './dto/update-petani-verifikasi.dto.js';

@Injectable()
export class PetaniVerifikasiService {
  constructor(
    @InjectRepository(PetaniVerifikasi)
    private readonly petaniVerifikasiRepository: Repository<PetaniVerifikasi>,

    @InjectRepository(Users)
    private readonly usersRepository: Repository<Users>,

    private readonly dataSource: DataSource,
    @Optional()
    @Inject(CACHE_MANAGER)
    private readonly cacheManager?: Cache,
  ) {}

  // Menampilkan semua pengajuan
  async findAll() {
    return this.petaniVerifikasiRepository.find({
      order: {
        created_at: 'DESC',
      },
    });
  }

  // Menampilkan pengajuan yang menunggu
  async findPending() {
    return this.petaniVerifikasiRepository.find({
      where: {
        status: 'menunggu',
      },
      order: {
        created_at: 'DESC',
      },
    });
  }

  // Menampilkan detail pengajuan
  async findOne(id: string) {
    const pengajuan = await this.petaniVerifikasiRepository.findOne({
      where: { id },
    });

    if (!pengajuan) {
      throw new NotFoundException(
        'Pengajuan verifikasi tidak ditemukan',
      );
    }

    return pengajuan;
  }

  // Petani membuat pengajuan

async create(
  userId: string,
  data: CreatePetaniVerifikasiDto,
  files: {
    ktp_file_path: string;
    selfie_file_path: string;
    lahan_file_path: string;
    npwp_file_path: string | null;
  },
) {
  return this.dataSource.transaction(async (manager) => {
    const petani = await manager.findOne(Users, {
      where: { id: userId },
    });

    if (!petani || (petani.role !== 'guest' && petani.role !== 'petani')) {
      throw new BadRequestException(
        'Akun ini tidak dapat mengajukan verifikasi petani',
      );
    }

    if (
      petani.status_verifikasi === 'terverifikasi' ||
      petani.status_verifikasi === 'menunggu'
    ) {
      throw new BadRequestException(
        'Kamu sudah memiliki pengajuan yang sedang diproses atau sudah terverifikasi',
      );
    }

    const existing = await manager.findOne(PetaniVerifikasi, {
      where: { user_id: userId },
    });

    let pengajuan: PetaniVerifikasi;
    if (existing) {
      existing.alamat = data.alamat;
      existing.ktp_file_path = files.ktp_file_path;
      existing.selfie_file_path = files.selfie_file_path;
      existing.lahan_file_path = files.lahan_file_path;
      existing.npwp_file_path = files.npwp_file_path;
      existing.status = 'menunggu';
      existing.verifikasi_by = null;
      existing.verifikasi_at = null;
      existing.catatan = null;
      pengajuan = existing;
    } else {
      pengajuan = manager.create(PetaniVerifikasi, {
        user_id: userId,
        alamat: data.alamat,
        ktp_file_path: files.ktp_file_path,
        selfie_file_path: files.selfie_file_path,
        lahan_file_path: files.lahan_file_path,
        npwp_file_path: files.npwp_file_path,
        status: 'menunggu',
      });
    }

    petani.status_verifikasi = 'menunggu';

    await manager.save(Users, petani);

    return manager.save(PetaniVerifikasi, pengajuan);
  });
}


  // Admin memproses pengajuan
  async prosesVerifikasi(
    id: string,
    adminId: string,
    status: 'terverifikasi' | 'ditolak',
    catatan?: string,
  ) {
    return this.dataSource.transaction(async (manager) => {
      const pengajuan = await manager.findOne(
        PetaniVerifikasi,
        {
          where: { id },
          lock: { mode: 'pessimistic_write' },
        },
      );

      if (!pengajuan) {
        throw new NotFoundException(
          'Pengajuan verifikasi tidak ditemukan',
        );
      }

      if (pengajuan.status !== 'menunggu') {
        throw new BadRequestException(
          'Pengajuan ini sudah pernah diproses',
        );
      }

      const petani = await manager.findOne(Users, {
        where: { id: pengajuan.user_id },
      });

      if (!petani) {
        throw new NotFoundException(
          'Akun petani tidak ditemukan',
        );
      }

      if (petani.role !== 'guest' && petani.role !== 'petani') {
        throw new BadRequestException(
          'Akun ini tidak memenuhi syarat verifikasi petani',
        );
      }

      pengajuan.status = status;
      pengajuan.verifikasi_by = adminId;
      pengajuan.verifikasi_at = new Date();
      pengajuan.catatan = catatan ?? null;

      petani.status_verifikasi = status;
      // Hanya promosikan guest -> petani setelah admin menyetujui verifikasi
      if (status === 'terverifikasi') {
        petani.role = 'petani';
      }

      await manager.save(PetaniVerifikasi, pengajuan);
      await manager.save(Users, petani);
      await invalidateUserCache(this.cacheManager, petani.id);

      return {
        message:
          status === 'terverifikasi'
            ? 'Petani berhasil diverifikasi'
            : 'Pengajuan verifikasi petani ditolak',
        pengajuan,
        petani: {
          id: petani.id,
          nama: petani.nama,
          role: petani.role,
          status_verifikasi: petani.status_verifikasi,
        },
      };
    });
  }

  // Admin mengedit pengajuan verifikasi (termasuk yang sudah diverifikasi / ditolak)
  async updateByAdmin(
    id: string,
    adminId: string,
    data: UpdatePetaniVerifikasiDto,
  ) {
    if (!/^\d+$/.test(id)) {
      throw new BadRequestException('ID pengajuan tidak valid');
    }

    return this.dataSource.transaction(async (manager) => {
      const pengajuan = await manager.findOne(PetaniVerifikasi, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!pengajuan) {
        throw new NotFoundException('Pengajuan verifikasi tidak ditemukan');
      }

      const petani = await manager.findOne(Users, {
        where: { id: pengajuan.user_id },
      });

      if (!petani) {
        throw new NotFoundException('Akun petani tidak ditemukan');
      }

      if (data.alamat !== undefined) {
        pengajuan.alamat = data.alamat.trim();
      }

      if (data.catatan !== undefined) {
        pengajuan.catatan = data.catatan?.trim() || null;
      }

      if (data.status !== undefined) {
        pengajuan.status = data.status;
        petani.status_verifikasi = data.status;
        if (data.status === 'terverifikasi') {
          if (petani.role === 'guest') {
            petani.role = 'petani';
          }
          pengajuan.verifikasi_by = adminId;
          pengajuan.verifikasi_at = new Date();
        } else if (data.status === 'menunggu') {
          if (petani.role === 'petani') {
            petani.role = 'guest';
          }
          pengajuan.verifikasi_by = null;
          pengajuan.verifikasi_at = null;
        } else {
          if (petani.role === 'petani') {
            petani.role = 'guest';
          }
          pengajuan.verifikasi_by = adminId;
          pengajuan.verifikasi_at = new Date();
        }
        await manager.save(Users, petani);
      }

      const updated = await manager.save(PetaniVerifikasi, pengajuan);

      return {
        message: 'Data verifikasi petani berhasil diperbarui',
        pengajuan: updated,
        petani: {
          id: petani.id,
          nama: petani.nama,
          status_verifikasi: petani.status_verifikasi,
        },
      };
    });
  }

  // Admin menghapus data pengajuan verifikasi dan mereset status user
  async removeByAdmin(id: string) {
    if (!/^\d+$/.test(id)) {
      throw new BadRequestException('ID pengajuan tidak valid');
    }

    return this.dataSource.transaction(async (manager) => {
      const pengajuan = await manager.findOne(PetaniVerifikasi, {
        where: { id },
      });

      if (!pengajuan) {
        throw new NotFoundException('Pengajuan verifikasi tidak ditemukan');
      }

      await manager.delete(PetaniVerifikasi, { id });

      const petani = await manager.findOne(Users, {
        where: { id: pengajuan.user_id },
      });
      if (petani) {
        petani.status_verifikasi = 'belum_verifikasi';
        if (petani.role === 'petani') {
          petani.role = 'guest';
        }
        await manager.save(Users, petani);
      }

      return {
        message: 'Data verifikasi petani berhasil dihapus',
        deleted_id: id,
      };
    });
  }
}
