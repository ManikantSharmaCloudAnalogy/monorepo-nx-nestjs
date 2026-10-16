import { BadRequestException } from '@nestjs/common';
jest.mock('@nestjs/mongoose', () => ({
  InjectModel: () => () => undefined,
}));
jest.mock('@poster-parlor-api/models', () => ({
  Order: { name: 'Order' },
  Poster: { name: 'Poster' },
  User: { name: 'User' },
}));
jest.mock('./payment.service', () => ({
  PaymentService: class PaymentService {},
}));

import { OrderService } from './order.service';

describe('OrderService.validateOrderItems', () => {
  const posterId = '507f1f77bcf86cd799439011';

  it('returns validated items for a valid order', async () => {
    const posterModel = {
      findById: jest.fn().mockReturnValue({
        lean: () => ({
          exec: async () => ({
            _id: posterId,
            title: 'Sunset Poster',
            price: 299.99,
            isAvailable: true,
            stock: 5,
          }),
        }),
      }),
    };

    const service = new OrderService(
      {} as ConstructorParameters<typeof OrderService>[0],
      posterModel as unknown as ConstructorParameters<typeof OrderService>[1],
      {} as ConstructorParameters<typeof OrderService>[2],
      {} as ConstructorParameters<typeof OrderService>[3],
    );

    await expect(
      service.validateOrderItems([
        { posterId, quantity: 2, price: 299.99 },
      ]),
    ).resolves.toEqual({
      validatedItems: [{ posterId, quantity: 2, price: 299.99 }],
      subtotal: 599.98,
    });
  });

  it('throws for invalid quantity', async () => {
    const posterModel = {
      findById: jest.fn().mockReturnValue({
        lean: () => ({
          exec: async () => ({ _id: posterId, title: 'Sunset Poster' }),
        }),
      }),
    };

    const service = new OrderService(
      {} as ConstructorParameters<typeof OrderService>[0],
      posterModel as unknown as ConstructorParameters<typeof OrderService>[1],
      {} as ConstructorParameters<typeof OrderService>[2],
      {} as ConstructorParameters<typeof OrderService>[3],
    );

    await expect(
      service.validateOrderItems([{ posterId, quantity: 0, price: 299.99 }]),
    ).rejects.toThrow(BadRequestException);
  });
});
