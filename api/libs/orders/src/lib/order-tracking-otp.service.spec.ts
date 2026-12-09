jest.mock('@poster-parlor-api/config', () => ({
  AppConfigService: class AppConfigService {},
}));

import type { Model } from 'mongoose';
import { Types } from 'mongoose';
import type {
  OrderDocument,
  OrderTrackingOtpChallengeDocument,
} from '@poster-parlor-api/models';
import type { EmailOutboxService } from '@poster-parlor-api/notifications';
import type { AppConfigService } from '@poster-parlor-api/config';
import { OrderTrackingOtpService } from './order-tracking-otp.service';

const ORDER_ID = '507f1f77bcf86cd799439011';
const CUSTOMER_EMAIL = 'buyer@example.com';

function createService(options?: {
  customerEmail?: string | null;
  smtpEnabled?: boolean;
  existingChallenge?: Record<string, unknown> | null;
}) {
  const orderQuery = {
    select: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(
      options?.customerEmail === null
        ? null
        : { customer: { email: options?.customerEmail ?? CUSTOMER_EMAIL } },
    ),
  };
  const challengeQuery = {
    select: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(options?.existingChallenge ?? null),
  };
  const challengeModel = {
    findOne: jest.fn().mockReturnValue(challengeQuery),
    create: jest.fn().mockImplementation(async (challenge) => ({
      ...challenge,
      _id: new Types.ObjectId(),
    })),
    findOneAndUpdate: jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({ _id: new Types.ObjectId() }),
    }),
    updateOne: jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({ matchedCount: 1 }),
    }),
  };
  const orderModel = {
    findById: jest.fn().mockReturnValue(orderQuery),
  };
  const emailOutbox = { enqueue: jest.fn().mockResolvedValue(undefined) };
  const config = {
    authConfig: { jwtRefreshTokenSecret: 'test-refresh-secret' },
    smtpConfig: {
      enabled: options?.smtpEnabled ?? true,
      host: 'smtp.example.com',
      port: 587,
      from: 'shop@example.com',
    },
  };
  const service = new OrderTrackingOtpService(
    orderModel as unknown as Model<OrderDocument>,
    challengeModel as unknown as Model<OrderTrackingOtpChallengeDocument>,
    emailOutbox as unknown as EmailOutboxService,
    config as unknown as AppConfigService,
  );

  return { service, orderModel, challengeModel, emailOutbox, orderQuery };
}

describe('OrderTrackingOtpService', () => {
  it('queues a short-lived OTP only for the email stored on the order', async () => {
    const { service, challengeModel, emailOutbox } = createService();

    await service.requestOtp(ORDER_ID, ` ${CUSTOMER_EMAIL.toUpperCase()} `);

    expect(challengeModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: new Types.ObjectId(ORDER_ID),
        emailFingerprint: expect.any(String),
        codeHash: expect.any(String),
        expiresAt: expect.any(Date),
        sendCount: 1,
      }),
    );
    const createdChallenge = challengeModel.create.mock.calls[0][0];
    const queuedCode = String(
      emailOutbox.enqueue.mock.calls[0][0].text.match(/\n(\d{6})\n/)?.[1],
    );
    expect(createdChallenge.codeHash).not.toBe(queuedCode);
    expect(emailOutbox.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        to: CUSTOMER_EMAIL,
        subject: 'Your Poster Parlour order tracking code',
        text: expect.stringMatching(/\n\d{6}\n/),
        expiresAt: expect.any(Date),
        redactContentAfterSend: true,
      }),
    );
  });

  it('does not disclose or send a code when the supplied email does not match', async () => {
    const { service, challengeModel, emailOutbox } = createService({
      customerEmail: 'someone-else@example.com',
    });

    await expect(
      service.requestOtp(ORDER_ID, CUSTOMER_EMAIL),
    ).resolves.toBeUndefined();
    expect(challengeModel.create).not.toHaveBeenCalled();
    expect(emailOutbox.enqueue).not.toHaveBeenCalled();
  });

  it('does not queue email when SMTP delivery is disabled', async () => {
    const { service, orderModel, emailOutbox } = createService({
      smtpEnabled: false,
    });

    await expect(
      service.requestOtp(ORDER_ID, CUSTOMER_EMAIL),
    ).rejects.toThrow('Email verification is temporarily unavailable');
    expect(orderModel.findById).not.toHaveBeenCalled();
    expect(emailOutbox.enqueue).not.toHaveBeenCalled();
  });

  it('enforces a resend cooldown for a matching order and email', async () => {
    const { service, challengeModel, emailOutbox } = createService({
      existingChallenge: {
        _id: new Types.ObjectId(),
        lastSentAt: new Date(),
        sendWindowStartedAt: new Date(),
        sendCount: 1,
      },
    });

    await service.requestOtp(ORDER_ID, CUSTOMER_EMAIL);

    expect(challengeModel.create).not.toHaveBeenCalled();
    expect(challengeModel.findOneAndUpdate).not.toHaveBeenCalled();
    expect(emailOutbox.enqueue).not.toHaveBeenCalled();
  });

  it('consumes a valid OTP once and returns a high-entropy grant', async () => {
    const { service, challengeModel, emailOutbox } = createService();
    await service.requestOtp(ORDER_ID, CUSTOMER_EMAIL);

    const createdChallenge = {
      ...challengeModel.create.mock.calls[0][0],
      _id: new Types.ObjectId(),
    };
    const verificationQuery = {
      select: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest
        .fn()
        .mockResolvedValueOnce(createdChallenge)
        .mockResolvedValueOnce(null)
        .mockResolvedValue({ _id: createdChallenge._id }),
    };
    challengeModel.findOne.mockReturnValue(verificationQuery);
    const emailBody = emailOutbox.enqueue.mock.calls[0][0].text;
    const code = emailBody.match(/\n(\d{6})\n/)?.[1] ?? '';

    const grant = await service.verifyOtp(ORDER_ID, CUSTOMER_EMAIL, code);
    if (!grant) {
      throw new Error('Expected successful OTP verification to return a grant');
    }
    expect(grant).toMatch(/^[A-Za-z0-9_-]{43}$/);
    await expect(
      service.verifyOtp(ORDER_ID, CUSTOMER_EMAIL, code),
    ).resolves.toBeNull();
    expect(challengeModel.findOneAndUpdate).toHaveBeenCalledTimes(1);
    expect(challengeModel.findOne).toHaveBeenLastCalledWith(
      expect.objectContaining({
        expiresAt: { $gt: expect.any(Date) },
        consumedAt: { $exists: false },
      }),
    );
    expect(challengeModel.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: createdChallenge._id,
        consumedAt: { $exists: false },
      }),
      expect.objectContaining({
        $set: expect.objectContaining({
          consumedAt: expect.any(Date),
          grantHash: expect.any(String),
        }),
      }),
      { returnDocument: 'after' },
    );
    expect(await service.validateGrant(ORDER_ID, grant)).toBe(true);
  });

  it('rejects expired OTP challenges before checking the supplied code', async () => {
    const { service, challengeModel } = createService();

    await expect(
      service.verifyOtp(ORDER_ID, CUSTOMER_EMAIL, '123456'),
    ).resolves.toBeNull();

    expect(challengeModel.findOne).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: new Types.ObjectId(ORDER_ID),
        expiresAt: { $gt: expect.any(Date) },
        consumedAt: { $exists: false },
        attemptCount: { $lt: 5 },
      }),
    );
    expect(challengeModel.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('counts invalid OTP attempts and does not issue a grant', async () => {
    const challenge = {
      _id: new Types.ObjectId(),
      codeHash: '00'.repeat(32),
      expiresAt: new Date(Date.now() + 60_000),
      attemptCount: 0,
    };
    const { service, challengeModel } = createService({
      existingChallenge: challenge,
    });

    await expect(
      service.verifyOtp(ORDER_ID, CUSTOMER_EMAIL, 'not-a-code'),
    ).resolves.toBeNull();
    expect(challengeModel.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: challenge._id,
        attemptCount: { $lt: 5 },
      }),
      { $inc: { attemptCount: 1 } },
    );
    expect(challengeModel.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('rejects malformed or wrong-order grants and requires an unexpired grant', async () => {
    const { service, challengeModel } = createService();
    const otherOrderId = '507f1f77bcf86cd799439012';

    await expect(service.validateGrant(ORDER_ID, 'short')).resolves.toBe(false);
    expect(challengeModel.findOne).not.toHaveBeenCalled();
    await expect(
      service.validateGrant(otherOrderId, 'A'.repeat(43)),
    ).resolves.toBe(false);
    expect(challengeModel.findOne).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: new Types.ObjectId(otherOrderId),
        grantHash: expect.any(String),
        grantExpiresAt: { $gt: expect.any(Date) },
      }),
    );
    await expect(
      service.validateGrant(ORDER_ID, 'A'.repeat(43)),
    ).resolves.toBe(false);
    expect(challengeModel.findOne).toHaveBeenCalledWith(
      expect.objectContaining({
        orderId: new Types.ObjectId(ORDER_ID),
        grantHash: expect.any(String),
        grantExpiresAt: { $gt: expect.any(Date) },
      }),
    );
  });

  it('returns only public tracking fields after a matching grant is validated', async () => {
    const challenge = {
      grantHash: 'stored-grant-hash',
      grantExpiresAt: new Date(Date.now() + 60_000),
    };
    const { service, orderQuery, orderModel } = createService({
      existingChallenge: challenge,
    });
    orderQuery.exec.mockResolvedValue({
      status: 'SHIPPED',
      trackingNumber: 'TRACK-123',
      trackingEvents: [
        {
          status: 'SHIPPED',
          message: 'Package is on its way',
          timestamp: new Date(),
          location: 'Jaipur',
        },
      ],
      customer: { email: CUSTOMER_EMAIL, phone: '+911234567890' },
      shippingAddress: { street: 'Private address' },
      totalPrice: 999,
    });

    const result = await service.getTracking(
      ORDER_ID,
      'A'.repeat(43),
    );

    expect(orderModel.findById).toHaveBeenCalledWith(ORDER_ID);
    expect(orderQuery.select).toHaveBeenCalledWith(
      'status trackingNumber trackingEvents',
    );
    expect(result).toEqual({
      status: 'SHIPPED',
      trackingNumber: 'TRACK-123',
      trackingEvents: [
        expect.objectContaining({
          status: 'SHIPPED',
          message: 'Package is on its way',
          location: 'Jaipur',
        }),
      ],
    });
    expect(result).not.toHaveProperty('customer');
    expect(result).not.toHaveProperty('shippingAddress');
    expect(result).not.toHaveProperty('totalPrice');
  });
});
