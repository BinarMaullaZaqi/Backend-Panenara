import { createReadStream } from 'node:fs';
import {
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
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Response } from 'express';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import type { UploadedImageFile } from '../ai/ai.service.js';
import { LelangService } from './lelang.service.js';
import { CreateLelangDto } from './dto/create-lelang.dto.js';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

interface RequestWithUser {
  user?: { sub?: number | string; role?: string };
}

@Controller('lelang')
export class LelangController {
  constructor(private readonly lelangService: LelangService) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('petani')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_UPLOAD_BYTES },
    }),
  )
  create(
    @Req() req: RequestWithUser,
    @Body() dto: CreateLelangDto,
    @UploadedFile() file: UploadedImageFile | undefined,
  ) {
    const petaniId = String(req.user?.sub ?? '');
    return this.lelangService.createLelang(petaniId, dto, file);
  }

  @Get()
  findAll(@Query('status') status?: string) {
    return this.lelangService.findAll(status);
  }

  @Get('petani/:petaniId')
  findByPetani(@Param('petaniId') petaniId: string) {
    return this.lelangService.findByPetani(petaniId);
  }

  @Get(':id/foto')
  async getFoto(
    @Param('id') id: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const { absolutePath, contentType } =
      await this.lelangService.getFotoFileInfo(id);
    res.set({
      'Content-Type': contentType,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, max-age=3600',
    });
    return new StreamableFile(createReadStream(absolutePath));
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.lelangService.findOne(id);
  }

  @Patch(':id/close')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('petani', 'admin', 'super_admin')
  close(@Param('id') id: string, @Req() req: RequestWithUser) {
    const requesterId = String(req.user?.sub ?? '');
    return this.lelangService.closeLelang(id, requesterId, req.user?.role);
  }
}
