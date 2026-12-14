jest.mock('@nestjs/mongoose', () => ({
  InjectModel: () => () => undefined,
}));

jest.mock('@poster-parlor-api/models', () => ({
  NotificationOutbox: { name: 'NotificationOutbox' },
  NotificationOutboxStatus: {
    QUEUED: 'QUEUED',
    PROCESSING: 'PROCESSING',
    SENT: 'SENT',
    FAILED: 'FAILED',
  },
}));

import type { ClientSession, Model } from 'mongoose';
import type { NotificationOutbox } from '@poster-parlor-api/models';
import {
  NotificationOutboxStatus,
} from '@poster-parlor-api/models';
import { EmailOutboxService, QueueEmailInput } from './email-outbox.service';

const validEmail: QueueEmailInput = {
  eventKey: 'order:123:placed',
  to: 'customer@example.com',
  subject: 'Order received',
  text: 'Thank you for your order.',
};

describe('EmailOutboxService', () => {
  it('creates a queued message and passes an optional transaction session', async () => {
    const savedMessage = {
      ...validEmail,
      status: NotificationOutboxStatus.QUEUED,
    };
    const exec = jest.fn().mockResolvedValue(savedMessage);
    const findOneAndUpdate = jest.fn().mockReturnValue({ exec });
    const model = { findOneAndUpdate } as unknown as Model<NotificationOutbox>;
    const service = new EmailOutboxService(model);
    const session = {} as ClientSession;

    await expect(service.enqueue(validEmail, session)).resolves.toEqual(
      savedMessage,
    );
    expect(findOneAndUpdate).toHaveBeenCalledWith(
      { _id: validEmail.eventKey },
      {
        $setOnInsert: expect.objectContaining({
          _id: validEmail.eventKey,
          ...validEmail,
          status: NotificationOutboxStatus.QUEUED,
          attempts: 0,
          nextAttemptAt: expect.any(Date),
        }),
      },
      expect.objectContaining({
        upsert: true,
        returnDocument: 'after',
        session,
      }),
    );
  });

  it('returns an existing item when concurrent enqueueing hits the unique key', async () => {
    const duplicateKeyError = Object.assign(new Error('duplicate key'), {
      code: 11000,
    });
    const existing = { ...validEmail, _id: 'existing-id' };
    const findOneAndUpdate = jest.fn().mockReturnValue({
      exec: jest.fn().mockRejectedValue(duplicateKeyError),
    });
    const findOne = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue(existing),
    });
    const service = new EmailOutboxService({
      findOneAndUpdate,
      findOne,
    } as unknown as Model<NotificationOutbox>);

    await expect(service.enqueue(validEmail)).resolves.toBe(existing);
    expect(findOne).toHaveBeenCalledWith(
      { _id: validEmail.eventKey },
    );
  });

  it('rejects unsafe recipient headers before writing to the database', async () => {
    const findOneAndUpdate = jest.fn();
    const service = new EmailOutboxService({
      findOneAndUpdate,
    } as unknown as Model<NotificationOutbox>);

    await expect(
      service.enqueue({ ...validEmail, to: 'customer@example.com\r\nBcc:x@y' }),
    ).rejects.toThrow('Email recipient is invalid');
    expect(findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('rejects empty message content', async () => {
    const service = new EmailOutboxService(
      {} as Model<NotificationOutbox>,
    );

    await expect(
      service.enqueue({ ...validEmail, text: ' ', html: undefined }),
    ).rejects.toThrow('Email must include text or HTML content');
  });

  it('accepts expiring, redact-after-send messages for sensitive codes', async () => {
    const findOneAndUpdate = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({}),
    });
    const service = new EmailOutboxService({
      findOneAndUpdate,
    } as unknown as Model<NotificationOutbox>);
    const expiresAt = new Date(Date.now() + 60_000);

    await service.enqueue({
      ...validEmail,
      expiresAt,
      redactContentAfterSend: true,
    });

    expect(findOneAndUpdate).toHaveBeenCalledWith(
      { _id: validEmail.eventKey },
      {
        $setOnInsert: expect.objectContaining({
          expiresAt,
          redactContentAfterSend: true,
        }),
      },
      expect.any(Object),
    );
  });

  it('rejects invalid expiry dates', async () => {
    const findOneAndUpdate = jest.fn();
    const service = new EmailOutboxService({
      findOneAndUpdate,
    } as unknown as Model<NotificationOutbox>);

    await expect(
      service.enqueue({
        ...validEmail,
        expiresAt: new Date(Number.NaN),
      }),
    ).rejects.toThrow('Email expiry must be a valid date');
    expect(findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('trims recipient, event key, and subject before persisting', async () => {
    const findOneAndUpdate = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({}),
    });
    const service = new EmailOutboxService({
      findOneAndUpdate,
    } as unknown as Model<NotificationOutbox>);

    await service.enqueue({
      ...validEmail,
      eventKey: '  order:123:placed  ',
      to: ' customer@example.com ',
      subject: ' Order received ',
    });

    expect(findOneAndUpdate).toHaveBeenCalledWith(
      { _id: 'order:123:placed' },
      {
        $setOnInsert: expect.objectContaining({
          _id: 'order:123:placed',
          to: 'customer@example.com',
          subject: 'Order received',
        }),
      },
      expect.any(Object),
    );
  });

  it('rejects oversized subjects and control characters in event keys', async () => {
    const findOneAndUpdate = jest.fn();
    const service = new EmailOutboxService({
      findOneAndUpdate,
    } as unknown as Model<NotificationOutbox>);

    await expect(
      service.enqueue({ ...validEmail, subject: 'x'.repeat(999) }),
    ).rejects.toThrow('Email subject is invalid');
    await expect(
      service.enqueue({ ...validEmail, eventKey: 'order:\n123' }),
    ).rejects.toThrow('Email eventKey is required');
    expect(findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('rejects email bodies larger than the storage limit', async () => {
    const findOneAndUpdate = jest.fn();
    const service = new EmailOutboxService({
      findOneAndUpdate,
    } as unknown as Model<NotificationOutbox>);

    await expect(
      service.enqueue({ ...validEmail, text: 'x'.repeat(512 * 1024 + 1) }),
    ).rejects.toThrow('Email content exceeds the 512 KB limit');
    expect(findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('cancels queued cart reminders for an opted-out account', async () => {
    const exec = jest.fn().mockResolvedValue({ modifiedCount: 1 });
    const updateMany = jest.fn().mockReturnValue({ exec });
    const service = new EmailOutboxService({
      updateMany,
    } as unknown as Model<NotificationOutbox>);

    await service.cancelQueuedCartReminders('507f1f77bcf86cd799439012');

    expect(updateMany).toHaveBeenCalledWith(
      {
        _id: { $regex: '^cart-reminder:507f1f77bcf86cd799439012:' },
        status: NotificationOutboxStatus.QUEUED,
      },
      {
        $set: {
          status: NotificationOutboxStatus.FAILED,
          lastErrorCode: 'USER_OPTED_OUT',
        },
      },
    );
  });

  it('only cancels a stale queued reminder for its exact cart activity version', async () => {
    const exec = jest.fn().mockResolvedValue({ modifiedCount: 1 });
    const updateOne = jest.fn().mockReturnValue({ exec });
    const service = new EmailOutboxService({
      updateOne,
    } as unknown as Model<NotificationOutbox>);

    await service.cancelQueuedCartReminder(
      'cart-reminder:507f1f77bcf86cd799439012:3',
    );

    expect(updateOne).toHaveBeenCalledWith(
      {
        _id: 'cart-reminder:507f1f77bcf86cd799439012:3',
        status: NotificationOutboxStatus.QUEUED,
      },
      {
        $set: {
          status: NotificationOutboxStatus.FAILED,
          lastErrorCode: 'CART_NO_LONGER_ELIGIBLE',
        },
      },
    );
    await expect(
      service.cancelQueuedCartReminder('order:507f1f77bcf86cd799439012'),
    ).rejects.toThrow('Cart reminder event key is invalid');
  });
});
