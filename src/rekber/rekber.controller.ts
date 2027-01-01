import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { extname, join, relative } from 'node:path';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { RekberService } from './rekber.service.js';
import { BatalRekberDto } from './dto/batal-rekber.dto.js';
import { KirimRekberDto } from './dto/kirim-rekber.dto.js';
import { VerifikasiRekberDto } from './dto/verifikasi-rekber.dto.js';

const ALLOWED_BUKTI_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
];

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

@Controller('rekber')
@UseGuards(JwtAuthGuard, RolesGuard)
export class RekberController {
  constructor(private readonly rekberService: RekberService) {}

  @Post('lelang/:lelangId')
  @HttpCode(HttpStatus.CREATED)
  createFromLelang(
    @Param('lelangId') lelangId: string,
    @Req() req: RequestWithUser,
  ) {
    return this.rekberService.createFromLelang(
      lelangId,
      String(req.user.sub),
      req.user.role,
    );
  }

  @Get()
  @Roles('admin', 'super_admin')
  findAll(@Query('status') status?: string) {
    return this.rekberService.findAll(status);
  }

  @Get('mine')
  findMine(@Req() req: RequestWithUser) {
    return this.rekberService.findMine(String(req.user.sub));
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Req() req: RequestWithUser) {
    return this.rekberService.findOne(
      id,
      String(req.user.sub),
      req.user.role,
    );
  }

  @Post(':id/bukti-transfer')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: (_req, _file, callback) => {
          const folder = join(process.cwd(), 'storage', 'rekber', 'bukti');
          mkdirSync(folder, { recursive: true });
          callback(null, folder);
        },
        filename: (_req, file, callback) => {
          const extension = extname(file.originalname).toLowerCase();
          if (!Object.hasOwn(EXT_MIME_MAP, extension)) {
            return callback(
              new BadRequestException('Ekstensi file bukti transfer tidak diizinkan.'),
              '',
            );
          }
          callback(null, `${randomUUID()}${extension}`);
        },
      }),
      limits: { fileSize: 5 * 1024 * 1024 },
      fileFilter: (_req, file, callback) => {
        const ext = extname(file.originalname).toLowerCase();
        const effectiveMime =
          file.mimetype === 'application/octet-stream' && EXT_MIME_MAP[ext]
            ? EXT_MIME_MAP[ext]
            : file.mimetype;

        if (!ALLOWED_BUKTI_MIMES.includes(effectiveMime)) {
          return callback(
            new BadRequestException(
              'Format bukti transfer harus JPG, PNG, WebP, atau PDF.',
            ),
            false,
          );
        }
        callback(null, true);
      },
    }),
  )
  uploadBukti(
    @Param('id') id: string,
    @Req() req: RequestWithUser,
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    if (!file) {
      throw new BadRequestException('File bukti transfer wajib diunggah.');
    }
    const filePath = relative(process.cwd(), file.path);
    return this.rekberService.uploadBuktiTransfer(
      id,
      String(req.user.sub),
      filePath,
    );
  }

  @Patch(':id/verifikasi')
  @Roles('admin', 'super_admin')
  verifikasi(
    @Param('id') id: string,
    @Req() req: RequestWithUser,
    @Body() dto: VerifikasiRekberDto,
  ) {
    return this.rekberService.verifikasiPembayaran(
      id,
      String(req.user.sub),
      dto,
    );
  }

  @Patch(':id/kirim')
  @Roles('petani')
  kirim(
    @Param('id') id: string,
    @Req() req: RequestWithUser,
    @Body() dto: KirimRekberDto,
  ) {
    return this.rekberService.tandaiDikirim(id, String(req.user.sub), dto);
  }

  @Patch(':id/terima')
  terima(@Param('id') id: string, @Req() req: RequestWithUser) {
    return this.rekberService.konfirmasiDiterima(id, String(req.user.sub));
  }

  @Patch(':id/settle')
  @Roles('admin', 'super_admin')
  settle(@Param('id') id: string, @Req() req: RequestWithUser) {
    return this.rekberService.settle(id, String(req.user.sub));
  }

  @Patch(':id/batal')
  @Roles('admin', 'super_admin')
  batal(
    @Param('id') id: string,
    @Req() req: RequestWithUser,
    @Body() dto: BatalRekberDto,
  ) {
    return this.rekberService.batalkan(id, String(req.user.sub), dto);
  }
}
