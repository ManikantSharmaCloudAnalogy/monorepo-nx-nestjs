import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';

jest.mock('@nestjs/mongoose', () => ({
  InjectModel: () => () => undefined,
}));
jest.mock('@poster-parlor-api/models', () => ({
  Cart: { name: 'Cart' },
  User: { name: 'User' },
}));
jest.mock('@poster-parlor-api/notifications', () => ({
  EmailOutboxService: class EmailOutboxService {},
}));

import { CartService } from './cart.service';

const userId = '507f1f77bcf86cd799439012';
const posterId = '507f1f77bcf86cd799439011';

const queryReturning = <T>(value: T) => ({
  select: jest.fn().mockReturnThis(),
  lean: jest.fn().mockReturnThis(),
  exec: jest.fn().mockResolvedValue(value),
});

const createService = () => {
  const cartModel = {
    findOne: jest.fn(),
    findOneAndUpdate: jest.fn(),
    deleteOne: jest.fn(),
  };
  const userModel = {
    findById: jest.fn(),
    findByIdAndUpdate: jest.fn(),
  };
  const emailOutbox = {
    cancelQueuedCartReminders: jest.fn().mockResolvedValue(undefined),
  };

  return {
    service: new CartService(cartModel as never, userModel as never, emailOutbox as never),
    cartModel,
    userModel,
    emailOutbox,
  };
};

describe('CartService', () => {
  it('returns an empty cart for a customer without a saved cart', async () => {
    const { service, cartModel } = createService();
    cartModel.findOne.mockReturnValue(queryReturning(null));

    await expect(service.getCart(userId)).resolves.toEqual({
      items: [],
      lastActivityAt: null,
    });
    expect(cartModel.findOne).toHaveBeenCalledWith({
      userId: new Types.ObjectId(userId),
    });
  });

  it('stores only normalized poster ids and quantities with server activity time', async () => {
    const { service, cartModel } = createService();
    const savedCart = {
      items: [{ posterId, quantity: 2 }],
      lastActivityAt: new Date(),
    };
    cartModel.findOneAndUpdate.mockReturnValue(queryReturning(savedCart));

    await expect(
      service.saveCart(userId, [{ posterId: posterId.toUpperCase(), quantity: 2 }]),
    ).resolves.toEqual({
      items: [{ posterId, quantity: 2 }],
      lastActivityAt: savedCart.lastActivityAt,
    });

    expect(cartModel.findOneAndUpdate).toHaveBeenCalledWith(
      { userId: new Types.ObjectId(userId) },
      {
        $set: {
          items: [{ posterId: expect.any(Object), quantity: 2 }],
          lastActivityAt: expect.any(Date),
        },
        $inc: { activityVersion: 1 },
      },
      {
        upsert: true,
        returnDocument: 'after',
        setDefaultsOnInsert: true,
      },
    );
    expect(cartModel.findOneAndUpdate.mock.calls[0][1].$set).not.toHaveProperty(
      'price',
    );
  });

  it('rejects duplicate posters and invalid quantities before writing', async () => {
    const { service, cartModel } = createService();

    await expect(
      service.saveCart(userId, [
        { posterId, quantity: 1 },
        { posterId: posterId.toUpperCase(), quantity: 1 },
      ]),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.saveCart(userId, [{ posterId, quantity: Number.MAX_SAFE_INTEGER + 1 }]),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.saveCart(userId, [{ posterId, quantity: 0 }]),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.saveCart(userId, [{ posterId: 'invalid', quantity: 1 }]),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.saveCart(userId, [null as never]),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(cartModel.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('handles a concurrent first-cart upsert without creating a duplicate', async () => {
    const { service, cartModel } = createService();
    const duplicateKey = Object.assign(new Error('duplicate key'), { code: 11000 });
    cartModel.findOneAndUpdate
      .mockReturnValueOnce({
        lean: jest.fn().mockReturnThis(),
        exec: jest.fn().mockRejectedValue(duplicateKey),
      })
      .mockReturnValueOnce(
        queryReturning({
          items: [{ posterId, quantity: 1 }],
          lastActivityAt: new Date(),
        }),
      );

    await expect(service.saveCart(userId, [{ posterId, quantity: 1 }])).resolves.toMatchObject({
      items: [{ posterId, quantity: 1 }],
    });
    expect(cartModel.findOneAndUpdate).toHaveBeenCalledTimes(2);
    expect(cartModel.findOneAndUpdate.mock.calls[0][0]).toEqual({
      userId: new Types.ObjectId(userId),
    });
    expect(cartModel.findOneAndUpdate.mock.calls[1][2]).toEqual({
      returnDocument: 'after',
    });
  });

  it('clears only the signed-in customer cart and is safe when already empty', async () => {
    const { service, cartModel } = createService();
    cartModel.deleteOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ deletedCount: 0 }),
    });

    await expect(service.clearCart(userId)).resolves.toEqual({ removed: false });
    expect(cartModel.deleteOne).toHaveBeenCalledWith({
      userId: new Types.ObjectId(userId),
    });
  });

  it('defaults the reminder preference to disabled for existing users', async () => {
    const { service, userModel } = createService();
    userModel.findById.mockReturnValue(queryReturning({}));

    await expect(service.getReminderPreference(userId)).resolves.toEqual({
      enabled: false,
    });
  });

  it('records explicit reminder consent and cancels queued reminders on opt-out', async () => {
    const { service, userModel, emailOutbox } = createService();
    userModel.findByIdAndUpdate.mockReturnValue(
      queryReturning({ cartReminderEmailsEnabled: false }),
    );

    await expect(service.setReminderPreference(userId, false)).resolves.toEqual({
      enabled: false,
    });
    expect(userModel.findByIdAndUpdate).toHaveBeenCalledWith(
      userId,
      {
        $set: { cartReminderEmailsEnabled: false },
        $unset: { cartReminderConsentAt: 1 },
      },
      { returnDocument: 'after', runValidators: true },
    );
    expect(emailOutbox.cancelQueuedCartReminders).toHaveBeenCalledWith(userId);
  });

  it('rejects preference changes for unknown accounts', async () => {
    const { service, userModel } = createService();
    userModel.findByIdAndUpdate.mockReturnValue(queryReturning(null));

    await expect(
      service.setReminderPreference(userId, true),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
