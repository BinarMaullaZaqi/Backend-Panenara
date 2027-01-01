import {
  BadRequestException,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  WsException,
} from '@nestjs/websockets';
import type { Subscription } from 'rxjs';
import type { Server, Socket } from 'socket.io';

import { BidEventsService } from './bid-events.service.js';
import { BidService } from './bid.service.js';

interface JoinLelangPayload {
  lelang_id?: string;
}

interface PlaceBidPayload {
  lelang_id?: string;
  nominal?: number;
}

interface JwtPayload {
  sub?: string | number;
  role?: string;
}

@Injectable()
@WebSocketGateway({
  namespace: '/lelang',
  cors: {
    origin: true,
    credentials: true,
  },
})
export class BidGateway implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BidGateway.name);
  private subscription?: Subscription;

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly bidService: BidService,
    private readonly bidEvents: BidEventsService,
    private readonly jwtService: JwtService,
  ) {}

  onModuleInit(): void {
    this.subscription = this.bidEvents.bidUpdated$.subscribe((event) => {
      if (!this.server) return;
      this.server.to(`lelang:${event.lelang_id}`).emit('bid_updated', event);
    });
  }

  onModuleDestroy(): void {
    this.subscription?.unsubscribe();
  }

  private assertNumericLelangId(lelangId: unknown): string {
    const str = typeof lelangId === 'string' ? lelangId.trim() : '';
    if (!/^\d+$/.test(str)) {
      throw new WsException('ID lelang tidak valid.');
    }
    return str;
  }

  private extractToken(client: Socket): string | null {
    const authToken = client.handshake.auth?.token;
    if (typeof authToken === 'string' && authToken.trim()) {
      return authToken.replace(/^Bearer\s+/i, '').trim();
    }
    const header = client.handshake.headers?.authorization;
    if (typeof header === 'string' && header.startsWith('Bearer ')) {
      return header.slice(7).trim();
    }
    return null;
  }

  private async authenticateSocket(client: Socket): Promise<string> {
    const token = this.extractToken(client);
    if (!token) {
      throw new UnauthorizedException('Token autentikasi WebSocket tidak ditemukan.');
    }
    try {
      const payload = await this.jwtService.verifyAsync<JwtPayload>(token);
      if (!payload?.sub) {
        throw new UnauthorizedException('Token tidak memuat identitas pengguna.');
      }
      return String(payload.sub);
    } catch {
      throw new UnauthorizedException('Token tidak valid atau kedaluwarsa.');
    }
  }

  @SubscribeMessage('join_lelang')
  async handleJoinLelang(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: JoinLelangPayload,
  ) {
    const lelangId = this.assertNumericLelangId(payload?.lelang_id);
    await client.join(`lelang:${lelangId}`);
    return { event: 'joined_lelang', data: { lelang_id: lelangId } };
  }

  @SubscribeMessage('leave_lelang')
  async handleLeaveLelang(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: JoinLelangPayload,
  ) {
    const lelangId = this.assertNumericLelangId(payload?.lelang_id);
    await client.leave(`lelang:${lelangId}`);
    return { event: 'left_lelang', data: { lelang_id: lelangId } };
  }

  @SubscribeMessage('place_bid')
  async handlePlaceBid(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: PlaceBidPayload,
  ) {
    try {
      const bidderId = await this.authenticateSocket(client);
      const lelangId = this.assertNumericLelangId(payload?.lelang_id);
      const nominal = Number(payload?.nominal);

      if (!Number.isFinite(nominal) || nominal <= 0) {
        throw new BadRequestException('Nominal bid harus lebih dari 0.');
      }

      const result = await this.bidService.placeBid(bidderId, {
        lelang_id: lelangId,
        nominal,
      });

      return { ok: true, data: result };
    } catch (error) {
      const message =
        error instanceof WsException
          ? error.getError()
          : error instanceof Error
            ? error.message
            : 'Gagal menempatkan bid.';
      const logMessage =
        typeof message === 'string' ? message : JSON.stringify(message);
      this.logger.debug(`WebSocket place_bid ditolak: ${logMessage}`);
      throw new WsException(message);
    }
  }
}
