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
import type { NotificationOutbox } from '@poster-parlor-api/models';
import { EmailOutboxService } from './email-outbox.service';
import { OrderEmailNotificationsService } from './order-email-notifications.service';
import { SmtpEmailWorker } from './smtp-email.worker';

type StoreDocument = Record<string, unknown> & { _id: string };

function createInMemoryOutboxModel() {
  const documents = new Map<string, StoreDocument>();
  const query = <T>(resolve: () => T | Promise<T>) => ({
    exec: async () => resolve(),
  });
  const model = {
    collection: { createIndex: jest.fn().mockResolvedValue('index') },
    findOneAndUpdate: jest.fn().mockImplementation(
      (
        filter: Record<string, unknown>,
        update: {
          $setOnInsert?: Record<string, unknown>;
          $set?: Record<string, unknown>;
          $inc?: Record<string, number>;
        },
      ) =>
        query(() => {
          const id = update.$inc
            ? documents.keys().next().value
            : String(filter['_id']);
          if (!id) {
            return null;
          }
          let document = documents.get(id);
          if (!document && update.$setOnInsert) {
            document = { ...update.$setOnInsert } as StoreDocument;
            documents.set(id, document);
          } else if (document && update.$inc) {
            Object.assign(document, update.$set);
            for (const [field, increment] of Object.entries(update.$inc)) {
              document[field] =
                Number(document[field] ?? 0) + increment;
            }
          }
          return document ?? null;
        }),
    ),
    updateMany: jest.fn().mockReturnValue(
      query(() => ({ modifiedCount: 0 })),
    ),
    updateOne: jest.fn().mockImplementation(
      (
        filter: { _id: string; status: string },
        update: {
          $set?: Record<string, unknown>;
          $unset?: Record<string, unknown>;
        },
      ) =>
        query(() => {
          const document = documents.get(filter._id);
          if (!document || document['status'] !== filter.status) {
            return { matchedCount: 0 };
          }
          Object.assign(document, update.$set);
          for (const field of Object.keys(update.$unset ?? {})) {
            delete document[field];
          }
          return { matchedCount: 1 };
        }),
    ),
  };
  return {
    model: model as unknown as Model<NotificationOutbox>,
    documents,
  };
}

describe('email notification flow integration', () => {
  it('queues an accepted-order email idempotently and delivers it from the outbox', async () => {
    const sendMail = jest.fn().mockResolvedValue({
      accepted: ['customer@example.com'],
      rejected: [],
    });
    (createTransport as jest.Mock).mockReturnValue({
      sendMail,
      close: jest.fn(),
    });

    const { model, documents } = createInMemoryOutboxModel();
    const outbox = new EmailOutboxService(model);
    const notifications = new OrderEmailNotificationsService(
      outbox,
      { smtpConfig: {} } as ConstructorParameters<
        typeof OrderEmailNotificationsService
      >[1],
    );
    const order = {
      _id: 'order-123',
      status: 'PROCESSING',
      customer: {
        name: '<customer>',
        email: 'customer@example.com',
      },
    };

    await notifications.orderAccepted(order as never);
    await notifications.orderAccepted(order as never);

    const worker = new SmtpEmailWorker(
      model,
      {
        smtpConfig: {
          enabled: true,
          host: 'smtp.example.com',
          port: 465,
          from: 'shop@example.com',
        },
      } as ConstructorParameters<typeof SmtpEmailWorker>[1],
    );
    await worker.processNextEmail();

    const stored = documents.get('order:order-123:accepted:customer');
    expect(stored).toEqual(
      expect.objectContaining({
        status: 'SENT',
        attempts: 1,
        to: 'customer@example.com',
        html: expect.stringContaining('&lt;customer&gt;'),
      }),
    );
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'customer@example.com',
        subject: 'Your order is being prepared',
      }),
    );
    worker.onModuleDestroy();
  });
});
