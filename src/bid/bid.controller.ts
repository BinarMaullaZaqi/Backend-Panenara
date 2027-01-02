import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { BidService } from './bid.service.js';
import { CreateBidDto } from './dto/create-bid.dto.js';

interface RequestWithUser {
  user?: { sub?: number | string; role?: string };
}

@Controller('bid')
export class BidController {
  constructor(private readonly bidService: BidService) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('pembeli_investor')
  @HttpCode(HttpStatus.CREATED)
  place(@Req() req: RequestWithUser, @Body() dto: CreateBidDto) {
    const bidderId = String(req.user?.sub ?? '');
    return this.bidService.placeBid(bidderId, dto);
  }

  @Get('lelang/:lelangId')
  findByLelang(@Param('lelangId') lelangId: string) {
    return this.bidService.findByLelang(lelangId);
  }

  @Get('lelang/:lelangId/highest')
  getHighestBid(@Param('lelangId') lelangId: string) {
    return this.bidService.getHighestBid(lelangId);
  }
}
