import { BadRequestException } from '@nestjs/common';
jest.mock('@nestjs/mongoose', () => ({
  InjectModel: () => () => undefined,
}));
jest.mock('@poster-parlor-api/models', () => ({
  Order: { name: 'Order' },
  OrderStatus: {
    PENDING: 'PENDING',
    PROCESSING: 'PROCESSING',
    SHIPPED: 'SHIPPED',
    DELIVERED: 'DELIVERED',
  },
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
      service.validateOrderItems([{ posterId, quantity: 2, price: 299.99 }]),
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

describe('OrderService.createOrder delivery timing', () => {
  const userId = '507f1f77bcf86cd799439011';
  const posterId = '507f1f77bcf86cd799439012';

  it.each([
    ['COD', false, undefined],
    ['ONLINE', true, 'payment-reference'],
  ])(
    'leaves %s orders pending and does not schedule automatic delivery',
    async (method, expectedIsPaid, transactionId) => {
      jest.useFakeTimers();
      try {
        class FakeOrderModel {
          status!: string;
          isPaid!: boolean;
          paymentDetails!: { method: string };

          constructor(data: Record<string, unknown>) {
            Object.assign(this, data);
          }

          async save() {
            return this;
          }
        }

        const posterModel = {
          findById: jest.fn().mockReturnValue({
            lean: () => ({
              exec: async () => ({
                _id: posterId,
                title: 'Sunset Poster',
                price: 100,
                isAvailable: true,
                stock: 5,
              }),
            }),
          }),
          findByIdAndUpdate: jest.fn().mockResolvedValue(undefined),
        };
        const userModel = {
          findById: jest.fn().mockResolvedValue({
            name: 'Customer',
            email: 'customer@example.com',
          }),
        };
        const service = new OrderService(
          FakeOrderModel as unknown as ConstructorParameters<
            typeof OrderService
          >[0],
          posterModel as unknown as ConstructorParameters<
            typeof OrderService
          >[1],
          userModel as unknown as ConstructorParameters<typeof OrderService>[2],
          {} as ConstructorParameters<typeof OrderService>[3],
        );

        const order = await service.createOrder({
          userId,
          customer: {
            name: 'Customer',
            email: 'customer@example.com',
            phone: '+919999999999',
          },
          items: [{ posterId, quantity: 1, price: 100 }],
          shippingAddress: {
            addressLine1: '1 Main Street',
            city: 'Mumbai',
            state: 'Maharashtra',
            postalCode: '400001',
            country: 'India',
          },
          paymentDetails: {
            method,
            amount: 168,
            currency: 'INR',
            ...(transactionId ? { transactionId } : {}),
          },
        });

        expect(jest.getTimerCount()).toBe(0);
        await jest.runOnlyPendingTimersAsync();
        expect(order.status).toBe('PENDING');
        expect(order.isPaid).toBe(expectedIsPaid);
        expect(order.paymentDetails.method).toBe(method);
      } finally {
        jest.useRealTimers();
      }
    },
  );
});

describe('OrderService.getOrderByUserId', () => {
  const userId = '507f1f77bcf86cd799439011';

  it('does not automatically update delivery status when fetching orders', async () => {
    const orders = [
      { status: 'PENDING', paymentDetails: { method: 'COD' } },
      { status: 'PENDING', paymentDetails: { method: 'ONLINE' } },
    ];
    const updateMany = jest.fn();
    const orderModel = {
      countDocuments: jest
        .fn()
        .mockReturnValue({ exec: async () => orders.length }),
      find: jest.fn().mockReturnValue({
        sort: () => ({
          skip: () => ({
            limit: () => ({ exec: async () => orders }),
          }),
        }),
      }),
      updateMany,
    };

    const service = new OrderService(
      orderModel as unknown as ConstructorParameters<typeof OrderService>[0],
      {} as ConstructorParameters<typeof OrderService>[1],
      {} as ConstructorParameters<typeof OrderService>[2],
      {} as ConstructorParameters<typeof OrderService>[3],
    );

    const result = await service.getOrderByUserId(userId);

    expect(result.orders).toBe(orders);
    expect(orders.map(({ status }) => status)).toEqual(['PENDING', 'PENDING']);
    expect(updateMany).not.toHaveBeenCalled();
  });
});

describe('OrderService order status transitions', () => {
  const orderId = '507f1f77bcf86cd799439011';

  const createService = (
    initialStatus: string,
    method: string,
    isPaid: boolean,
  ) => {
    const order = {
      _id: orderId,
      status: initialStatus,
      isPaid,
      paymentDetails: { method },
    };
    const findOneAndUpdate = jest
      .fn()
      .mockImplementation(
        (filter: { status: string }, update: { $set: { status: string } }) => ({
          exec: async () => {
            if (order.status !== filter.status) return null;
            order.status = update.$set.status;
            return order;
          },
        }),
      );
    const orderModel = {
      findById: jest.fn().mockReturnValue({ exec: async () => order }),
      findOneAndUpdate,
    };
    const service = new OrderService(
      orderModel as unknown as ConstructorParameters<typeof OrderService>[0],
      {} as ConstructorParameters<typeof OrderService>[1],
      {} as ConstructorParameters<typeof OrderService>[2],
      {} as ConstructorParameters<typeof OrderService>[3],
    );

    return { service, order, findOneAndUpdate };
  };

  it.each([
    ['COD', false],
    ['ONLINE', true],
  ])(
    'allows %s orders to be delivered only through explicit sequential transitions',
    async (method, isPaid) => {
      const { service, order } = createService('PENDING', method, isPaid);

      await service.acceptOrder(orderId);
      expect(order.status).toBe('PROCESSING');

      await service.shipOrder(orderId);
      expect(order.status).toBe('SHIPPED');

      await service.markOrderDelivered(orderId);
      expect(order.status).toBe('DELIVERED');
      expect(order.isPaid).toBe(isPaid);
    },
  );

  it('rejects delivery before an order is shipped', async () => {
    const { service, findOneAndUpdate } = createService(
      'PROCESSING',
      'COD',
      false,
    );

    await expect(service.markOrderDelivered(orderId)).rejects.toThrow(
      BadRequestException,
    );
    expect(findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('rejects shipping before an order is processing', async () => {
    const { service, findOneAndUpdate } = createService(
      'PENDING',
      'COD',
      false,
    );

    await expect(service.shipOrder(orderId)).rejects.toThrow(
      BadRequestException,
    );
    expect(findOneAndUpdate).not.toHaveBeenCalled();
  });
});
