import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { extname, join, relative } from 'node:path';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { PembeliVerifikasiService } from './pembeli-verifikasi.service.js';
import { CreatePembeliVerifikasiDto } from './dto/create-pembeli-verifikasi.dto.js';
import { UpdatePembeliVerifikasiDto } from './dto/update-pembeli-verifikasi.dto.js';
import { VerifikasiPembeliDto } from './dto/verifikasi-pembeli.dto.js';

const ALLOWED_MIME_TYPES: Record<string, string[]> = {
  ktp: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
  npwp: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
  selfie: ['image/jpeg', 'image/png', 'image/webp'],
  surat_usaha: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
};

const EXT_MIME_MAP: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
};

interface RequestWithUser {
  user: {
    sub: string;
    role: string;
  };
}

@Controller('pembeli-verifikasi')
@UseGuards(JwtAuthGuard, RolesGuard)
export class PembeliVerifikasiController {
  constructor(
    private readonly pembeliVerifikasiService: PembeliVerifikasiService,
  ) {}

  @Get()
  @Roles('admin', 'super_admin')
  findAll() {
    return this.pembeliVerifikasiService.findAll();
  }

  @Get('menunggu')
  @Roles('admin', 'super_admin')
  findPending() {
    return this.pembeliVerifikasiService.findPending();
  }

  @Get('me')
  @Roles('guest', 'pembeli_investor')
  findMine(@Req() req: RequestWithUser) {
    return this.pembeliVerifikasiService.findByUserId(String(req.user.sub));
  }

  @Get(':id')
  @Roles('admin', 'super_admin')
  findOne(@Param('id') id: string) {
    return this.pembeliVerifikasiService.findOne(id);
  }

  @Post()
  @Roles('guest', 'pembeli_investor')
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'ktp', maxCount: 1 },
        { name: 'npwp', maxCount: 1 },
        { name: 'selfie', maxCount: 1 },
        { name: 'surat_usaha', maxCount: 1 },
      ],
      {
        storage: diskStorage({
          destination: (_req, file, callback) => {
            if (!Object.hasOwn(ALLOWED_MIME_TYPES, file.fieldname)) {
              return callback(
                new BadRequestException('Field berkas tidak valid.'),
                '',
              );
            }
            const folder = join(
              process.cwd(),
              'storage',
              'verifikasi-pembeli',
              file.fieldname,
            );
            mkdirSync(folder, { recursive: true });
            callback(null, folder);
          },
          filename: (_req, file, callback) => {
            const extension = extname(file.originalname).toLowerCase();
            if (!Object.hasOwn(EXT_MIME_MAP, extension)) {
              return callback(
                new BadRequestException('Ekstensi berkas tidak diizinkan.'),
                '',
              );
            }
            callback(null, `${randomUUID()}${extension}`);
          },
        }),
        limits: {
          fileSize: 5 * 1024 * 1024,
          files: 4,
        },
        fileFilter: (_req, file, callback) => {
          const allowed = ALLOWED_MIME_TYPES[file.fieldname];
          const ext = extname(file.originalname).toLowerCase();
          const effectiveMime =
            file.mimetype === 'application/octet-stream' && EXT_MIME_MAP[ext]
              ? EXT_MIME_MAP[ext]
              : file.mimetype;

          if (!allowed || !allowed.includes(effectiveMime)) {
            return callback(
              new BadRequestException(
                `Format file ${file.fieldname} tidak diizinkan.`,
              ),
              false,
            );
          }
          callback(null, true);
        },
      },
    ),
  )
  create(
    @Req() req: RequestWithUser,
    @Body() data: CreatePembeliVerifikasiDto,
    @UploadedFiles()
    files: {
      ktp?: Express.Multer.File[];
      npwp?: Express.Multer.File[];
      selfie?: Express.Multer.File[];
      surat_usaha?: Express.Multer.File[];
    },
  ) {
    if (!files?.ktp?.[0] || !files?.npwp?.[0] || !files?.selfie?.[0]) {
      throw new BadRequestException(
        'Dokumen KTP, NPWP, dan selfie wajib diunggah.',
      );
    }

    return this.pembeliVerifikasiService.create(String(req.user.sub), data, {
      ktp_file_path: relative(process.cwd(), files.ktp[0].path),
      npwp_file_path: relative(process.cwd(), files.npwp[0].path),
      selfie_file_path: relative(process.cwd(), files.selfie[0].path),
      surat_usaha_file_path: files.surat_usaha?.[0]
        ? relative(process.cwd(), files.surat_usaha[0].path)
        : null,
    });
  }

  @Patch(':id/setujui')
  @Roles('admin', 'super_admin')
  setujui(
    @Param('id') id: string,
    @Req() req: RequestWithUser,
    @Body() data: VerifikasiPembeliDto,
  ) {
    return this.pembeliVerifikasiService.prosesVerifikasi(
      id,
      String(req.user.sub),
      'terverifikasi',
      data.catatan,
    );
  }

  @Patch(':id/tolak')
  @Roles('admin', 'super_admin')
  tolak(
    @Param('id') id: string,
    @Req() req: RequestWithUser,
    @Body() data: VerifikasiPembeliDto,
  ) {
    return this.pembeliVerifikasiService.prosesVerifikasi(
      id,
      String(req.user.sub),
      'ditolak',
      data.catatan,
    );
  }

  @Patch(':id')
  @Roles('admin', 'super_admin')
  updateByAdmin(
    @Param('id') id: string,
    @Req() req: RequestWithUser,
    @Body() data: UpdatePembeliVerifikasiDto,
  ) {
    return this.pembeliVerifikasiService.updateByAdmin(
      id,
      String(req.user.sub),
      data,
    );
  }

  @Delete(':id')
  @Roles('admin', 'super_admin')
  removeByAdmin(@Param('id') id: string) {
    return this.pembeliVerifikasiService.removeByAdmin(id);
  }
}
