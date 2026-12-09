import { Injectable, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createHmac } from 'node:crypto';
import { Model } from 'mongoose';
import {
  OrderTrackingRateLimit,
  OrderTrackingRateLimitDocument,
} from '@poster-parlor-api/models';
import { AppConfigService } from '@poster-parlor-api/config';

@Injectable()
export class OrderTrackingRateLimitService implements OnModuleInit {
  private readonly fingerprintKey: Buffer;

  constructor(
    @InjectModel(OrderTrackingRateLimit.name)
    private readonly rateLimitModel: Model<OrderTrackingRateLimitDocument>,
    config: AppConfigService,
  ) {
    this.fingerprintKey = createHmac(
      'sha256',
      config.authConfig.jwtRefreshTokenSecret,
    )
      .update('poster-parlor:order-tracking-rate-limit:v1')
      .digest();
  }

  async onModuleInit(): Promise<void> {
    await this.rateLimitModel.collection.createIndex(
      { expiresAt: 1 },
      { expireAfterSeconds: 0, name: 'order_tracking_rate_limit_expiry' },
    );
  }

  async consume(
    ipAddress: string,
    action: 'request-otp' | 'verify-otp',
    limit: number,
    windowMs: number,
  ): Promise<boolean> {
    const fingerprint = createHmac('sha256', this.fingerprintKey)
      .update(`${action}:${ipAddress.trim() || 'unknown'}`)
      .digest('hex');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + windowMs);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const current = await this.rateLimitModel
        .findById(fingerprint)
        .exec();

      if (!current) {
        try {
          await this.rateLimitModel.create({
            _id: fingerprint,
            count: 1,
            windowStartedAt: now,
            expiresAt,
          });
          return true;
        } catch (error) {
          if (!this.isDuplicateKeyError(error)) {
            throw error;
          }
          continue;
        }
      }

      if (current.expiresAt <= now) {
        const reset = await this.rateLimitModel
          .findOneAndUpdate(
            {
              _id: fingerprint,
              count: current.count,
              expiresAt: current.expiresAt,
            },
            {
              $set: { count: 1, windowStartedAt: now, expiresAt },
            },
            { returnDocument: 'after' },
          )
          .exec();
        if (reset) {
          return true;
        }
        continue;
      }

      if (current.count >= limit) {
        return false;
      }

      const incremented = await this.rateLimitModel
        .findOneAndUpdate(
          {
            _id: fingerprint,
            count: current.count,
            expiresAt: current.expiresAt,
          },
          { $inc: { count: 1 } },
          { returnDocument: 'after' },
        )
        .exec();
      if (incremented) {
        return true;
      }
    }

    return false;
  }

  private isDuplicateKeyError(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 11000
    );
  }
}
