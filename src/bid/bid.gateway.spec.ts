import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { JwtService } from '@nestjs/jwt';
import { WsException } from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';

import { BidEventsService } from './bid-events.service.js';
import { BidGateway } from './bid.gateway.js';
import type { BidService } from './bid.service.js';

describe('BidGateway', () => {
  let bidService: {
    placeBid: ReturnType<typeof vi.fn>;
  };
  let bidEvents: BidEventsService;
  let jwtService: {
    verifyAsync: ReturnType<typeof vi.fn>;
  };
  let gateway: BidGateway;
  let roomEmit: ReturnType<typeof vi.fn>;
  let serverTo: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    bidService = {
      placeBid: vi.fn(),
    };
    bidEvents = new BidEventsService();
    jwtService = {
      verifyAsync: vi.fn(),
    };
    gateway = new BidGateway(
      bidService as unknown as BidService,
      bidEvents,
      jwtService as unknown as JwtService,
    );

    roomEmit = vi.fn();
    serverTo = vi.fn(() => ({ emit: roomEmit }));
    gateway.server = { to: serverTo } as unknown as Server;
    gateway.onModuleInit();
  });

  afterEach(() => {
    gateway.onModuleDestroy();
  });

  it('joins and leaves lelang room', async () => {
    const joinSpy = vi.fn();
    const leaveSpy = vi.fn();
    const client = {
      join: joinSpy,
      leave: leaveSpy,
    } as unknown as Socket;

    const joined = await gateway.handleJoinLelang(client, { lelang_id: '15' });
    expect(joinSpy).toHaveBeenCalledWith('lelang:15');
    expect(joined.data.lelang_id).toBe('15');

    const left = await gateway.handleLeaveLelang(client, { lelang_id: '15' });
    expect(leaveSpy).toHaveBeenCalledWith('lelang:15');
    expect(left.data.lelang_id).toBe('15');
  });

  it('rejects place_bid when JWT token is missing', async () => {
    const client = {
      handshake: { auth: {}, headers: {} },
    } as unknown as Socket;

    await expect(
      gateway.handlePlaceBid(client, { lelang_id: '15', nominal: 100000 }),
    ).rejects.toThrow(WsException);
    expect(bidService.placeBid).not.toHaveBeenCalled();
  });

  it('authenticates JWT from handshake auth and places bid via BidService', async () => {
    jwtService.verifyAsync.mockResolvedValue({ sub: '22', role: 'pembeli_investor' });
    bidService.placeBid.mockResolvedValue({
      id: '99',
      lelang_id: '15',
      bidder_id: '22',
      nominal: 120000,
      highest_bid_now: 120000,
      created_at: new Date(),
    });

    const client = {
      handshake: { auth: { token: 'valid-jwt' }, headers: {} },
    } as unknown as Socket;

    const res = await gateway.handlePlaceBid(client, {
      lelang_id: '15',
      nominal: 120000,
    });

    expect(jwtService.verifyAsync).toHaveBeenCalledWith('valid-jwt');
    expect(bidService.placeBid).toHaveBeenCalledWith('22', {
      lelang_id: '15',
      nominal: 120000,
    });
    expect(res.ok).toBe(true);
  });

  it('broadcasts bid_updated to room lelang:<id> when BidEventsService emits', () => {
    const now = new Date();
    bidEvents.emitBidUpdated({
      lelang_id: '15',
      bid_id: '99',
      bidder_id: '22',
      nominal: 120000,
      highest_bid_now: 120000,
      created_at: now,
    });

    expect(serverTo).toHaveBeenCalledWith('lelang:15');
    expect(roomEmit).toHaveBeenCalledWith(
      'bid_updated',
      expect.objectContaining({
        lelang_id: '15',
        highest_bid_now: 120000,
      }),
    );
  });
});
