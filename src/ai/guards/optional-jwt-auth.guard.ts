import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

/**
 * Guard opsional untuk `POST /api/chat`.
 * - Jika header `Authorization` tidak dikirim -> diizinkan sebagai `guest`.
 * - Jika header `Authorization` dikirim -> wajib berupa Bearer JWT valid;
 *   token palsu atau kedaluwarsa tetap ditolak (401).
 */
@Injectable()
export class OptionalJwtAuthGuard implements CanActivate {
  constructor(private readonly jwtService: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<{
      headers: { authorization?: string };
      user?: Record<string, unknown>;
    }>();

    const authHeader = request.headers.authorization;
    if (!authHeader || authHeader.trim() === '') {
      request.user = undefined;
      return true;
    }

    if (!authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Format header Authorization tidak valid.');
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      throw new UnauthorizedException('Token tidak ditemukan.');
    }

    try {
      const payload = await this.jwtService.verifyAsync<Record<string, unknown>>(token);
      request.user = payload;
      return true;
    } catch {
      throw new UnauthorizedException('Token tidak valid atau kedaluwarsa.');
    }
  }
}
