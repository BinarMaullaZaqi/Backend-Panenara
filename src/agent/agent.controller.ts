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

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import type { UploadedImageFile } from '../ai/ai.service.js';
import { AgentService } from './agent.service.js';
import { AgentLotDto } from './dto/agent-lot.dto.js';
import { AgentRabDto } from './dto/agent-rab.dto.js';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

interface RequestWithUser {
  user?: { sub?: number | string; role?: string };
}

@Controller('agent')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('petani')
export class AgentController {
  constructor(private readonly agentService: AgentService) {}

  @Post('lot')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_UPLOAD_BYTES },
    }),
  )
  assistLot(
    @Req() req: RequestWithUser,
    @Body() dto: AgentLotDto,
    @UploadedFile() file: UploadedImageFile | undefined,
  ) {
    const petaniId = String(req.user?.sub ?? '');
    return this.agentService.runLotAgent(petaniId, dto, file);
  }

  @Get('lot-drafts')
  findMyLotDrafts(@Req() req: RequestWithUser) {
    const petaniId = String(req.user?.sub ?? '');
    return this.agentService.findMyLotDrafts(petaniId);
  }

  @Post('lot-drafts/:id/publish')
  @HttpCode(HttpStatus.CREATED)
  publishLotDraft(@Param('id') id: string, @Req() req: RequestWithUser) {
    const petaniId = String(req.user?.sub ?? '');
    return this.agentService.publishLotDraft(id, petaniId);
  }

  @Post('rab')
  @HttpCode(HttpStatus.OK)
  assistRab(@Req() req: RequestWithUser, @Body() dto: AgentRabDto) {
    const petaniId = String(req.user?.sub ?? '');
    return this.agentService.runRabAgent(petaniId, dto);
  }
}
