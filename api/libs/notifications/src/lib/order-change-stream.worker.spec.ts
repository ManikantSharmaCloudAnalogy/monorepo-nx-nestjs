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
    const collection = {
      updateOne,
    };
    const outboxModel = {
      db: { collection: jest.fn().mockReturnValue(collection) },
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
