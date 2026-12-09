jest.mock('@poster-parlor-api/config', () => ({
  AppConfigService: class AppConfigService {},
}));

import type { Model } from 'mongoose';
import type { OrderTrackingRateLimitDocument } from '@poster-parlor-api/models';
import type { AppConfigService } from '@poster-parlor-api/config';
import { OrderTrackingRateLimitService } from './order-tracking-rate-limit.service';

function createService(existing?: {
  count: number;
  expiresAt: Date;
  windowStartedAt: Date;
}) {
  const query = {
    exec: jest.fn().mockResolvedValue(existing ?? null),
  };
  const model = {
    findById: jest.fn().mockReturnValue(query),
    findOneAndUpdate: jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({}),
    }),
    create: jest.fn().mockResolvedValue(undefined),
    collection: { createIndex: jest.fn().mockResolvedValue(undefined) },
  };
  const config = {
    authConfig: { jwtRefreshTokenSecret: 'test-refresh-secret' },
  };
  const service = new OrderTrackingRateLimitService(
    model as unknown as Model<OrderTrackingRateLimitDocument>,
    config as unknown as AppConfigService,
  );
  return { service, model };
}

describe('OrderTrackingRateLimitService', () => {
  it('creates a hashed per-IP bucket on the first attempt', async () => {
    const { service, model } = createService();

    await expect(
      service.consume('192.0.2.12', 'request-otp', 15, 60_000),
    ).resolves.toBe(true);

    expect(model.create).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: expect.any(String),
        count: 1,
        windowStartedAt: expect.any(Date),
        expiresAt: expect.any(Date),
      }),
    );
    expect(model.create.mock.calls[0][0]._id).not.toContain('192.0.2.12');
  });

  it('rejects an attempt after the fixed-window limit is reached', async () => {
    const { service, model } = createService({
      count: 15,
      expiresAt: new Date(Date.now() + 60_000),
      windowStartedAt: new Date(),
    });

    await expect(
      service.consume('192.0.2.12', 'request-otp', 15, 60_000),
    ).resolves.toBe(false);
    expect(model.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('increments an active bucket with a compare-and-set update', async () => {
    const expiresAt = new Date(Date.now() + 60_000);
    const { service, model } = createService({
      count: 2,
      expiresAt,
      windowStartedAt: new Date(),
    });

    await expect(
      service.consume('192.0.2.12', 'verify-otp', 30, 60_000),
    ).resolves.toBe(true);
    expect(model.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        count: 2,
        expiresAt,
      }),
      { $inc: { count: 1 } },
      { returnDocument: 'after' },
    );
  });
});
