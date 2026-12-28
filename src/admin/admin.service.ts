import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { DataSource, In, QueryFailedError, Repository } from 'typeorm';

import { Admin } from '../database/entities/admin.entity.js';
import { SuperAdmin } from '../database/entities/super-admin.entity.js';
import { Users } from '../database/entities/users.entity.js';
import { PetaniVerifikasi } from '../database/entities/petani-verifikasi.entity.js';
import type { CreateAdminDto } from './dto/create-admin.dto.js';
import type { UpdateAdminDto } from './dto/update-admin.dto.js';
import type { CreateUserDto } from './dto/create-user.dto.js';
import type { UpdateUserDto } from './dto/update-user.dto.js';
import type { AllowedUserStatus } from './dto/update-user-status.dto.js';

export interface AdminUsersQuery {
  q?: string;
  role?: string;
  status?: string;
  page?: number;
  pageSize?: number;
}

export interface ActorContext {
  sub: string;
  role: string;
}

const VALID_ROLES = [
  'guest',
  'super_admin',
  'admin',
  'petani',
  'pembeli_investor',
] as const;

const VALID_STATUSES = ['active', 'inactive', 'suspended'] as const;

function assertNumericId(id: string, label = 'ID'): void {
  if (!/^\d+$/.test(id)) {
    throw new BadRequestException(`${label} tidak valid`);
  }
}

function getPgErrorCode(error: unknown): string | undefined {
  if (error instanceof QueryFailedError) {
    return (error.driverError as { code?: string } | undefined)?.code;
  }
  return undefined;
}

@Injectable()
export class AdminService {
  constructor(
    @InjectRepository(Users)
    private readonly usersRepository: Repository<Users>,

    @InjectRepository(Admin)
    private readonly adminRepository: Repository<Admin>,

    @InjectRepository(SuperAdmin)
    private readonly superAdminRepository: Repository<SuperAdmin>,

    @InjectRepository(PetaniVerifikasi)
    private readonly petaniVerifikasiRepository: Repository<PetaniVerifikasi>,

    private readonly dataSource: DataSource,
  ) {}

  async getDashboard() {
    const roleCountsRaw = await this.usersRepository
      .createQueryBuilder('user')
      .select('user.role', 'role')
      .addSelect('COUNT(*)::int', 'count')
      .groupBy('user.role')
      .getRawMany<{ role: string | null; count: string }>();

    const roleCounts = new Map<string, number>();
    let totalUsers = 0;
    for (const row of roleCountsRaw) {
      const count = Number(row.count) || 0;
      totalUsers += count;
      if (row.role) {
        roleCounts.set(row.role, count);
      }
    }

    const totalSuspended = await this.usersRepository.count({
      where: { status: 'suspended' },
    });

    const verificationCountsRaw = await this.petaniVerifikasiRepository
      .createQueryBuilder('pv')
      .select('pv.status', 'status')
      .addSelect('COUNT(*)::int', 'count')
      .groupBy('pv.status')
      .getRawMany<{ status: string; count: string }>();

    const verCounts = new Map<string, number>();
    for (const row of verificationCountsRaw) {
      verCounts.set(row.status, Number(row.count) || 0);
    }

    const pendingRows = await this.petaniVerifikasiRepository.find({
      where: { status: 'menunggu' },
      order: { created_at: 'DESC' },
      take: 6,
    });

    const ownerIds = [...new Set(pendingRows.map((row) => row.user_id))];
    const owners =
      ownerIds.length > 0
        ? await this.usersRepository.find({
            where: { id: In(ownerIds) },
            select: {
              id: true,
              nama: true,
              email: true,
              no_hp: true,
            },
          })
        : [];
    const ownerMap = new Map(owners.map((u) => [String(u.id), u]));

    const pendingQueue = pendingRows.map((row) => {
      const owner = ownerMap.get(String(row.user_id));
      return {
        id: row.id,
        user_id: row.user_id,
        nama: owner?.nama ?? `Petani #${row.user_id}`,
        email: owner?.email ?? null,
        alamat: row.alamat,
        status: row.status,
        created_at: row.created_at,
      };
    });

    const totalAuctions = await this.safeTableCount('lelang');
    const totalInvestments = await this.safeTableCount('investasi');

    return {
      total_users: totalUsers,
      total_petani: roleCounts.get('petani') ?? 0,
      total_pembeli_investor: roleCounts.get('pembeli_investor') ?? 0,
      total_admin: roleCounts.get('admin') ?? 0,
      total_super_admin: roleCounts.get('super_admin') ?? 0,
      total_suspended: totalSuspended,
      pending_verifications: verCounts.get('menunggu') ?? 0,
      verified_farmers: verCounts.get('terverifikasi') ?? 0,
      rejected_verifications: verCounts.get('ditolak') ?? 0,
      total_auctions: totalAuctions,
      total_investments: totalInvestments,
      pending_queue: pendingQueue,
      availability: {
        auctions_list: false,
        investments_list: false,
        complaints_list: false,
        audit_logs_list: false,
      },
    };
  }

  async getAdminProfile(userId: string) {
    assertNumericId(userId, 'ID pengguna');

    const user = await this.usersRepository.findOne({
      where: { id: userId },
      select: {
        id: true,
        nama: true,
        email: true,
        no_hp: true,
        role: true,
        status: true,
        status_verifikasi: true,
        foto_profil: true,
        provider: true,
        created_at: true,
        updated_at: true,
      },
    });

    if (!user) {
      throw new NotFoundException('Akun admin tidak ditemukan');
    }

    const adminDetail =
      user.role === 'admin'
        ? await this.adminRepository.findOne({
            where: { user_id: user.id },
            select: {
              id: true,
              jabatan: true,
              wilayah_tugas: true,
              keterangan: true,
              created_at: true,
            },
          })
        : null;

    const superAdminDetail =
      user.role === 'super_admin'
        ? await this.superAdminRepository.findOne({
            where: { user_id: user.id },
            select: {
              id: true,
              jabatan: true,
              keterangan: true,
              created_at: true,
            },
          })
        : null;

    return {
      id: user.id,
      nama: user.nama,
      email: user.email,
      no_hp: user.no_hp,
      role: user.role,
      status: user.status,
      status_verifikasi: user.status_verifikasi,
      foto_profil: user.foto_profil,
      provider: user.provider,
      created_at: user.created_at,
      updated_at: user.updated_at,
      jabatan: adminDetail?.jabatan ?? superAdminDetail?.jabatan ?? null,
      wilayah_tugas: adminDetail?.wilayah_tugas ?? null,
      keterangan:
        adminDetail?.keterangan ?? superAdminDetail?.keterangan ?? null,
    };
  }

  async getUsers(query: AdminUsersQuery) {
    const page = Math.max(1, Number(query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize) || 20));
    const search = query.q?.trim();
    const roleFilter = query.role?.trim();
    const statusFilter = query.status?.trim();

    const qb = this.usersRepository
      .createQueryBuilder('user')
      .select([
        'user.id',
        'user.nama',
        'user.email',
        'user.no_hp',
        'user.role',
        'user.status',
        'user.status_verifikasi',
        'user.foto_profil',
        'user.provider',
        'user.credit_score',
        'user.rating_avg',
        'user.rating_count',
        'user.created_at',
        'user.updated_at',
      ]);

    if (
      roleFilter &&
      (VALID_ROLES as readonly string[]).includes(roleFilter)
    ) {
      qb.andWhere('user.role = :role', { role: roleFilter });
    }

    if (
      statusFilter &&
      (VALID_STATUSES as readonly string[]).includes(statusFilter)
    ) {
      qb.andWhere('user.status = :status', { status: statusFilter });
    }

    if (search) {
      qb.andWhere(
        "(LOWER(user.nama) LIKE LOWER(:search) OR LOWER(user.email) LIKE LOWER(:search) OR COALESCE(user.no_hp, '') LIKE :rawSearch)",
        {
          search: `%${search}%`,
          rawSearch: `%${search}%`,
        },
      );
    }

    const [rows, total] = await qb
      .orderBy('user.id', 'ASC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();

    return {
      data: rows,
      page,
      pageSize,
      total,
    };
  }

  async getUserById(id: string) {
    assertNumericId(id, 'ID pengguna');

    const user = await this.usersRepository.findOne({
      where: { id },
      select: {
        id: true,
        nama: true,
        email: true,
        no_hp: true,
        role: true,
        status: true,
        status_verifikasi: true,
        foto_profil: true,
        provider: true,
        credit_score: true,
        rating_avg: true,
        rating_count: true,
        created_at: true,
        updated_at: true,
      },
    });

    if (!user) {
      throw new NotFoundException('Pengguna tidak ditemukan');
    }

    const verifikasi = await this.petaniVerifikasiRepository.findOne({
      where: { user_id: user.id },
      select: {
        id: true,
        alamat: true,
        status: true,
        catatan: true,
        verifikasi_at: true,
        created_at: true,
      },
    });

    return {
      ...user,
      petani_verifikasi: verifikasi ?? null,
    };
  }

  async createUser(dto: CreateUserDto, actor: ActorContext) {
    const isAdminTarget = dto.role === 'admin' || dto.role === 'super_admin';
    if (isAdminTarget && actor.role !== 'super_admin') {
      throw new ForbiddenException(
        'Hanya Super Admin yang dapat membuat akun Admin atau Super Admin',
      );
    }

    const normalizedEmail = dto.email.trim().toLowerCase();
    const existing = await this.usersRepository
      .createQueryBuilder('user')
      .where('LOWER(user.email) = LOWER(:email)', { email: normalizedEmail })
      .getOne();

    if (existing) {
      throw new ConflictException('Email sudah terdaftar');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);

    try {
      const created = await this.dataSource.transaction(async (manager) => {
        const userEntity = manager.create(Users, {
          nama: dto.nama.trim(),
          email: normalizedEmail,
          password_hash: passwordHash,
          no_hp: dto.no_hp?.trim() || null,
          role: dto.role,
          status: dto.status ?? 'active',
          status_verifikasi: dto.status_verifikasi ?? 'belum_verifikasi',
          credit_score: dto.credit_score ?? 50,
          provider: 'local',
        });

        const saved = await manager.save(Users, userEntity);

        if (dto.role === 'admin') {
          await manager.save(
            Admin,
            manager.create(Admin, {
              user_id: saved.id,
              created_by: actor.sub,
              jabatan: 'Administrator',
            }),
          );
        } else if (dto.role === 'super_admin') {
          await manager.save(
            SuperAdmin,
            manager.create(SuperAdmin, {
              user_id: saved.id,
              jabatan: 'Super Administrator',
            }),
          );
        }

        return saved;
      });

      return {
        message: 'Pengguna berhasil ditambahkan',
        data: this.toSafeUser(created),
      };
    } catch (error) {
      if (getPgErrorCode(error) === '23505') {
        throw new ConflictException('Email sudah terdaftar');
      }
      throw error;
    }
  }

  async updateUser(id: string, dto: UpdateUserDto, actor: ActorContext) {
    assertNumericId(id, 'ID pengguna');

    const user = await this.usersRepository.findOne({
      where: { id },
      select: {
        id: true,
        nama: true,
        email: true,
        no_hp: true,
        role: true,
        status: true,
        status_verifikasi: true,
        foto_profil: true,
        provider: true,
        credit_score: true,
        rating_avg: true,
        rating_count: true,
        created_at: true,
        updated_at: true,
      },
    });

    if (!user) {
      throw new NotFoundException('Pengguna tidak ditemukan');
    }

    const isAdminTarget = user.role === 'admin' || user.role === 'super_admin';
    if (actor.role !== 'super_admin' && isAdminTarget) {
      throw new ForbiddenException(
        'Hanya Super Admin yang dapat mengubah akun admin',
      );
    }

    if (
      actor.role !== 'super_admin' &&
      dto.role &&
      (dto.role === 'admin' || dto.role === 'super_admin')
    ) {
      throw new ForbiddenException(
        'Hanya Super Admin yang dapat menetapkan peran admin',
      );
    }

    if (
      String(actor.sub) === String(id) &&
      dto.status &&
      dto.status !== 'active'
    ) {
      throw new BadRequestException(
        'Tidak dapat menonaktifkan akun Anda sendiri',
      );
    }

    if (dto.email !== undefined) {
      const normalizedEmail = dto.email.trim().toLowerCase();
      if (normalizedEmail !== user.email.toLowerCase()) {
        const duplicate = await this.usersRepository
          .createQueryBuilder('u')
          .where('LOWER(u.email) = LOWER(:email)', { email: normalizedEmail })
          .andWhere('u.id <> :id', { id: user.id })
          .getOne();

        if (duplicate) {
          throw new ConflictException('Email sudah digunakan akun lain');
        }
      }
      user.email = normalizedEmail;
    }

    if (dto.nama !== undefined) user.nama = dto.nama.trim();
    if (dto.no_hp !== undefined) user.no_hp = dto.no_hp?.trim() || null;
    if (dto.status !== undefined) user.status = dto.status;
    if (dto.credit_score !== undefined) user.credit_score = dto.credit_score;

    if (dto.role !== undefined) user.role = dto.role;
    if (dto.status_verifikasi !== undefined) {
      user.status_verifikasi = dto.status_verifikasi;
    }

    const newPasswordHash = dto.password
      ? await bcrypt.hash(dto.password, 10)
      : undefined;

    try {
      const updated = await this.dataSource.transaction(async (manager) => {
        if (newPasswordHash) {
          await manager.update(Users, { id: user.id }, {
            password_hash: newPasswordHash,
          });
        }

        const saved = await manager.save(Users, user);

        // Sinkronkan status di tabel petani_verifikasi jika pengajuan sudah ada
        if (
          dto.status_verifikasi &&
          (dto.status_verifikasi === 'menunggu' ||
            dto.status_verifikasi === 'terverifikasi' ||
            dto.status_verifikasi === 'ditolak')
        ) {
          const pv = await manager.findOne(PetaniVerifikasi, {
            where: { user_id: saved.id },
          });
          if (pv && pv.status !== dto.status_verifikasi) {
            pv.status = dto.status_verifikasi;
            pv.verifikasi_by = actor.sub;
            pv.verifikasi_at =
              dto.status_verifikasi === 'menunggu' ? null : new Date();
            await manager.save(PetaniVerifikasi, pv);
          }
        }

        return saved;
      });

      return {
        message: 'Data pengguna berhasil diperbarui',
        data: this.toSafeUser(updated),
      };
    } catch (error) {
      if (getPgErrorCode(error) === '23505') {
        throw new ConflictException('Email sudah digunakan akun lain');
      }
      throw error;
    }
  }

  async deleteUser(id: string, actor: ActorContext) {
    assertNumericId(id, 'ID pengguna');

    if (String(actor.sub) === String(id)) {
      throw new BadRequestException('Tidak dapat menghapus akun Anda sendiri');
    }

    const user = await this.usersRepository.findOne({
      where: { id },
      select: { id: true, role: true, nama: true },
    });

    if (!user) {
      throw new NotFoundException('Pengguna tidak ditemukan');
    }

    if (
      actor.role !== 'super_admin' &&
      (user.role === 'admin' || user.role === 'super_admin')
    ) {
      throw new ForbiddenException(
        'Hanya Super Admin yang dapat menghapus akun admin',
      );
    }

    try {
      await this.dataSource.transaction(async (manager) => {
        await manager.delete(PetaniVerifikasi, { user_id: id });
        await manager.delete(Admin, { user_id: id });
        await manager.delete(SuperAdmin, { user_id: id });
        await manager.delete(Users, { id });
      });

      return {
        message: `Akun ${user.nama} berhasil dihapus`,
        deleted_id: id,
      };
    } catch (error) {
      if (getPgErrorCode(error) === '23503') {
        throw new ConflictException(
          'Akun tidak dapat dihapus karena masih terhubung dengan data transaksi/verifikasi lain. Silakan ubah status akun menjadi Nonaktif atau Ditangguhkan.',
        );
      }
      throw error;
    }
  }

  async updateUserStatus(
    id: string,
    status: AllowedUserStatus,
    actor: ActorContext,
  ) {
    assertNumericId(id, 'ID pengguna');

    if (String(actor.sub) === String(id)) {
      throw new BadRequestException(
        'Tidak dapat mengubah status akun Anda sendiri',
      );
    }

    const user = await this.usersRepository.findOne({
      where: { id },
      select: {
        id: true,
        nama: true,
        email: true,
        no_hp: true,
        role: true,
        status: true,
        status_verifikasi: true,
        credit_score: true,
        rating_avg: true,
        rating_count: true,
        created_at: true,
        updated_at: true,
      },
    });

    if (!user) {
      throw new NotFoundException('Pengguna tidak ditemukan');
    }

    if (
      actor.role !== 'super_admin' &&
      (user.role === 'admin' || user.role === 'super_admin')
    ) {
      throw new ForbiddenException(
        'Hanya Super Admin yang dapat mengubah status akun admin',
      );
    }

    user.status = status;
    const updated = await this.usersRepository.save(user);

    return {
      message: 'Status pengguna berhasil diperbarui',
      data: this.toSafeUser(updated),
    };
  }

  async getAdmins() {
    const users = await this.usersRepository.find({
      where: { role: In(['admin', 'super_admin']) },
      select: {
        id: true,
        nama: true,
        email: true,
        no_hp: true,
        role: true,
        status: true,
        created_at: true,
      },
      order: { id: 'ASC' },
    });

    const userIds = users.map((u) => u.id);
    const adminRows =
      userIds.length > 0
        ? await this.adminRepository.find({
            where: { user_id: In(userIds) },
          })
        : [];
    const superAdminRows =
      userIds.length > 0
        ? await this.superAdminRepository.find({
            where: { user_id: In(userIds) },
          })
        : [];

    const adminMap = new Map(adminRows.map((a) => [String(a.user_id), a]));
    const superMap = new Map(superAdminRows.map((s) => [String(s.user_id), s]));

    return {
      data: users.map((u) => {
        const ad = adminMap.get(String(u.id));
        const sa = superMap.get(String(u.id));
        return {
          id: u.id,
          nama: u.nama,
          email: u.email,
          no_hp: u.no_hp,
          role: u.role,
          status: u.status,
          jabatan: ad?.jabatan ?? sa?.jabatan ?? null,
          wilayah_tugas: ad?.wilayah_tugas ?? null,
          keterangan: ad?.keterangan ?? sa?.keterangan ?? null,
          created_at: u.created_at,
        };
      }),
    };
  }

  async createAdmin(dto: CreateAdminDto, actor: ActorContext) {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const existing = await this.usersRepository
      .createQueryBuilder('user')
      .where('LOWER(user.email) = LOWER(:email)', { email: normalizedEmail })
      .getOne();

    if (existing) {
      throw new ConflictException('Email sudah terdaftar');
    }

    const passwordHash = await bcrypt.hash(dto.password, 10);

    try {
      const result = await this.dataSource.transaction(async (manager) => {
        const userEntity = manager.create(Users, {
          nama: dto.nama.trim(),
          email: normalizedEmail,
          password_hash: passwordHash,
          no_hp: dto.no_hp?.trim() || null,
          role: dto.role,
          status: 'active',
          status_verifikasi: 'terverifikasi',
          provider: 'local',
        });

        const saved = await manager.save(Users, userEntity);

        let jabatan: string | null = null;
        let wilayah_tugas: string | null = null;
        let keterangan: string | null = null;

        if (dto.role === 'super_admin') {
          const sa = await manager.save(
            SuperAdmin,
            manager.create(SuperAdmin, {
              user_id: saved.id,
              jabatan: dto.jabatan?.trim() || 'Super Administrator',
              keterangan: dto.keterangan?.trim() || null,
            }),
          );
          jabatan = sa.jabatan;
          keterangan = sa.keterangan;
        } else {
          const ad = await manager.save(
            Admin,
            manager.create(Admin, {
              user_id: saved.id,
              created_by: actor.sub,
              jabatan: dto.jabatan?.trim() || 'Admin Operasional',
              wilayah_tugas: dto.wilayah_tugas?.trim() || null,
              keterangan: dto.keterangan?.trim() || null,
            }),
          );
          jabatan = ad.jabatan;
          wilayah_tugas = ad.wilayah_tugas;
          keterangan = ad.keterangan;
        }

        return {
          id: saved.id,
          nama: saved.nama,
          email: saved.email,
          no_hp: saved.no_hp,
          role: saved.role,
          status: saved.status,
          jabatan,
          wilayah_tugas,
          keterangan,
          created_at: saved.created_at,
        };
      });

      return {
        message: 'Akun admin berhasil ditambahkan',
        data: result,
      };
    } catch (error) {
      if (getPgErrorCode(error) === '23505') {
        throw new ConflictException('Email sudah terdaftar');
      }
      throw error;
    }
  }

  async updateAdmin(id: string, dto: UpdateAdminDto, actor: ActorContext) {
    assertNumericId(id, 'ID admin');

    const user = await this.usersRepository.findOne({
      where: { id, role: In(['admin', 'super_admin']) },
      select: {
        id: true,
        nama: true,
        email: true,
        no_hp: true,
        role: true,
        status: true,
        created_at: true,
      },
    });

    if (!user) {
      throw new NotFoundException('Akun admin tidak ditemukan');
    }

    if (
      String(actor.sub) === String(id) &&
      dto.status &&
      dto.status !== 'active'
    ) {
      throw new BadRequestException(
        'Tidak dapat menonaktifkan akun Anda sendiri',
      );
    }

    if (dto.email !== undefined) {
      const normalizedEmail = dto.email.trim().toLowerCase();
      if (normalizedEmail !== user.email.toLowerCase()) {
        const duplicate = await this.usersRepository
          .createQueryBuilder('u')
          .where('LOWER(u.email) = LOWER(:email)', { email: normalizedEmail })
          .andWhere('u.id <> :id', { id: user.id })
          .getOne();

        if (duplicate) {
          throw new ConflictException('Email sudah digunakan akun lain');
        }
      }
      user.email = normalizedEmail;
    }

    if (dto.nama !== undefined) user.nama = dto.nama.trim();
    if (dto.no_hp !== undefined) user.no_hp = dto.no_hp?.trim() || null;
    if (dto.status !== undefined) user.status = dto.status;

    const newPasswordHash = dto.password
      ? await bcrypt.hash(dto.password, 10)
      : undefined;

    try {
      const result = await this.dataSource.transaction(async (manager) => {
        if (newPasswordHash) {
          await manager.update(Users, { id: user.id }, {
            password_hash: newPasswordHash,
          });
        }

        const saved = await manager.save(Users, user);

        let jabatan: string | null = null;
        let wilayah_tugas: string | null = null;
        let keterangan: string | null = null;

        if (saved.role === 'super_admin') {
          let sa = await manager.findOne(SuperAdmin, {
            where: { user_id: saved.id },
          });
          if (!sa) {
            sa = manager.create(SuperAdmin, {
              user_id: saved.id,
              jabatan: 'Super Administrator',
            });
          }
          if (dto.jabatan !== undefined) {
            sa.jabatan = dto.jabatan?.trim() || null;
          }
          if (dto.keterangan !== undefined) {
            sa.keterangan = dto.keterangan?.trim() || null;
          }
          sa = await manager.save(SuperAdmin, sa);
          jabatan = sa.jabatan;
          keterangan = sa.keterangan;
        } else {
          let ad = await manager.findOne(Admin, {
            where: { user_id: saved.id },
          });
          if (!ad) {
            ad = manager.create(Admin, {
              user_id: saved.id,
              created_by: actor.sub,
              jabatan: 'Admin Operasional',
            });
          }
          if (dto.jabatan !== undefined) {
            ad.jabatan = dto.jabatan?.trim() || null;
          }
          if (dto.wilayah_tugas !== undefined) {
            ad.wilayah_tugas = dto.wilayah_tugas?.trim() || null;
          }
          if (dto.keterangan !== undefined) {
            ad.keterangan = dto.keterangan?.trim() || null;
          }
          ad = await manager.save(Admin, ad);
          jabatan = ad.jabatan;
          wilayah_tugas = ad.wilayah_tugas;
          keterangan = ad.keterangan;
        }

        return {
          id: saved.id,
          nama: saved.nama,
          email: saved.email,
          no_hp: saved.no_hp,
          role: saved.role,
          status: saved.status,
          jabatan,
          wilayah_tugas,
          keterangan,
          created_at: saved.created_at,
        };
      });

      return {
        message: 'Data admin berhasil diperbarui',
        data: result,
      };
    } catch (error) {
      if (getPgErrorCode(error) === '23505') {
        throw new ConflictException('Email sudah digunakan akun lain');
      }
      throw error;
    }
  }

  async deleteAdmin(id: string, actor: ActorContext) {
    assertNumericId(id, 'ID admin');

    if (String(actor.sub) === String(id)) {
      throw new BadRequestException('Tidak dapat menghapus akun Anda sendiri');
    }

    const user = await this.usersRepository.findOne({
      where: { id, role: In(['admin', 'super_admin']) },
      select: { id: true, nama: true },
    });

    if (!user) {
      throw new NotFoundException('Akun admin tidak ditemukan');
    }

    try {
      await this.dataSource.transaction(async (manager) => {
        await manager.delete(Admin, { user_id: id });
        await manager.delete(SuperAdmin, { user_id: id });
        await manager.delete(Users, { id });
      });

      return {
        message: `Akun admin ${user.nama} berhasil dihapus`,
        deleted_id: id,
      };
    } catch (error) {
      if (getPgErrorCode(error) === '23503') {
        throw new ConflictException(
          'Akun admin tidak dapat dihapus karena tercatat pada riwayat verifikasi atau data lain. Silakan ubah statusnya menjadi Nonaktif.',
        );
      }
      throw error;
    }
  }

  private toSafeUser(u: Users) {
    return {
      id: u.id,
      nama: u.nama,
      email: u.email,
      no_hp: u.no_hp,
      role: u.role,
      status: u.status,
      status_verifikasi: u.status_verifikasi,
      foto_profil: u.foto_profil ?? null,
      provider: u.provider,
      credit_score: u.credit_score,
      rating_avg: u.rating_avg,
      rating_count: u.rating_count,
      created_at: u.created_at,
      updated_at: u.updated_at,
    };
  }

  private async safeTableCount(
    tableName: 'lelang' | 'investasi',
  ): Promise<number | null> {
    try {
      const result = await this.dataSource.query(
        `SELECT COUNT(*)::int AS total FROM "public"."${tableName}"`,
      );
      const total = Number(result?.[0]?.total);
      return Number.isFinite(total) ? total : null;
    } catch {
      return null;
    }
  }
}
