import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { OptionalJwtAuthGuard } from './guards/optional-jwt-auth.guard.js';
import { ChatRequestDto } from './dto/chat-request.dto.js';
import { AiService, type UploadedImageFile } from './ai.service.js';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

interface RequestWithUser {
  user?: {
    sub?: number | string;
    role?: string;
    email?: string;
  };
}

@Controller()
export class AiController {
  constructor(private readonly aiService: AiService) {}

  /**
   * Status kesehatan service AI Python dan model yang tersedia.
   * Endpoint akhir: `GET /api/ml/health`
   */
  @Get('ml/health')
  health() {
    return this.aiService.getHealth();
  }

  /**
   * Klasifikasi grade kualitas buah dari foto (multipart/form-data, field: `file`).
   * Wajib login JWT agar endpoint inference tidak disalahgunakan secara anonim.
   * Endpoint akhir: `POST /api/ml/classify-fruit`
   */
  @Post('ml/classify-fruit')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: {
        fileSize: MAX_UPLOAD_BYTES,
      },
    }),
  )
  classifyFruit(@UploadedFile() file: UploadedImageFile | undefined) {
    return this.aiService.classifyFruit(file);
  }

  /**
   * Chatbot RAG Bahasa Indonesia.
   * - Jika user mengirim Bearer JWT valid -> role diambil dari payload JWT terverifikasi.
   * - Jika user belum login (tanpa header Authorization) -> otomatis `guest`.
   * - Client TIDAK bisa menentukan role lewat request body.
   * Endpoint akhir: `POST /api/chat`
   */
  @Post('chat')
  @UseGuards(OptionalJwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  chat(@Body() dto: ChatRequestDto, @Req() req: RequestWithUser) {
    return this.aiService.chat(dto.question, req.user?.role);
  }
}
