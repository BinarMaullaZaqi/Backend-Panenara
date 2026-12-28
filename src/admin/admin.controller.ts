import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { AdminService } from './admin.service.js';
import { CreateAdminDto } from './dto/create-admin.dto.js';
import { UpdateAdminDto } from './dto/update-admin.dto.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { UpdateUserStatusDto } from './dto/update-user-status.dto.js';

interface AuthenticatedRequest {
  user: {
    sub: string;
    email: string;
    role: string;
  };
}

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin', 'super_admin')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get('dashboard')
  getDashboard() {
    return this.adminService.getDashboard();
  }

  @Get('profile')
  getProfile(@Req() req: AuthenticatedRequest) {
    return this.adminService.getAdminProfile(String(req.user.sub));
  }

  // ─── CRUD Pengguna ─────────────────────────────────────────────────────────

  @Get('users')
  getUsers(
    @Query('q') q?: string,
    @Query('role') role?: string,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.adminService.getUsers({
      q,
      role,
      status,
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
    });
  }

  @Get('users/:id')
  getUserById(@Param('id') id: string) {
    return this.adminService.getUserById(id);
  }

  @Post('users')
  createUser(
    @Body() body: CreateUserDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.adminService.createUser(body, {
      sub: String(req.user.sub),
      role: req.user.role,
    });
  }

  @Patch('users/:id')
  updateUser(
    @Param('id') id: string,
    @Body() body: UpdateUserDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.adminService.updateUser(id, body, {
      sub: String(req.user.sub),
      role: req.user.role,
    });
  }

  @Patch('users/:id/status')
  updateUserStatus(
    @Param('id') id: string,
    @Body() body: UpdateUserStatusDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.adminService.updateUserStatus(id, body.status, {
      sub: String(req.user.sub),
      role: req.user.role,
    });
  }

  @Delete('users/:id')
  deleteUser(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.adminService.deleteUser(id, {
      sub: String(req.user.sub),
      role: req.user.role,
    });
  }

  // ─── CRUD Admin (Khusus Super Admin) ───────────────────────────────────────

  @Get('admins')
  @Roles('super_admin')
  getAdmins() {
    return this.adminService.getAdmins();
  }

  @Post('admins')
  @Roles('super_admin')
  createAdmin(
    @Body() body: CreateAdminDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.adminService.createAdmin(body, {
      sub: String(req.user.sub),
      role: req.user.role,
    });
  }

  @Patch('admins/:id')
  @Roles('super_admin')
  updateAdmin(
    @Param('id') id: string,
    @Body() body: UpdateAdminDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.adminService.updateAdmin(id, body, {
      sub: String(req.user.sub),
      role: req.user.role,
    });
  }

  @Delete('admins/:id')
  @Roles('super_admin')
  deleteAdmin(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    return this.adminService.deleteAdmin(id, {
      sub: String(req.user.sub),
      role: req.user.role,
    });
  }
}
