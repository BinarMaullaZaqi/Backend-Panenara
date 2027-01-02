import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';

import { Bid } from '../database/entities/bid.entity.js';
import { Lelang } from '../database/entities/lelang.entity.js';
import { Users } from '../database/entities/users.entity.js';
import { BidEventsService } from './bid-events.service.js';
import { CreateBidDto } from './dto/create-bid.dto.js';

const PUBLIC_BIDDER_SELECT = {
  id: true,
  nama: true,
  foto_profil: true,
  rating_avg: true,
  rating_count: true,
  credit_score: true,
} as const;

@Injectable()
export class BidService {
  constructor(
    @InjectRepository(Bid)
    private readonly bidRepo: Repository<Bid>,
    @InjectRepository(Users)
    private readonly usersRepo: Repository<Users>,
    private readonly dataSource: DataSource,
    private readonly bidEvents?: BidEventsService,
  ) {}

  async placeBid(bidderId: string, dto: CreateBidDto) {
    const bidder = await this.usersRepo.findOne({ where: { id: bidderId } });
    if (!bidder) {
      throw new NotFoundException('Bidder tidak ditemukan.');
    }
    if (bidder.status !== 'active') {
      throw new ForbiddenException('Akun Anda tidak aktif untuk melakukan bid.');
    }
    if (bidder.role !== 'pembeli_investor') {
      throw new ForbiddenException(
        'Hanya pembeli/investor terverifikasi yang dapat melakukan bid.',
      );
    }

    const result = await this.dataSource.transaction(async (manager) => {
      const lelang = await manager
        .getRepository(Lelang)
        .createQueryBuilder('lelang')
        .innerJoinAndSelect('lelang.petani', 'petani')
        .setLock('pessimistic_write')
        .where('lelang.id = :id', { id: dto.lelang_id })
        .getOne();

      if (!lelang) {
        throw new NotFoundException('Lelang tidak ditemukan.');
      }

      if (lelang.status !== 'ACTIVE') {
        throw new BadRequestException('Lelang tidak aktif.');
      }

      if (lelang.petani?.id === bidderId) {
        throw new BadRequestException(
          'Petani tidak dapat menawar lelang miliknya sendiri.',
        );
      }

      const expiresAt = new Date(
        lelang.created_at.getTime() + lelang.durasi_jam * 3_600_000,
      );
      if (Date.now() > expiresAt.getTime()) {
        throw new BadRequestException('Waktu lelang sudah berakhir.');
      }

      const highestExisting = await manager.findOne(Bid, {
        where: { lelang: { id: lelang.id } },
        order: { nominal: 'DESC' },
      });

      const nominal = Number(dto.nominal);
      if (highestExisting) {
        const currentHighest = Number(highestExisting.nominal);
        if (nominal <= currentHighest) {
          throw new BadRequestException(
            `Bid harus lebih tinggi dari ${currentHighest}. Bid Anda: ${nominal}`,
          );
        }
      } else {
        const hargaAwal = Number(lelang.harga_awal);
        if (nominal < hargaAwal) {
          throw new BadRequestException(
            `Bid pertama minimal sebesar harga awal (${hargaAwal}). Bid Anda: ${nominal}`,
          );
        }
      }

      const bid = manager.create(Bid, {
        lelang: { id: dto.lelang_id } as Lelang,
        bidder: { id: bidderId } as Users,
        nominal,
      });

      const saved = await manager.save(Bid, bid);
      return {
        id: saved.id,
        lelang_id: dto.lelang_id,
        bidder_id: bidderId,
        nominal: saved.nominal,
        highest_bid_now: nominal,
        created_at: saved.created_at,
      };
    });

    this.bidEvents?.emitBidUpdated({
      lelang_id: result.lelang_id,
      bid_id: result.id,
      bidder_id: result.bidder_id,
      nominal: Number(result.nominal),
      highest_bid_now: result.highest_bid_now,
      created_at: result.created_at,
    });

    return result;
  }

  async findByLelang(lelangId: string) {
    return this.bidRepo.find({
      where: { lelang: { id: lelangId } },
      relations: { bidder: true },
      select: {
        bidder: PUBLIC_BIDDER_SELECT,
      },
      order: { nominal: 'DESC', created_at: 'DESC' },
    });
  }

  async getHighestBid(lelangId: string) {
    const bid = await this.bidRepo.findOne({
      where: { lelang: { id: lelangId } },
      relations: { bidder: true },
      select: {
        bidder: PUBLIC_BIDDER_SELECT,
      },
      order: { nominal: 'DESC' },
    });
    return bid ?? null;
  }
}
