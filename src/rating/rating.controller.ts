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
import { CreateRatingDto } from './dto/create-rating.dto.js';
import { RatingService } from './rating.service.js';

interface RequestWithUser {
  user?: { sub?: number | string };
}

@Controller('rating')
export class RatingController {
  constructor(private readonly ratingService: RatingService) {}

  @Post()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  create(@Req() req: RequestWithUser, @Body() dto: CreateRatingDto) {
    const reviewerId = String(req.user?.sub ?? '');
    return this.ratingService.createRating(reviewerId, dto);
  }

  @Get('user/:userId')
  findByUser(@Param('userId') userId: string) {
    return this.ratingService.findByUser(userId);
  }
}
