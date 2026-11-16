jest.mock('@nestjs/mongoose', () => ({
  InjectModel: () => () => undefined,
}));

jest.mock('@poster-parlor-api/models', () => ({
  NotificationOutbox: { name: 'NotificationOutbox' },
  Order: { name: 'Order' },
}));

jest.mock('@poster-parlor-api/config', () => ({
  AppConfigService: class AppConfigService {},
}));

import type { Model } from 'mongoose';
import type {
  NotificationOutbox,
  OrderDocument,
} from '@poster-parlor-api/models';
import { OrderChangeStreamWorker } from './order-change-stream.worker';
import type { OrderEmailNotificationsService } from './order-email-notifications.service';

describe('OrderChangeStreamWorker checkpointing', () => {
  const change = {
    _id: { _data: 'resume-token' },
    operationType: 'update',
    fullDocument: {
      _id: 'order-123',
      status: 'PROCESSING',
    },
    updateDescription: { updatedFields: { status: 'PROCESSING' } },
  };

  function createWorker(
    processOrderChange: jest.Mock,
    updateOne = jest.fn().mockResolvedValue({ matchedCount: 1 }),
  ) {
    const operationTime = { t: 1, i: 2 };
    const collection = {
      updateOne,
      findOne: jest.fn().mockResolvedValue({
        _id: 'orders',
        resumeToken: { _data: 'expired-token' },
      }),
    };
    const outboxModel = {
      db: {
        collection: jest.fn().mockReturnValue(collection),
        db: {
          admin: () => ({
            command: jest.fn().mockResolvedValue({ operationTime }),
          }),
        },
      },
    };
    const worker = new OrderChangeStreamWorker(
      {} as Model<OrderDocument>,
      outboxModel as unknown as Model<NotificationOutbox>,
      { processOrderChange } as unknown as OrderEmailNotificationsService,
    );
    const processChange = (
      worker as unknown as {
        processChange: (event: typeof change) => Promise<void>;
      }
    ).processChange.bind(worker);
    return { worker, processChange, updateOne };
  }

  it('persists the resume token only after the notification is enqueued', async () => {
    const processOrderChange = jest.fn().mockResolvedValue(undefined);
    const { worker, processChange, updateOne } =
      createWorker(processOrderChange);

    await processChange(change);

    expect(processOrderChange).toHaveBeenCalledWith(
      expect.objectContaining({
        operationType: 'update',
        updatedFields: { status: 'PROCESSING' },
      }),
    );
    expect(updateOne).toHaveBeenCalledWith(
      { _id: 'orders', leaseOwner: expect.any(String) },
      expect.objectContaining({
        $set: expect.objectContaining({
          resumeToken: change._id,
          updatedAt: expect.any(Date),
          leaseUntil: expect.any(Date),
        }),
      }),
    );
    expect(processOrderChange.mock.invocationCallOrder[0]).toBeLessThan(
      updateOne.mock.invocationCallOrder[0],
    );
    await worker.onModuleDestroy();
  });

  it('restarts from the current operation time when the resume token is invalid', async () => {
    const { worker, updateOne } = createWorker(jest.fn());
    const recover = (
      worker as unknown as {
        recoverFromInvalidResumeToken: () => Promise<void>;
      }
    ).recoverFromInvalidResumeToken.bind(worker);

    await recover();

    expect(updateOne).toHaveBeenCalledWith(
      {
        _id: 'orders',
        leaseOwner: expect.any(String),
        resumeToken: { _data: 'expired-token' },
      },
      {
        $unset: { resumeToken: 1 },
        $set: expect.objectContaining({
          startAtOperationTime: { t: 1, i: 2 },
          updatedAt: expect.any(Date),
          leaseUntil: expect.any(Date),
        }),
      },
    );
    await worker.onModuleDestroy();
  });

  it('recognizes invalid resume-token and history-lost errors', async () => {
    const { worker } = createWorker(jest.fn());
    const isResumeTokenInvalid = (
      worker as unknown as {
        isResumeTokenInvalid: (error: unknown) => boolean;
      }
    ).isResumeTokenInvalid.bind(worker);

    expect(isResumeTokenInvalid({ code: 260 })).toBe(true);
    expect(isResumeTokenInvalid({ code: '260' })).toBe(true);
    expect(isResumeTokenInvalid({ codeName: 'InvalidResumeToken' })).toBe(true);
    expect(isResumeTokenInvalid({ code: 286 })).toBe(true);
    expect(isResumeTokenInvalid({ codeName: 'ChangeStreamHistoryLost' })).toBe(
      true,
    );
    expect(isResumeTokenInvalid({ code: 11000 })).toBe(false);
    await worker.onModuleDestroy();
  });

  it('recovers an invalid resume token before retrying the stream', async () => {
    const { worker } = createWorker(jest.fn());
    const internal = worker as unknown as {
      run: () => Promise<void>;
      stopping: boolean;
      acquireLease: jest.Mock;
      consumeChanges: jest.Mock;
      recoverFromInvalidResumeToken: jest.Mock;
    };
    const consumeChanges = jest
      .fn()
      .mockRejectedValueOnce({ code: 260 })
      .mockImplementationOnce(async () => {
        internal.stopping = true;
      });
    internal.acquireLease = jest.fn().mockResolvedValue(true);
    internal.consumeChanges = consumeChanges;
    internal.recoverFromInvalidResumeToken = jest
      .fn()
      .mockResolvedValue(undefined);

    await internal.run();

    expect(internal.recoverFromInvalidResumeToken).toHaveBeenCalledTimes(1);
    expect(consumeChanges).toHaveBeenCalledTimes(2);
  });

  it('leaves the resume token unchanged when the outbox write fails', async () => {
    const processOrderChange = jest
      .fn()
      .mockRejectedValue(new Error('outbox unavailable'));
    const { worker, processChange, updateOne } =
      createWorker(processOrderChange);

    await expect(processChange(change)).rejects.toThrow('outbox unavailable');

    expect(updateOne).not.toHaveBeenCalled();
    await worker.onModuleDestroy();
  });
});
