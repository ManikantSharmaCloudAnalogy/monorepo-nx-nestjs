import { Types } from 'mongoose';
import type { AppConfigService } from '@poster-parlor-api/config';
import { CartAbandonedReminderWorker } from './cart-abandoned-reminder.worker';

jest.mock('@poster-parlor-api/config', () => ({
  AppConfigService: class AppConfigService {},
}));

const queryReturning = <T>(value: T) => ({
  select: jest.fn().mockReturnThis(),
  lean: jest.fn().mockReturnThis(),
  exec: jest.fn().mockResolvedValue(value),
});

describe('CartAbandonedReminderWorker', () => {
  const userId = new Types.ObjectId();
  const posterId = new Types.ObjectId();
  const cartId = new Types.ObjectId();
  const lastActivityAt = new Date(Date.now() - 3 * 60 * 60 * 1000);
  const cart = {
    _id: cartId,
    userId,
    items: [{ posterId, quantity: 2 }],
    lastActivityAt,
    activityVersion: 3,
  };
  const user = {
    _id: userId,
    email: 'customer@example.com',
    name: 'Customer',
  };

  const createWorker = ({
    orders = [],
    posters = [{ _id: posterId, stock: 5 }],
    currentCart = { _id: cartId },
    currentCartAfterEnqueue = currentCart,
    stillConsented = { _id: userId },
  }: {
    orders?: unknown[];
    posters?: unknown[];
    currentCart?: unknown;
    currentCartAfterEnqueue?: unknown;
    stillConsented?: unknown;
  } = {}) => {
    const cartModel = {
      aggregate: jest.fn().mockReturnValue(queryReturning([cart])),
      findOne: jest
        .fn()
        .mockReturnValueOnce(queryReturning(currentCart))
        .mockReturnValueOnce(queryReturning(currentCartAfterEnqueue)),
      updateOne: jest.fn().mockReturnValue(queryReturning({ modifiedCount: 1 })),
    };
    const userModel = {
      collection: { name: 'users' },
      find: jest.fn().mockReturnValue(queryReturning([user])),
      findOne: jest.fn().mockReturnValue(queryReturning(stillConsented)),
    };
    const posterModel = {
      find: jest.fn().mockReturnValue(queryReturning(posters)),
    };
    const orderModel = {
      find: jest.fn().mockReturnValue(queryReturning(orders)),
    };
    const emailOutbox = {
      enqueue: jest.fn().mockResolvedValue({}),
      cancelQueuedCartReminder: jest.fn().mockResolvedValue(undefined),
      cancelQueuedCartReminders: jest.fn().mockResolvedValue(undefined),
    };
    const config = {
      smtpConfig: { enabled: true },
    };
    const worker = new CartAbandonedReminderWorker(
      cartModel as never,
      userModel as never,
      posterModel as never,
      orderModel as never,
      emailOutbox as never,
      config as AppConfigService,
    );

    return { worker, cartModel, userModel, emailOutbox };
  };

  it('queues one reminder for an abandoned cart with available items and consent', async () => {
    const { worker, emailOutbox, cartModel } = createWorker();
    const now = new Date();

    await worker.scanAbandonedCarts(now);

    expect(cartModel.aggregate).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          $match: expect.objectContaining({
            lastActivityAt: {
              $lte: new Date(now.getTime() - 60 * 60 * 1000),
            },
          }),
        }),
      ]),
    );
    expect(emailOutbox.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        eventKey: `cart-reminder:${String(cartId)}:3`,
        to: user.email,
        text: expect.stringContaining(
          'Visit Poster Parlor and open your cart to continue shopping.',
        ),
        redactContentAfterSend: true,
      }),
    );
    expect(cartModel.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({ activityVersion: 3 }),
      { $set: { reminderProcessedForVersion: 3 } },
    );
  });

  it('suppresses reminders when an order was placed after cart activity', async () => {
    const { worker, emailOutbox, cartModel } = createWorker({
      orders: [
        {
          customer: { userId },
          createdAt: new Date(lastActivityAt.getTime() + 1),
        },
      ],
    });

    await worker.scanAbandonedCarts(new Date());

    expect(emailOutbox.enqueue).not.toHaveBeenCalled();
    expect(cartModel.updateOne).toHaveBeenCalled();
  });

  it('does not remind when the cart item is no longer available', async () => {
    const { worker, emailOutbox, cartModel } = createWorker({ posters: [] });

    await worker.scanAbandonedCarts(new Date());

    expect(emailOutbox.enqueue).not.toHaveBeenCalled();
    expect(cartModel.updateOne).toHaveBeenCalled();
  });

  it('cancels a queued reminder if the cart changed while it was being queued', async () => {
    const { worker, emailOutbox } = createWorker({
      currentCartAfterEnqueue: null,
    });

    await worker.scanAbandonedCarts(new Date());

    expect(emailOutbox.enqueue).toHaveBeenCalled();
    expect(emailOutbox.cancelQueuedCartReminder).toHaveBeenCalledWith(
      `cart-reminder:${String(cartId)}:3`,
    );
  });

  it('cancels a queued reminder if consent was withdrawn during enqueue', async () => {
    const { worker, emailOutbox } = createWorker({ stillConsented: null });

    await worker.scanAbandonedCarts(new Date());

    expect(emailOutbox.enqueue).toHaveBeenCalled();
    expect(emailOutbox.cancelQueuedCartReminders).toHaveBeenCalledWith(
      String(userId),
    );
  });
});
