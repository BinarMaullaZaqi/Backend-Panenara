import { Injectable } from '@nestjs/common';
import { Subject } from 'rxjs';

export interface BidUpdatedEvent {
  lelang_id: string;
  bid_id: string;
  bidder_id: string;
  nominal: number;
  highest_bid_now: number;
  created_at: Date;
}

@Injectable()
export class BidEventsService {
  private readonly bidUpdatedSubject = new Subject<BidUpdatedEvent>();

  readonly bidUpdated$ = this.bidUpdatedSubject.asObservable();

  emitBidUpdated(event: BidUpdatedEvent): void {
    this.bidUpdatedSubject.next(event);
  }
}
