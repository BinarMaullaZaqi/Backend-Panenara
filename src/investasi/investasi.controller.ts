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
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';

import type { UploadedImageFile } from '../ai/ai.service.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { InvestasiService } from './investasi.service.js';
import { CreateInvestasiDto } from './dto/create-investasi.dto.js';
import { DanaiInvestasiDto } from './dto/danai-investasi.dto.js';
import { SettleInvestasiDto } from './dto/settle-investasi.dto.js';
import { UpdateInvestasiDto } from './dto/update-investasi.dto.js';
import { VerifikasiPendanaanDto } from './dto/verifikasi-pendanaan.dto.js';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

interface RequestWithUser {
  user?: { sub?: number | string; role?: string };
}

@Controller('investasi')
export class InvestasiController {
  constructor(private readonly investasiService: InvestasiService) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('petani')
  @HttpCode(HttpStatus.CREATED)
  create(@Req() req: RequestWithUser, @Body() dto: CreateInvestasiDto) {
    const petaniId = String(req.user?.sub ?? '');
    return this.investasiService.create(petaniId, dto);
  }

  @Get()
  findAll(@Query('status') status?: string) {
    return this.investasiService.findAll(status);
  }

  @Get('mine')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('petani')
  findMine(@Req() req: RequestWithUser) {
    const petaniId = String(req.user?.sub ?? '');
    return this.investasiService.findMine(petaniId);
  }

  @Get('pendanaan/mine')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('pembeli_investor')
  findMyPendanaan(@Req() req: RequestWithUser) {
    const investorId = String(req.user?.sub ?? '');
    return this.investasiService.findMyPendanaan(investorId);
  }

  @Get(':id')
  @UseGuards(OptionalJwtAuthGuard)
  findOne(@Param('id') id: string, @Req() req: RequestWithUser) {
    const requesterId =
      req.user?.sub !== undefined ? String(req.user.sub) : undefined;
    return this.investasiService.findOne(id, requesterId);
  }

  @Get(':id/pendanaan')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('petani', 'admin', 'super_admin')
  findPendanaan(@Param('id') id: string, @Req() req: RequestWithUser) {
    const requesterId = String(req.user?.sub ?? '');
    return this.investasiService.findPendanaanByInvestasi(
      id,
      requesterId,
      req.user?.role,
    );
  }

  @Post(':id/danai')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('pembeli_investor')
  @HttpCode(HttpStatus.CREATED)
  danai(
    @Param('id') id: string,
    @Req() req: RequestWithUser,
    @Body() dto: DanaiInvestasiDto,
  ) {
    const investorId = String(req.user?.sub ?? '');
    return this.investasiService.danai(id, investorId, dto);
  }

  @Patch('pendanaan/:pendanaanId/bukti-transfer')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('pembeli_investor')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_UPLOAD_BYTES },
    }),
  )
  uploadBuktiTransfer(
    @Param('pendanaanId') pendanaanId: string,
    @Req() req: RequestWithUser,
    @UploadedFile() file: UploadedImageFile | undefined,
  ) {
    const investorId = String(req.user?.sub ?? '');
    return this.investasiService.uploadBuktiTransferPendanaan(
      pendanaanId,
      investorId,
      file,
    );
  }

  @Patch('pendanaan/:pendanaanId/verifikasi')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin')
  verifikasiPendanaan(
    @Param('pendanaanId') pendanaanId: string,
    @Req() req: RequestWithUser,
    @Body() dto: VerifikasiPendanaanDto,
  ) {
    const adminId = String(req.user?.sub ?? '');
    return this.investasiService.verifikasiPendanaan(pendanaanId, adminId, dto);
  }

  @Post(':id/settle')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin', 'super_admin')
  settle(
    @Param('id') id: string,
    @Req() req: RequestWithUser,
    @Body() dto: SettleInvestasiDto,
  ) {
    const adminId = String(req.user?.sub ?? '');
    return this.investasiService.settleInvestasi(id, adminId, dto);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('petani')
  updateDraft(
    @Param('id') id: string,
    @Req() req: RequestWithUser,
    @Body() dto: UpdateInvestasiDto,
  ) {
    const petaniId = String(req.user?.sub ?? '');
    return this.investasiService.updateDraft(id, petaniId, dto);
  }

  @Patch(':id/publish')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('petani')
  publish(@Param('id') id: string, @Req() req: RequestWithUser) {
    const petaniId = String(req.user?.sub ?? '');
    return this.investasiService.publish(id, petaniId);
  }
}
