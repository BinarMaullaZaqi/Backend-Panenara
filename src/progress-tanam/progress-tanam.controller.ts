import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';

import type { UploadedImageFile } from '../ai/ai.service.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { CreateProgressTanamDto } from './dto/create-progress-tanam.dto.js';
import { ProgressTanamService } from './progress-tanam.service.js';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

interface RequestWithUser {
  user?: { sub?: number | string; role?: string };
}

@Controller('progress-tanam')
export class ProgressTanamController {
  constructor(private readonly progressService: ProgressTanamService) {}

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
    @Body() dto: CreateProgressTanamDto,
    @UploadedFile() file: UploadedImageFile | undefined,
  ) {
    const petaniId = String(req.user?.sub ?? '');
    return this.progressService.create(petaniId, dto, file);
  }

  @Get('investasi/:investasiId')
  findByInvestasi(@Param('investasiId') investasiId: string) {
    return this.progressService.findByInvestasi(investasiId);
  }
}
