
import {
  Controller,
  Post,
  Get,
  Body,
  UseGuards,
  Request,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';

import { AuthService } from './auth.service.js';
import { RegisterDto } from './dto/register.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { GoogleAuthDto } from './dto/google-auth.dto.js';
import { JwtAuthGuard } from './guards/jwt-auth.guard.js';
import { Roles } from './decorators/roles.decorator.js';
import { RolesGuard } from './guards/roles.guard.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

@Get('admin-test')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin', 'super_admin')
adminTest() {
  return {
    message: 'Berhasil! Kamu memiliki akses admin PANENNARA.',
  };
}  

@Get('profile')
@UseGuards(JwtAuthGuard)
getProfile(@Request() req: { user: { sub: string } }) {
  return this.authService.getProfile(String(req.user.sub));
}

  @Post('register')
  register(@Body() data: RegisterDto) {
    return this.authService.register(data);
  }

  @Post('login')
  login(@Body() data: LoginDto) {
    return this.authService.login(data);
  }

  @Post('google')
  @HttpCode(HttpStatus.OK)
  googleAuth(@Body() data: GoogleAuthDto) {
    return this.authService.googleAuth(data);
  }
}
