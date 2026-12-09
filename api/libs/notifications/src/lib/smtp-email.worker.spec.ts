jest.mock('nodemailer', () => ({
  createTransport: jest.fn(),
}));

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

jest.mock('@poster-parlor-api/config', () => ({
  AppConfigService: class AppConfigService {},
}));

import { createTransport } from 'nodemailer';
import type { Model } from 'mongoose';
import type {
  NotificationOutbox,
  NotificationOutboxDocument,
} from '@poster-parlor-api/models';
import {
  NotificationOutboxStatus,
} from '@poster-parlor-api/models';
import { SmtpEmailWorker } from './smtp-email.worker';

const email = {
  _id: 'outbox-id',
  to: 'customer@example.com',
  subject: 'Order received',
  text: 'Thanks',
  attempts: 1,
} as unknown as NotificationOutboxDocument;

function createWorker(
  model: Partial<Model<NotificationOutbox>>,
  smtpConfig = {
    enabled: true,
    host: 'smtp.example.com' as string | undefined,
    port: 587 as number | undefined,
    from: 'shop@example.com' as string | undefined,
  },
) {
  return new SmtpEmailWorker(
    model as Model<NotificationOutbox>,
    { smtpConfig } as ConstructorParameters<typeof SmtpEmailWorker>[1],
  );
}

describe('SmtpEmailWorker', () => {
  const sendMail = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    sendMail.mockReset();
    (createTransport as jest.Mock).mockReturnValue({
      sendMail,
      close: jest.fn(),
    });
  });

  it('sends a claimed message and records its sent status', async () => {
    const updateOne = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({ matchedCount: 1 }),
    });
    const model = {
      updateMany: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({ modifiedCount: 0 }),
      }),
      findOneAndUpdate: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue(email),
      }),
      updateOne,
    };
    sendMail.mockResolvedValue({ accepted: [email.to], rejected: [] });
    const worker = createWorker(model);

    await worker.processNextEmail();

    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 'shop@example.com',
        to: email.to,
        subject: email.subject,
      }),
    );
    expect(updateOne).toHaveBeenCalledWith(
      { _id: email._id, status: NotificationOutboxStatus.PROCESSING },
      expect.objectContaining({
        $set: expect.objectContaining({
          status: NotificationOutboxStatus.SENT,
          sentAt: expect.any(Date),
        }),
      }),
    );
    worker.onModuleDestroy();
  });

  it('redacts sensitive email content after successful delivery', async () => {
    const sensitiveEmail = { ...email, redactContentAfterSend: true };
    const updateOne = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({ matchedCount: 1 }),
    });
    const model = {
      updateMany: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({ modifiedCount: 0 }),
      }),
      findOneAndUpdate: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue(sensitiveEmail),
      }),
      updateOne,
    };
    sendMail.mockResolvedValue({ accepted: [email.to], rejected: [] });
    const worker = createWorker(model);

    await worker.processNextEmail();

    expect(updateOne).toHaveBeenCalledWith(
      { _id: email._id, status: NotificationOutboxStatus.PROCESSING },
      expect.objectContaining({
        $unset: expect.objectContaining({ text: 1, html: 1 }),
      }),
    );
    worker.onModuleDestroy();
  });

  it('clears expired sensitive email content and never claims expired messages', async () => {
    const updateMany = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
    });
    const findOneAndUpdate = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });
    const model = { updateMany, findOneAndUpdate };
    const worker = createWorker(model);

    await worker.processNextEmail();

    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        expiresAt: { $lte: expect.any(Date) },
      }),
      expect.objectContaining({
        $unset: expect.objectContaining({ text: 1, html: 1 }),
      }),
    );
    expect(findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        $and: expect.arrayContaining([
          {
            $or: [
              { expiresAt: { $gt: expect.any(Date) } },
              { expiresAt: { $exists: false } },
            ],
          },
        ]),
      }),
      expect.any(Object),
      expect.any(Object),
    );
    worker.onModuleDestroy();
  });

  it('schedules a retry after SMTP failure without exposing the error message', async () => {
    const updateOne = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({ matchedCount: 1 }),
    });
    const model = {
      updateMany: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({ modifiedCount: 0 }),
      }),
      findOneAndUpdate: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue(email),
      }),
      updateOne,
    };
    sendMail.mockRejectedValue(
      Object.assign(new Error('private SMTP response'), { code: 'ETIMEDOUT' }),
    );
    const worker = createWorker(model);

    await worker.processNextEmail();

    expect(updateOne).toHaveBeenCalledWith(
      { _id: email._id, status: NotificationOutboxStatus.PROCESSING },
      expect.objectContaining({
        $set: expect.objectContaining({
          status: NotificationOutboxStatus.QUEUED,
          lastErrorCode: 'ETIMEDOUT',
          nextAttemptAt: expect.any(Date),
        }),
        $unset: { lockUntil: 1 },
      }),
    );
    worker.onModuleDestroy();
  });

  it('marks a message failed after its final delivery attempt', async () => {
    const finalAttemptEmail = { ...email, attempts: 8 };
    const updateOne = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({ matchedCount: 1 }),
    });
    const model = {
      updateMany: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({ modifiedCount: 0 }),
      }),
      findOneAndUpdate: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue(finalAttemptEmail),
      }),
      updateOne,
    };
    sendMail.mockRejectedValue(
      Object.assign(new Error('private SMTP response'), { code: 'EAUTH' }),
    );
    const worker = createWorker(model);

    await worker.processNextEmail();

    expect(updateOne).toHaveBeenCalledWith(
      { _id: email._id, status: NotificationOutboxStatus.PROCESSING },
      {
        $set: {
          status: NotificationOutboxStatus.FAILED,
          lastErrorCode: 'EAUTH',
        },
        $unset: { lockUntil: 1 },
      },
    );
    worker.onModuleDestroy();
  });

  it('does not send when no due message can be claimed', async () => {
    const model = {
      updateMany: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({ modifiedCount: 0 }),
      }),
      findOneAndUpdate: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      }),
    };
    const worker = createWorker(model);

    await worker.processNextEmail();

    expect(sendMail).not.toHaveBeenCalled();
    worker.onModuleDestroy();
  });

  it('does not attempt delivery when SMTP is disabled', async () => {
    const worker = createWorker({}, {
      enabled: false,
      host: undefined,
      port: undefined,
      from: undefined,
    });

    await worker.processNextEmail();

    expect(createTransport).not.toHaveBeenCalled();
    expect(sendMail).not.toHaveBeenCalled();
    worker.onModuleDestroy();
  });

  it('keeps SMTP delivery disabled when enabled credentials are incomplete', async () => {
    const worker = createWorker({}, {
      enabled: true,
      host: undefined,
      port: 587,
      from: 'shop@example.com',
    });

    await worker.processNextEmail();

    expect(createTransport).not.toHaveBeenCalled();
    expect(sendMail).not.toHaveBeenCalled();
    worker.onModuleDestroy();
  });
});
