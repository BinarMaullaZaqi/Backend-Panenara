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
  UseGuards,
} from '@nestjs/common';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { InvestasiService } from './investasi.service.js';
import { CreateInvestasiDto } from './dto/create-investasi.dto.js';
import { UpdateInvestasiDto } from './dto/update-investasi.dto.js';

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

  @Get(':id')
  @UseGuards(OptionalJwtAuthGuard)
  findOne(@Param('id') id: string, @Req() req: RequestWithUser) {
    const requesterId =
      req.user?.sub !== undefined ? String(req.user.sub) : undefined;
    return this.investasiService.findOne(id, requesterId);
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
