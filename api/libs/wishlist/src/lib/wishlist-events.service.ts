import {
  Injectable,
  Logger,
  MessageEvent,
  OnModuleDestroy,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Poster, PosterDocument } from '@poster-parlor-api/models';
import { Model } from 'mongoose';
import { interval, map, merge, Observable, Subject } from 'rxjs';

const catalogFields =
  '_id title imageUrl images description category material dimensions tags isAvailable isPublished stock price createdAt updatedAt';

@Injectable()
export class WishlistEventsService implements OnModuleDestroy {
  private readonly logger = new Logger(WishlistEventsService.name);
  private readonly catalogUpdates = new Subject<void>();
  private pollTimer?: ReturnType<typeof setInterval>;
  private lastFingerprint?: string;
  private isCheckingCatalog = false;
  private activeStreams = 0;
  private lastErrorLoggedAt = 0;

  constructor(
    @InjectModel(Poster.name)
    private readonly posterModel: Model<PosterDocument>,
  ) {}

  onModuleDestroy(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
    }
    this.catalogUpdates.complete();
  }

  stream(): Observable<MessageEvent> {
    return new Observable((subscriber) => {
      const updates = this.catalogUpdates.pipe(
        map(() => ({ data: { type: 'catalog-updated' } })),
      );
      const heartbeats = interval(20_000).pipe(
        map(() => ({ data: { type: 'heartbeat' } })),
      );
      const stream = merge(updates, heartbeats).subscribe(subscriber);

      this.activeStreams += 1;
      if (this.activeStreams === 1) {
        void this.checkCatalog();
        this.pollTimer = setInterval(() => {
          void this.checkCatalog();
        }, 3_000);
      }

      return () => {
        stream.unsubscribe();
        this.activeStreams = Math.max(0, this.activeStreams - 1);
        if (this.activeStreams === 0 && this.pollTimer) {
          clearInterval(this.pollTimer);
          this.pollTimer = undefined;
        }
      };
    });
  }

  private async checkCatalog(): Promise<void> {
    if (this.isCheckingCatalog) {
      return;
    }

    this.isCheckingCatalog = true;
    try {
      const posters = await this.posterModel
        .find({})
        .select(catalogFields)
        .sort({ _id: 1 })
        .lean()
        .exec();
      const fingerprint = JSON.stringify(posters);

      if (this.lastFingerprint !== undefined && fingerprint !== this.lastFingerprint) {
        this.catalogUpdates.next();
      }
      this.lastFingerprint = fingerprint;
    } catch (error) {
      const now = Date.now();
      if (now - this.lastErrorLoggedAt >= 30_000) {
        this.lastErrorLoggedAt = now;
        this.logger.error(
          'Could not check the poster catalog for wishlist updates',
          error instanceof Error ? error.stack : String(error),
        );
      }
    } finally {
      this.isCheckingCatalog = false;
    }
  }
}
