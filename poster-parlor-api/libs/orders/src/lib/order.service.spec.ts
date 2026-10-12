import { BadRequestException } from '@nestjs/common';
import { orderService } from './order.service';

describe('orderService.validateOrderItem', () => {
  const posterId = '507f1f77bcf86cd799439011';

  it('returns validated items for a valid order', async () => {
    const posterModel = {
      findById: jest.fn().mockReturnValue({
        lean: () => ({
          exec: async () => ({ _id: posterId, title: 'Sunset Poster' }),
        }),
      }),
    };

    const service = new orderService({} as any, posterModel as any, {} as any);

    await expect(
      service.validateOrderItem([
        { posterId, quantity: 2, price: 299.99 },
      ]),
    ).resolves.toEqual({
      validatedItem: [{ posterId, quantity: 2, price: 299.99 }],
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

    const service = new orderService({} as any, posterModel as any, {} as any);

    await expect(
      service.validateOrderItem([{ posterId, quantity: 0, price: 299.99 }]),
    ).rejects.toThrow(BadRequestException);
  });
});
