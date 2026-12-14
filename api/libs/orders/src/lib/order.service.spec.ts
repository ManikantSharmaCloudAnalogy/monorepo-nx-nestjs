import { BadRequestException, NotFoundException } from '@nestjs/common';
jest.mock('@nestjs/mongoose', () => ({
  InjectModel: () => () => undefined,
}));
jest.mock('@poster-parlor-api/models', () => ({
  Cart: { name: 'Cart' },
  Coupon: { name: 'Coupon' },
  CouponRedemption: { name: 'CouponRedemption' },
  CouponDiscountType: { PERCENTAGE: 'PERCENTAGE', FIXED: 'FIXED' },
  Order: { name: 'Order' },
  PaymentCheckout: { name: 'PaymentCheckout' },
  PaymentCheckoutStatus: {
    CREATED: 'CREATED',
    PAYMENT_FAILED: 'PAYMENT_FAILED',
    PROCESSING: 'PROCESSING',
    COMPLETED: 'COMPLETED',
    REFUNDING: 'REFUNDING',
    REFUNDED: 'REFUNDED',
    REFUND_FAILED: 'REFUND_FAILED',
    RECOVERY_REQUIRED: 'RECOVERY_REQUIRED',
  },
  OrderStatus: {
    PENDING: 'PENDING',
    PROCESSING: 'PROCESSING',
    SHIPPED: 'SHIPPED',
    DELIVERED: 'DELIVERED',
    CANCELLED: 'CANCELLED',
    CANCELLED_REFUNDED: 'CANCELLED_REFUNDED',
    RETURN_REQUESTED: 'RETURN_REQUESTED',
    RETURNED: 'RETURNED',
  },
  OrderTrackingEventType: {
    STATUS: 'STATUS',
    UPDATE: 'UPDATE',
  },
  ReturnRequestType: {
    RETURN: 'RETURN',
    EXCHANGE: 'EXCHANGE',
  },
  ReturnRequestStatus: {
    REQUESTED: 'REQUESTED',
    APPROVED: 'APPROVED',
    REFUNDING: 'REFUNDING',
    MANUAL_REFUND_PENDING: 'MANUAL_REFUND_PENDING',
    REJECTED: 'REJECTED',
    REFUNDED: 'REFUNDED',
    EXCHANGE_PROCESSING: 'EXCHANGE_PROCESSING',
    EXCHANGED: 'EXCHANGED',
  },
  ReturnRequestDecision: {
    ACCEPT: 'ACCEPT',
    REJECT: 'REJECT',
  },
  OrderRefundStatus: {
    PROCESSING: 'PROCESSING',
    REFUNDED: 'REFUNDED',
    FAILED: 'FAILED',
    MANUAL_PENDING: 'MANUAL_PENDING',
  },
  Poster: { name: 'Poster' },
  User: { name: 'User' },
}));
jest.mock('@poster-parlor-api/notifications', () => ({
  OrderEmailNotificationsService: class OrderEmailNotificationsService {},
}));
jest.mock('./payment.service', () => ({
  PaymentService: class PaymentService {},
}));

import { OrderService } from './order.service';
import { Logger } from '@nestjs/common';
import {
  ReturnRequestDecision,
  ReturnRequestType,
} from '@poster-parlor-api/models';

const updateResult = (matchedCount: number) => ({
  exec: jest.fn().mockResolvedValue({ matchedCount }),
});

const createTransactionSession = () => ({
  withTransaction: jest.fn(async (callback: () => Promise<void>) => callback()),
  endSession: jest.fn().mockResolvedValue(undefined),
});

describe('OrderService email notification isolation', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('does not fail an existing flow when enqueueing an order email fails', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const notifications = {
      ensureOrderPlaced: jest
        .fn()
        .mockRejectedValue(new Error('outbox unavailable')),
    };
    const service = new OrderService(
      {} as ConstructorParameters<typeof OrderService>[0],
      {} as ConstructorParameters<typeof OrderService>[1],
      {} as ConstructorParameters<typeof OrderService>[2],
      {} as ConstructorParameters<typeof OrderService>[3],
      notifications as never,
    );
    const order = { _id: 'order-123' } as never;

    await expect(service.ensureOrderPlacedNotification(order)).resolves.toBeUndefined();
    expect(notifications.ensureOrderPlaced).toHaveBeenCalledWith(order);
  });
});

describe('OrderService coupon price breakdown', () => {
  it('calculates tax and free-shipping eligibility from the discounted subtotal', async () => {
    const couponService = {
      validateCoupon: jest.fn().mockResolvedValue({
        couponId: '507f1f77bcf86cd799439012',
        code: 'SAVE100',
        discountType: 'FIXED',
        discountValue: 100,
        discountAmount: 100,
      }),
    };
    const service = new OrderService(
      {} as ConstructorParameters<typeof OrderService>[0],
      {} as ConstructorParameters<typeof OrderService>[1],
      {} as ConstructorParameters<typeof OrderService>[2],
      {} as ConstructorParameters<typeof OrderService>[3],
      undefined,
      undefined,
      couponService as never,
    );

    await expect(
      service.getCouponPriceBreakdown(
        'SAVE100',
        300,
        'Maharashtra',
        '507f1f77bcf86cd799439011',
      ),
    ).resolves.toMatchObject({
      subtotal: 300,
      discountAmount: 100,
      shippingCost: 50,
      taxAmount: 36,
      totalPrice: 286,
      amountUntilFreeShipping: 50,
    });
  });
});

describe('OrderService.processCapturedPayment', () => {
  const checkout = {
    razorpayOrderId: 'razorpay-order',
    userId: { toString: () => 'user-id' },
    items: [{ posterId: 'poster-id', quantity: 1, price: 100 }],
    customer: { name: 'Customer', email: 'customer@example.com', phone: '' },
    shippingAddress: {
      addressLine1: '1 Main Street',
      city: 'Mumbai',
      state: 'Maharashtra',
      postalCode: '400001',
      country: 'India',
    },
    shippingCost: 50,
    taxAmount: 18,
    totalPrice: 168,
    status: 'CREATED',
  };

  it('creates and records an order for a matching captured payment', async () => {
    const savedOrder = { id: 'saved-order' };
    const checkoutModel = {
      findOne: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue(checkout),
      }),
      updateOne: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({ matchedCount: 1 }),
      }),
    };
    const orderModel = {
      findOne: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      }),
    };
    const service = new OrderService(
      orderModel as never,
      {} as never,
      {} as never,
      {} as never,
      undefined,
      checkoutModel as never,
    );
    const createOrder = jest
      .spyOn(service, 'createOrder')
      .mockResolvedValue(savedOrder as never);

    await expect(
      service.processCapturedPayment({
        id: 'payment-id',
        order_id: 'razorpay-order',
        amount: 16800,
        currency: 'INR',
      }),
    ).resolves.toEqual({ status: 'ORDER_CREATED', order: savedOrder });

    expect(createOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-id',
        paymentDetails: expect.objectContaining({
          transactionId: 'payment-id',
          amount: 168,
        }),
      }),
      {
        razorpayPaymentId: 'payment-id',
        razorpayOrderId: 'razorpay-order',
      },
    );
    expect(checkoutModel.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({ razorpayOrderId: 'razorpay-order' }),
      expect.objectContaining({
        $set: { status: 'COMPLETED', paymentId: 'payment-id' },
      }),
    );
  });

  it('does not create another order for a repeated captured payment', async () => {
    const existingOrder = {
      id: 'existing-order',
      customer: { userId: 'user-id' },
    };
    const checkoutModel = {
      findOne: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue(checkout),
      }),
      updateOne: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({ matchedCount: 1 }),
      }),
    };
    const orderModel = {
      findOne: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue(existingOrder),
      }),
    };
    const service = new OrderService(
      orderModel as never,
      {} as never,
      {} as never,
      {} as never,
      undefined,
      checkoutModel as never,
    );
    const createOrder = jest.spyOn(service, 'createOrder');

    await expect(
      service.processCapturedPayment({
        id: 'payment-id',
        order_id: 'razorpay-order',
        amount: 16800,
        currency: 'INR',
      }),
    ).resolves.toEqual({ status: 'ORDER_CREATED', order: existingOrder });

    expect(createOrder).not.toHaveBeenCalled();
  });

  it('rejects a captured payment whose amount differs from checkout', async () => {
    const checkoutModel = {
      findOne: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue(checkout),
      }),
    };
    const service = new OrderService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      undefined,
      checkoutModel as never,
    );

    await expect(
      service.processCapturedPayment({
        id: 'payment-id',
        order_id: 'razorpay-order',
        amount: 100,
        currency: 'INR',
      }),
    ).rejects.toThrow('Captured payment amount does not match the checkout');
  });

  it('claims a checkout once and queues a concurrent different capture for recovery', async () => {
    const processingCheckout = {
      ...checkout,
      status: 'PROCESSING',
      paymentId: 'first-payment',
    };
    const checkoutModel = {
      findOne: jest
        .fn()
        .mockReturnValueOnce({ exec: jest.fn().mockResolvedValue(checkout) })
        .mockReturnValueOnce({
          exec: jest.fn().mockResolvedValue(processingCheckout),
        }),
      updateOne: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({ matchedCount: 0 }),
      }),
    };
    const service = new OrderService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      undefined,
      checkoutModel as never,
    );
    const createOrder = jest.spyOn(service, 'createOrder');

    await expect(
      service.processCapturedPayment({
        id: 'second-payment',
        order_id: 'razorpay-order',
        amount: 16800,
        currency: 'INR',
      }),
    ).resolves.toEqual({ status: 'RECOVERY_REQUIRED' });

    expect(createOrder).not.toHaveBeenCalled();
    expect(checkoutModel.updateOne).toHaveBeenLastCalledWith(
      { razorpayOrderId: 'razorpay-order' },
      { $addToSet: { recoveryPaymentIds: 'second-payment' } },
    );
  });

  it('refunds a captured payment when order creation fails and records the refund', async () => {
    const checkoutModel = {
      findOne: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue(checkout),
      }),
      updateOne: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({ matchedCount: 1 }),
      }),
    };
    const paymentService = {
      refundPayment: jest.fn().mockResolvedValue({ id: 'refund-id' }),
    };
    const service = new OrderService(
      {
        findOne: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(null),
        }),
      } as never,
      {} as never,
      {} as never,
      paymentService as never,
      undefined,
      checkoutModel as never,
    );
    jest
      .spyOn(service, 'createOrder')
      .mockRejectedValue(new Error('Stock changed'));

    await expect(
      service.processCapturedPayment({
        id: 'payment-id',
        order_id: 'razorpay-order',
        amount: 16800,
        currency: 'INR',
      }),
    ).resolves.toEqual({ status: 'REFUNDED' });

    expect(paymentService.refundPayment).toHaveBeenCalledWith(
      'payment-id',
      168,
    );
    expect(checkoutModel.updateOne).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: 'REFUNDING' }),
      expect.objectContaining({
        $set: { status: 'REFUNDED', refundId: 'refund-id' },
      }),
    );
  });

  it('records a failed automatic refund for admin recovery without retrying it', async () => {
    const checkoutModel = {
      findOne: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({
          ...checkout,
          status: 'REFUND_FAILED',
          paymentId: 'payment-id',
        }),
      }),
      updateOne: jest.fn(),
    };
    const paymentService = {
      refundPayment: jest.fn(),
    };
    const service = new OrderService(
      {} as never,
      {} as never,
      {} as never,
      paymentService as never,
      undefined,
      checkoutModel as never,
    );

    await expect(
      service.processCapturedPayment({
        id: 'payment-id',
        order_id: 'razorpay-order',
        amount: 16800,
        currency: 'INR',
      }),
    ).resolves.toEqual({ status: 'RECOVERY_REQUIRED' });

    expect(paymentService.refundPayment).not.toHaveBeenCalled();
    expect(checkoutModel.updateOne).not.toHaveBeenCalled();
  });
});

describe('OrderService.getAdminEarnings', () => {
  it('aggregates paid INR sales, completed refunds, and pending refunds', async () => {
    const execute = jest.fn().mockResolvedValue([{
      grossPosterSales: 1000,
      couponDiscounts: 100,
      refundedPosterSales: 200,
      netPosterEarnings: 700,
      shippingCollected: 150,
      taxCollected: 90,
      paidOrderCount: 3,
      refundedOrderCount: 1,
      pendingRefundPosterSales: 100,
      pendingRefundOrderCount: 1,
    }]);
    const aggregate = jest.fn().mockReturnValue({ exec: execute });
    const service = new OrderService(
      { aggregate } as unknown as ConstructorParameters<typeof OrderService>[0],
      {} as ConstructorParameters<typeof OrderService>[1],
      {} as ConstructorParameters<typeof OrderService>[2],
      {} as ConstructorParameters<typeof OrderService>[3],
    );

    await expect(service.getAdminEarnings()).resolves.toEqual({
      grossPosterSales: 1000,
      couponDiscounts: 100,
      refundedPosterSales: 200,
      netPosterEarnings: 700,
      shippingCollected: 150,
      taxCollected: 90,
      paidOrderCount: 3,
      refundedOrderCount: 1,
      pendingRefundPosterSales: 100,
      pendingRefundOrderCount: 1,
    });

    const pipeline = aggregate.mock.calls[0][0];
    expect(pipeline[0]).toEqual({
      $match: {
        'paymentDetails.currency': 'INR',
        $or: [{ isPaid: true }, { refundStatus: 'REFUNDED' }],
      },
    });
    const sourceProjection = pipeline.find(
      (stage: { $project?: Record<string, any> }) =>
        stage.$project?.['posterSubtotal'],
    );
    expect(sourceProjection.$project['posterSubtotal'].$reduce.input).toEqual({
      $cond: [{ $isArray: '$items' }, '$items', []],
    });
    expect(sourceProjection.$project['shippingCost']).toBe('$shippingCost');
    expect(sourceProjection.$project['taxAmount']).toBe('$taxAmount');
    expect(sourceProjection.$project['couponDiscountAmount']).toBeDefined();
    const groupStage = pipeline.find(
      (stage: { $group?: Record<string, any> }) => stage.$group,
    );
    expect(groupStage.$group['grossShippingCollected']).toEqual({
      $sum: '$shippingCost',
    });
    expect(groupStage.$group['refundedShippingCollected']).toEqual({
      $sum: { $cond: ['$isRefunded', '$shippingCost', 0] },
    });
    expect(groupStage.$group['grossTaxCollected']).toEqual({
      $sum: '$taxAmount',
    });
    expect(groupStage.$group['refundedTaxCollected']).toEqual({
      $sum: { $cond: ['$isRefunded', '$taxAmount', 0] },
    });
    expect(groupStage.$group['pendingRefundPosterSales']).toEqual({
      $sum: { $cond: ['$hasPendingRefund', '$netPosterSubtotal', 0] },
    });
    expect(groupStage.$group['couponDiscounts']).toEqual({
      $sum: '$couponDiscount',
    });
  });

  it('returns zero totals when there are no paid or refunded orders', async () => {
    const aggregate = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue([]),
    });
    const service = new OrderService(
      { aggregate } as unknown as ConstructorParameters<typeof OrderService>[0],
      {} as ConstructorParameters<typeof OrderService>[1],
      {} as ConstructorParameters<typeof OrderService>[2],
      {} as ConstructorParameters<typeof OrderService>[3],
    );

    await expect(service.getAdminEarnings()).resolves.toEqual({
      grossPosterSales: 0,
      couponDiscounts: 0,
      refundedPosterSales: 0,
      netPosterEarnings: 0,
      shippingCollected: 0,
      taxCollected: 0,
      paidOrderCount: 0,
      refundedOrderCount: 0,
      pendingRefundPosterSales: 0,
      pendingRefundOrderCount: 0,
    });
  });

  it('filters by inclusive start and exclusive end order dates', async () => {
    const aggregate = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue([]),
    });
    const service = new OrderService(
      { aggregate } as unknown as ConstructorParameters<typeof OrderService>[0],
      {} as ConstructorParameters<typeof OrderService>[1],
      {} as ConstructorParameters<typeof OrderService>[2],
      {} as ConstructorParameters<typeof OrderService>[3],
    );
    const startDate = new Date('2026-11-15T18:30:00.000Z');
    const endDateExclusive = new Date('2026-11-16T18:30:00.000Z');

    await service.getAdminEarnings(startDate, endDateExclusive);

    expect(aggregate.mock.calls[0][0][0]).toEqual({
      $match: {
        'paymentDetails.currency': 'INR',
        createdAt: { $gte: startDate, $lt: endDateExclusive },
        $or: [{ isPaid: true }, { refundStatus: 'REFUNDED' }],
      },
    });
  });
});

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
        const session = createTransactionSession();
        class FakeOrderModel {
          static db = {
            startSession: jest.fn().mockResolvedValue(session),
          };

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
          updateOne: jest.fn().mockReturnValue(updateResult(1)),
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

        const orderInput = {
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
        };
        const order = await service.createOrder(
          orderInput,
          method === 'ONLINE'
            ? {
                razorpayPaymentId: 'payment-reference',
                razorpayOrderId: 'razorpay-order-reference',
              }
            : undefined,
        );

        expect(jest.getTimerCount()).toBe(0);
        await jest.runOnlyPendingTimersAsync();
        expect(order.status).toBe('PENDING');
        expect(order.isPaid).toBe(expectedIsPaid);
        expect(order.paymentDetails.method).toBe(method);
        expect(session.withTransaction).toHaveBeenCalledTimes(1);
        expect(session.endSession).toHaveBeenCalledTimes(1);
      } finally {
        jest.useRealTimers();
      }
    },
  );
});

describe('OrderService.createOrder stock reservation', () => {
  const firstPosterId = '507f1f77bcf86cd799439012';
  const secondPosterId = '507f1f77bcf86cd799439013';
  const userId = '507f1f77bcf86cd799439011';

  const createOrderInput = (items: { posterId: string; quantity: number }[]) => ({
    userId,
    customer: {
      name: 'Customer',
      email: 'customer@example.com',
      phone: '+919999999999',
    },
    items: items.map((item) => ({ ...item, price: 100 })),
    shippingAddress: {
      addressLine1: '1 Main Street',
      city: 'Mumbai',
      state: 'Maharashtra',
      postalCode: '400001',
      country: 'India',
    },
    paymentDetails: {
      method: 'COD',
      amount: (() => {
        const subtotal =
          100 * items.reduce((sum, item) => sum + item.quantity, 0);
        return subtotal + (subtotal >= 250 ? 0 : 50) + Math.round(subtotal * 0.18);
      })(),
      currency: 'INR',
    },
  });

  const createPosterQuery = (posterId: string) => ({
    lean: () => ({
      exec: async () => ({
        _id: posterId,
        title: `Poster ${posterId}`,
        price: 100,
        isAvailable: true,
        stock: 5,
      }),
    }),
  });

  it('reserves stock with an atomic availability and quantity condition', async () => {
    const session = createTransactionSession();
    class FakeOrderModel {
      static db = {
        startSession: jest.fn().mockResolvedValue(session),
      };

      async save() {
        return this;
      }
    }
    const posterModel = {
      findById: jest.fn().mockReturnValue(createPosterQuery(firstPosterId)),
      updateOne: jest.fn().mockReturnValue(updateResult(1)),
    };
    const service = new OrderService(
      FakeOrderModel as unknown as ConstructorParameters<typeof OrderService>[0],
      posterModel as unknown as ConstructorParameters<typeof OrderService>[1],
      { findById: jest.fn().mockResolvedValue({ name: 'Customer', email: 'customer@example.com' }) } as unknown as ConstructorParameters<typeof OrderService>[2],
      {} as ConstructorParameters<typeof OrderService>[3],
    );

    await service.createOrder(createOrderInput([{ posterId: firstPosterId, quantity: 2 }]));

    expect(posterModel.updateOne).toHaveBeenCalledWith(
      {
        _id: firstPosterId,
        isAvailable: { $ne: false },
        stock: { $gte: 2 },
      },
      { $inc: { stock: -2 } },
      { session },
    );
    expect(session.withTransaction).toHaveBeenCalledTimes(1);
    expect(session.endSession).toHaveBeenCalledTimes(1);
  });

  it('clears the converted cart and cancels its queued reminders after order creation', async () => {
    const session = createTransactionSession();
    class FakeOrderModel {
      static db = {
        startSession: jest.fn().mockResolvedValue(session),
      };
      _id = 'order-123';
      customer: Record<string, unknown>;

      constructor(data: Record<string, unknown>) {
        Object.assign(this, data);
        this.customer = data['customer'] as Record<string, unknown>;
      }

      async save() {
        return this;
      }
    }
    const posterModel = {
      findById: jest.fn().mockReturnValue(createPosterQuery(firstPosterId)),
      updateOne: jest.fn().mockReturnValue(updateResult(1)),
    };
    const cartModel = {
      deleteOne: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({ deletedCount: 1 }),
      }),
    };
    const emailOutbox = {
      cancelQueuedCartReminders: jest.fn().mockResolvedValue(undefined),
    };
    const service = new OrderService(
      FakeOrderModel as unknown as ConstructorParameters<typeof OrderService>[0],
      posterModel as unknown as ConstructorParameters<typeof OrderService>[1],
      {
        findById: jest.fn().mockResolvedValue({
          name: 'Customer',
          email: 'customer@example.com',
        }),
      } as unknown as ConstructorParameters<typeof OrderService>[2],
      {} as ConstructorParameters<typeof OrderService>[3],
      undefined,
      undefined,
      undefined,
      cartModel as never,
      emailOutbox as never,
    );

    await service.createOrder(
      createOrderInput([{ posterId: firstPosterId, quantity: 1 }]),
    );

    expect(cartModel.deleteOne).toHaveBeenCalledWith({ userId });
    expect(emailOutbox.cancelQueuedCartReminders).toHaveBeenCalledWith(userId);
  });

  it('revalidates and atomically records coupon use with the discounted order total', async () => {
    const session = createTransactionSession();
    let savedOrder: Record<string, unknown> | undefined;
    class FakeOrderModel {
      static db = {
        startSession: jest.fn().mockResolvedValue(session),
      };
      _id = { toString: () => '507f1f77bcf86cd799439014' };
      customer: Record<string, unknown>;

      constructor(data: Record<string, unknown>) {
        Object.assign(this, data);
        this.customer = data['customer'] as Record<string, unknown>;
      }

      async save() {
        savedOrder = this as unknown as Record<string, unknown>;
        return this;
      }
    }
    const couponValidation = {
      couponId: '507f1f77bcf86cd799439015',
      code: 'SAVE20',
      discountType: 'PERCENTAGE',
      discountValue: 20,
      discountAmount: 20,
    };
    const couponService = {
      validateCoupon: jest.fn().mockResolvedValue(couponValidation),
      redeemCoupon: jest.fn().mockResolvedValue(undefined),
    };
    const posterModel = {
      findById: jest.fn().mockReturnValue(createPosterQuery(firstPosterId)),
      updateOne: jest.fn().mockReturnValue(updateResult(1)),
    };
    const service = new OrderService(
      FakeOrderModel as unknown as ConstructorParameters<typeof OrderService>[0],
      posterModel as unknown as ConstructorParameters<typeof OrderService>[1],
      { findById: jest.fn().mockResolvedValue({ name: 'Customer', email: 'customer@example.com' }) } as unknown as ConstructorParameters<typeof OrderService>[2],
      {} as ConstructorParameters<typeof OrderService>[3],
      undefined,
      undefined,
      couponService as never,
    );
    const orderInput = {
      ...createOrderInput([{ posterId: firstPosterId, quantity: 1 }]),
      couponCode: 'SAVE20',
      paymentDetails: {
        method: 'COD',
        amount: 144,
        currency: 'INR',
      },
    };

    const order = await service.createOrder(orderInput);

    expect(order.totalPrice).toBe(144);
    expect(order.taxAmount).toBe(14);
    expect(order.coupon).toMatchObject({
      code: 'SAVE20',
      discountAmount: 20,
    });
    expect(couponService.redeemCoupon).toHaveBeenCalledWith(
      couponValidation,
      userId,
      expect.anything(),
      session,
      true,
    );
    expect(savedOrder).toBeDefined();
    expect(session.withTransaction).toHaveBeenCalledTimes(1);
  });

  it('rejects an online order without verified payment before reserving stock', async () => {
    const startSession = jest.fn();
    class FakeOrderModel {
      static db = { startSession };
    }
    const posterModel = {
      findById: jest.fn().mockReturnValue(createPosterQuery(firstPosterId)),
      updateOne: jest.fn().mockReturnValue(updateResult(1)),
    };
    const service = new OrderService(
      FakeOrderModel as unknown as ConstructorParameters<typeof OrderService>[0],
      posterModel as unknown as ConstructorParameters<typeof OrderService>[1],
      { findById: jest.fn() } as unknown as ConstructorParameters<typeof OrderService>[2],
      {} as ConstructorParameters<typeof OrderService>[3],
    );
    const orderInput = {
      ...createOrderInput([{ posterId: firstPosterId, quantity: 1 }]),
      paymentDetails: {
        method: 'ONLINE',
        amount: 168,
        currency: 'INR',
        transactionId: 'forged-payment-reference',
      },
    };

    await expect(service.createOrder(orderInput)).rejects.toThrow(
      'Online orders require verified payment details',
    );

    expect(startSession).not.toHaveBeenCalled();
    expect(posterModel.findById).not.toHaveBeenCalled();
    expect(posterModel.updateOne).not.toHaveBeenCalled();
  });

  it('aborts all reservations when a later item cannot be reserved', async () => {
    let orderSaved = false;
    const session = createTransactionSession();
    class FakeOrderModel {
      static db = {
        startSession: jest.fn().mockResolvedValue(session),
      };

      async save() {
        orderSaved = true;
        return this;
      }
    }
    const posterModel = {
      findById: jest
        .fn()
        .mockReturnValueOnce(createPosterQuery(firstPosterId))
        .mockReturnValueOnce(createPosterQuery(secondPosterId)),
      updateOne: jest
        .fn()
        .mockReturnValueOnce(updateResult(1))
        .mockReturnValueOnce(updateResult(0)),
    };
    const service = new OrderService(
      FakeOrderModel as unknown as ConstructorParameters<typeof OrderService>[0],
      posterModel as unknown as ConstructorParameters<typeof OrderService>[1],
      { findById: jest.fn().mockResolvedValue({ name: 'Customer', email: 'customer@example.com' }) } as unknown as ConstructorParameters<typeof OrderService>[2],
      {} as ConstructorParameters<typeof OrderService>[3],
    );

    await expect(
      service.createOrder(
        createOrderInput([
          { posterId: firstPosterId, quantity: 2 },
          { posterId: secondPosterId, quantity: 1 },
        ]),
      ),
    ).rejects.toThrow(BadRequestException);

    expect(posterModel.updateOne).toHaveBeenCalledTimes(2);
    expect(orderSaved).toBe(false);
    expect(session.withTransaction).toHaveBeenCalledTimes(1);
    expect(session.endSession).toHaveBeenCalledTimes(1);
  });

  it('aborts the stock reservation if saving the order fails', async () => {
    const session = createTransactionSession();
    class FakeOrderModel {
      static db = {
        startSession: jest.fn().mockResolvedValue(session),
      };

      async save() {
        throw new Error('database unavailable');
      }
    }
    const posterModel = {
      findById: jest.fn().mockReturnValue(createPosterQuery(firstPosterId)),
      updateOne: jest
        .fn()
        .mockReturnValueOnce(updateResult(1)),
    };
    const service = new OrderService(
      FakeOrderModel as unknown as ConstructorParameters<typeof OrderService>[0],
      posterModel as unknown as ConstructorParameters<typeof OrderService>[1],
      { findById: jest.fn().mockResolvedValue({ name: 'Customer', email: 'customer@example.com' }) } as unknown as ConstructorParameters<typeof OrderService>[2],
      {} as ConstructorParameters<typeof OrderService>[3],
    );

    await expect(
      service.createOrder(createOrderInput([{ posterId: firstPosterId, quantity: 2 }])),
    ).rejects.toThrow('database unavailable');

    expect(posterModel.updateOne).toHaveBeenCalledTimes(1);
    expect(session.withTransaction).toHaveBeenCalledTimes(1);
    expect(session.endSession).toHaveBeenCalledTimes(1);
  });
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
    notifications?: { orderAccepted?: jest.Mock; orderShipped?: jest.Mock },
  ) => {
    const order = {
      _id: orderId,
      status: initialStatus,
      isPaid,
      paymentDetails: { method },
      trackingEvents: [] as Record<string, unknown>[],
    };
    const findOneAndUpdate = jest
      .fn()
      .mockImplementation(
        (
          filter: {
            status?: string;
            'paymentDetails.method'?: string;
            isPaid?: boolean;
          },
          update: {
            $set: { status?: string; isPaid?: boolean };
            $push?: { trackingEvents: Record<string, unknown> };
          },
        ) => ({
          exec: async () => {
            if (order.status !== filter.status) return null;
            if (
              filter['paymentDetails.method'] &&
              order.paymentDetails.method !== filter['paymentDetails.method']
            ) {
              return null;
            }
            if (filter.isPaid !== undefined && order.isPaid !== filter.isPaid) {
              return null;
            }
            if (update.$set.status) order.status = update.$set.status;
            if (update.$set.isPaid !== undefined) {
              order.isPaid = update.$set.isPaid;
            }
            if (update.$push) {
              order.trackingEvents.push(update.$push.trackingEvents);
            }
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
      notifications as never,
    );

    return { service, order, findOneAndUpdate, notifications };
  };

  it('queues an acceptance email only after the status transition succeeds', async () => {
    const notifications = { orderAccepted: jest.fn().mockResolvedValue(undefined) };
    const { service, order } = createService(
      'PENDING',
      'ONLINE',
      true,
      notifications,
    );

    await service.acceptOrder(orderId);

    expect(order.status).toBe('PROCESSING');
    expect(notifications.orderAccepted).toHaveBeenCalledWith(order);
  });

  it('queues a shipment email only after the status transition succeeds', async () => {
    const notifications = { orderShipped: jest.fn().mockResolvedValue(undefined) };
    const { service, order } = createService(
      'PROCESSING',
      'ONLINE',
      true,
      notifications,
    );

    await service.shipOrder(orderId, {
      location: 'Jaipur distribution center',
      latitude: 26.9124,
      longitude: 75.7873,
    });

    expect(order.status).toBe('SHIPPED');
    expect(notifications.orderShipped).toHaveBeenCalledWith(order);
  });

  it.each([
    ['COD', false, true],
    ['ONLINE', true, true],
  ])(
    'allows %s orders to be delivered only through explicit sequential transitions',
    async (method, initiallyPaid, isPaidAfterDelivery) => {
      const shipmentTracking = {
        location: 'Jaipur distribution center',
        latitude: 26.9124,
        longitude: 75.7873,
      };
      const deliveryTracking = {
        location: 'Customer delivery address',
        latitude: 26.9001,
        longitude: 75.8002,
      };
      const { service, order } = createService(
        'PENDING',
        method,
        initiallyPaid,
      );

      await service.acceptOrder(orderId);
      expect(order.status).toBe('PROCESSING');

      await service.shipOrder(orderId, shipmentTracking);
      expect(order.status).toBe('SHIPPED');
      expect(order.trackingEvents).toHaveLength(1);
      expect(order.trackingEvents[0]).toEqual(
        expect.objectContaining({
          type: 'STATUS',
          status: 'SHIPPED',
          message: 'Your order has been shipped.',
          location: shipmentTracking.location,
          coordinates: {
            latitude: shipmentTracking.latitude,
            longitude: shipmentTracking.longitude,
          },
        }),
      );

      await service.markOrderDelivered(
        orderId,
        deliveryTracking,
        method === 'COD',
      );
      expect(order.status).toBe('DELIVERED');
      expect(order.isPaid).toBe(isPaidAfterDelivery);
      expect(order.trackingEvents).toHaveLength(2);
      expect(order.trackingEvents[1]).toEqual(
        expect.objectContaining({
          type: 'STATUS',
          status: 'DELIVERED',
          message: 'Your order has been delivered.',
          location: deliveryTracking.location,
          coordinates: {
            latitude: deliveryTracking.latitude,
            longitude: deliveryTracking.longitude,
          },
        }),
      );
    },
  );

  it.each([
    'Parcel is out for delivery',
    'Parcel is OUT FOR DELIVERY',
    'Parcel is out of delivery',
    'Parcel is OUT OF DELIVERY',
  ])('allows the out-for-delivery update "%s"', async (message) => {
    const order = {
      _id: orderId,
      status: 'SHIPPED',
      trackingEvents: [] as Record<string, unknown>[],
    };
    const orderModel = {
      findById: jest.fn().mockReturnValue({ exec: async () => order }),
      findOneAndUpdate: jest.fn().mockReturnValue({
        exec: async () => order,
      }),
    };
    const service = new OrderService(
      orderModel as unknown as ConstructorParameters<typeof OrderService>[0],
      {} as ConstructorParameters<typeof OrderService>[1],
      {} as ConstructorParameters<typeof OrderService>[2],
      {} as ConstructorParameters<typeof OrderService>[3],
    );

    await expect(
      service.addTrackingEvent(orderId, { message }),
    ).resolves.toBe(order);
  });

  it('rejects delivery before an order is shipped', async () => {
    const { service, findOneAndUpdate } = createService(
      'PROCESSING',
      'COD',
      false,
    );

    await expect(
      service.markOrderDelivered(orderId, {
        location: 'Delivery location',
        latitude: 26.9,
        longitude: 75.8,
      }),
    ).rejects.toThrow(
      BadRequestException,
    );
    expect(findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('does not ship an order when milestone location data is invalid', async () => {
    const { service, findOneAndUpdate } = createService(
      'PROCESSING',
      'ONLINE',
      true,
    );

    await expect(
      service.shipOrder(orderId, {
        location: ' ',
        latitude: 26.9,
        longitude: 75.8,
      }),
    ).rejects.toThrow(BadRequestException);
    expect(findOneAndUpdate).not.toHaveBeenCalled();
  });

  describe('OrderService tracking', () => {
    const orderId = '507f1f77bcf86cd799439011';
    const userId = '507f1f77bcf86cd799439012';

    it('appends tracking updates using the current order status', async () => {
      const order = {
        _id: orderId,
        status: 'SHIPPED',
        trackingEvents: [] as Record<string, unknown>[],
      };
      const findOneAndUpdate = jest.fn().mockImplementation(
        (
          filter: { _id: string; status: string },
          update: { $push: { trackingEvents: Record<string, unknown> } },
        ) => ({
          exec: async () => {
            if (filter.status !== order.status) return null;
            order.trackingEvents.push(update.$push.trackingEvents);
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

      await service.addTrackingEvent(orderId, {
        message: 'Courier picked up the parcel',
        location: 'Jaipur',
        latitude: 26.9124,
        longitude: 75.7873,
      });

      expect(findOneAndUpdate).toHaveBeenCalledWith(
        { _id: orderId, status: 'SHIPPED' },
        {
          $push: {
            trackingEvents: expect.objectContaining({
              type: 'UPDATE',
              status: 'SHIPPED',
              message: 'Courier picked up the parcel',
              location: 'Jaipur',
              coordinates: { latitude: 26.9124, longitude: 75.7873 },
            }),
          },
        },
        { returnDocument: 'after', runValidators: true },
      );
      expect(order.trackingEvents).toHaveLength(1);
    });

    it('rejects tracking updates unless both coordinates are supplied', async () => {
      const service = new OrderService(
        {} as ConstructorParameters<typeof OrderService>[0],
        {} as ConstructorParameters<typeof OrderService>[1],
        {} as ConstructorParameters<typeof OrderService>[2],
        {} as ConstructorParameters<typeof OrderService>[3],
      );

      await expect(
        service.addTrackingEvent(orderId, {
          message: 'Courier picked up the parcel',
          latitude: 26.9124,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it.each([
      'ship',
      'ships',
      'shipped',
      'shipping',
      'shipment',
      'shipments',
      'delivering',
      'delivered',
      'delivery',
      'deliveries',
    ])(
      'rejects status keyword "%s" in a manual tracking message',
      async (keyword) => {
        const service = new OrderService(
          {} as ConstructorParameters<typeof OrderService>[0],
          {} as ConstructorParameters<typeof OrderService>[1],
          {} as ConstructorParameters<typeof OrderService>[2],
          {} as ConstructorParameters<typeof OrderService>[3],
        );

        await expect(
          service.addTrackingEvent(orderId, {
            message: `Parcel is ${keyword}`,
          }),
        ).rejects.toThrow(
          'Tracking updates cannot include shipping or delivery status terms',
        );
      },
    );

    it('does not allow tracking updates before an order is shipped', async () => {
      const order = { _id: orderId, status: 'PROCESSING', trackingEvents: [] };
      const findOneAndUpdate = jest.fn();
      const service = new OrderService(
        {
          findById: jest.fn().mockReturnValue({ exec: async () => order }),
          findOneAndUpdate,
        } as unknown as ConstructorParameters<typeof OrderService>[0],
        {} as ConstructorParameters<typeof OrderService>[1],
        {} as ConstructorParameters<typeof OrderService>[2],
        {} as ConstructorParameters<typeof OrderService>[3],
      );

      await expect(
        service.addTrackingEvent(orderId, {
          message: 'Courier picked up the parcel',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(findOneAndUpdate).not.toHaveBeenCalled();
    });

    it('does not allow manual tracking updates after delivery', async () => {
      const order = { _id: orderId, status: 'DELIVERED', trackingEvents: [] };
      const findOneAndUpdate = jest.fn();
      const service = new OrderService(
        {
          findById: jest.fn().mockReturnValue({ exec: async () => order }),
          findOneAndUpdate,
        } as unknown as ConstructorParameters<typeof OrderService>[0],
        {} as ConstructorParameters<typeof OrderService>[1],
        {} as ConstructorParameters<typeof OrderService>[2],
        {} as ConstructorParameters<typeof OrderService>[3],
      );

      await expect(
        service.addTrackingEvent(orderId, {
          message: 'Parcel reached the local hub',
        }),
      ).rejects.toThrow(
        'Tracking updates are only available after shipping and before delivery',
      );
      expect(findOneAndUpdate).not.toHaveBeenCalled();
    });

    it('returns tracking data only when the requesting user owns the order', async () => {
      const trackingEvents = [{ status: 'SHIPPED', message: 'On the way' }];
      const order = {
        status: 'SHIPPED',
        trackingNumber: 'TRACK-123',
        trackingEvents,
      };
      const findOne = jest.fn().mockReturnValue({
        select: () => ({ exec: async () => order }),
      });
      const service = new OrderService(
        { findOne } as unknown as ConstructorParameters<typeof OrderService>[0],
        {} as ConstructorParameters<typeof OrderService>[1],
        {} as ConstructorParameters<typeof OrderService>[2],
        {} as ConstructorParameters<typeof OrderService>[3],
      );

      await expect(service.getOrderTracking(orderId, userId)).resolves.toEqual({
        status: 'SHIPPED',
        trackingNumber: 'TRACK-123',
        trackingEvents,
      });
      expect(findOne).toHaveBeenCalledWith({
        _id: orderId,
        'customer.userId': userId,
      });
    });

    it('returns not found when the user does not own the order', async () => {
      const service = new OrderService(
        {
          findOne: jest.fn().mockReturnValue({
            select: () => ({ exec: async () => null }),
          }),
        } as unknown as ConstructorParameters<typeof OrderService>[0],
        {} as ConstructorParameters<typeof OrderService>[1],
        {} as ConstructorParameters<typeof OrderService>[2],
        {} as ConstructorParameters<typeof OrderService>[3],
      );

      await expect(
        service.getOrderTracking(orderId, userId),
      ).rejects.toThrow(NotFoundException);
    });
  });

  it('requires COD payment confirmation before delivery', async () => {
    const { service, findOneAndUpdate } = createService('SHIPPED', 'COD', false);

    await expect(
      service.markOrderDelivered(orderId, {
        location: 'Delivery location',
        latitude: 26.9,
        longitude: 75.8,
      }),
    ).rejects.toThrow(
      'COD payment must be confirmed before marking the order delivered',
    );
    expect(findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('marks an already-delivered unpaid COD order as paid when confirmed', async () => {
    const { service, order } = createService('DELIVERED', 'COD', false);

    const updatedOrder = await service.markCodPaymentReceived(orderId);

    expect(updatedOrder.isPaid).toBe(true);
    expect(updatedOrder.status).toBe('DELIVERED');
  });

  it('rejects COD payment confirmation for an online order', async () => {
    const { service } = createService('DELIVERED', 'ONLINE', true);

    await expect(service.markCodPaymentReceived(orderId)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('rejects shipping before an order is processing', async () => {
    const { service, findOneAndUpdate } = createService(
      'PENDING',
      'COD',
      false,
    );

    await expect(
      service.shipOrder(orderId, {
        location: 'Shipment location',
        latitude: 26.9,
        longitude: 75.8,
      }),
    ).rejects.toThrow(
      BadRequestException,
    );
    expect(findOneAndUpdate).not.toHaveBeenCalled();
  });
});

describe('OrderService customer cancellation', () => {
  const orderId = '507f1f77bcf86cd799439011';
  const userId = '507f1f77bcf86cd799439012';
  const posterId = '507f1f77bcf86cd799439013';

  const createCancellationService = ({
    initialStatus = 'PROCESSING',
    method = 'COD',
    isPaid = false,
    ownerId = userId,
    refundSucceeds = true,
    failStockCompletionOnce = false,
  }: {
    initialStatus?: string;
    method?: string;
    isPaid?: boolean;
    ownerId?: string;
    refundSucceeds?: boolean;
    failStockCompletionOnce?: boolean;
  } = {}) => {
    const order = {
      _id: orderId,
      status: initialStatus,
      isPaid,
      customer: { userId: ownerId },
      items: [{ posterId, quantity: 2 }],
      paymentDetails: {
        method,
        transactionId: method === 'ONLINE' ? 'payment-reference' : undefined,
      },
      totalPrice: 500,
      cancelledByCustomer: false,
      stockRestored: false,
      refundStatus: undefined as string | undefined,
      refundId: undefined as string | undefined,
      refundCompletedAt: undefined as Date | undefined,
    };
    let shouldFailStockCompletion = failStockCompletionOnce;
    const findOneAndUpdate = jest.fn().mockImplementation(
      (
        filter: {
          status?: string | { $in: string[] };
          'customer.userId'?: string;
          isPaid?: boolean;
          'paymentDetails.method'?: string;
          refundStatus?: string | { $ne: string };
          stockRestored?: boolean | { $ne: boolean };
          cancelledByCustomer?: boolean;
        },
        update: { $set: Record<string, unknown> },
      ) => ({
        exec: async () => {
          if (typeof filter.status === 'object' && filter.status !== null) {
            if (!filter.status.$in.includes(order.status)) return null;
            if (
              filter['customer.userId'] &&
              filter['customer.userId'] !== order.customer.userId
            ) {
              return null;
            }
          } else if (filter.status && filter.status !== order.status) {
            return null;
          }
          if (filter.isPaid !== undefined && filter.isPaid !== order.isPaid) {
            return null;
          }
          if (
            filter['paymentDetails.method'] &&
            filter['paymentDetails.method'] !== order.paymentDetails.method
          ) {
            return null;
          }
          if (
            filter.refundStatus === 'PROCESSING' &&
            order.refundStatus !== 'PROCESSING'
          ) {
            return null;
          }
          if (
            filter.stockRestored === true &&
            order.stockRestored !== true
          ) {
            return null;
          }
          if (
            typeof filter.stockRestored === 'object' &&
            filter.stockRestored.$ne === true &&
            order.stockRestored === true
          ) {
            return null;
          }
          if (
            filter.cancelledByCustomer !== undefined &&
            filter.cancelledByCustomer !== order.cancelledByCustomer
          ) {
            return null;
          }
          if (
            shouldFailStockCompletion &&
            update.$set['stockRestored'] === true
          ) {
            shouldFailStockCompletion = false;
            return null;
          }
          if (update.$set['status']) {
            order.status = update.$set['status'] as string;
          }
          if (update.$set['isPaid'] !== undefined) {
            order.isPaid = update.$set['isPaid'] as boolean;
          }
          if (update.$set['refundStatus']) {
            order.refundStatus = update.$set['refundStatus'] as string;
          }
          if (update.$set['refundId']) {
            order.refundId = update.$set['refundId'] as string;
          }
          if (update.$set['refundCompletedAt']) {
            order.refundCompletedAt =
              update.$set['refundCompletedAt'] as Date;
          }
          if (update.$set['cancelledByCustomer'] !== undefined) {
            order.cancelledByCustomer =
              update.$set['cancelledByCustomer'] as boolean;
          }
          if (update.$set['stockRestored'] !== undefined) {
            order.stockRestored = update.$set['stockRestored'] as boolean;
          }
          return order;
        },
      }),
    );
    const orderModel = {
      findOneAndUpdate,
      updateOne: jest.fn().mockImplementation(
        (_filter: unknown, update: { $set: Record<string, unknown> }) => ({
          exec: async () => {
            order.refundStatus = update.$set['refundStatus'] as string;
            return { matchedCount: 1 };
          },
        }),
      ),
      exists: jest.fn().mockImplementation((filter: Record<string, unknown>) => ({
        exec: async () => {
          if ('customer.userId' in filter) {
            return filter['customer.userId'] === order.customer.userId;
          }
          if (filter['stockRestored'] === true) {
            return order.status === 'CANCELLED' && order.stockRestored;
          }
          return false;
        },
      })),
    };
    const restoredOrderIds = new Set<string>();
    let stock = 10;
    const posterModel = {
      updateOne: jest.fn().mockImplementation(
        (
          filter: { _id: string; stockRestorationOrderIds: { $ne: string } },
          update: {
            $inc: { stock: number };
            $addToSet: { stockRestorationOrderIds: string };
          },
        ) => ({
          exec: async () => {
            const restorationId = filter.stockRestorationOrderIds.$ne;
            if (restoredOrderIds.has(restorationId)) {
              return { matchedCount: 0 };
            }
            stock += update.$inc.stock;
            restoredOrderIds.add(update.$addToSet.stockRestorationOrderIds);
            return { matchedCount: 1 };
          },
        }),
      ),
      exists: jest.fn().mockImplementation(
        (filter: { _id: string; stockRestorationOrderIds: string }) => ({
          exec: async () =>
            filter._id === posterId &&
            restoredOrderIds.has(filter.stockRestorationOrderIds),
        }),
      ),
    };
    const paymentService = {
      refundPayment: jest.fn().mockImplementation(() =>
        refundSucceeds
          ? Promise.resolve({ id: 'refund-reference' })
          : Promise.reject(new Error('Refund provider error')),
      ),
    };
    const service = new OrderService(
      orderModel as unknown as ConstructorParameters<typeof OrderService>[0],
      posterModel as unknown as ConstructorParameters<typeof OrderService>[1],
      {} as ConstructorParameters<typeof OrderService>[2],
      paymentService as unknown as ConstructorParameters<typeof OrderService>[3],
    );

    return {
      service,
      order,
      orderModel,
      posterModel,
      paymentService,
      getStock: () => stock,
    };
  };

  it.each(['PENDING', 'PROCESSING', 'SHIPPED'])(
    'allows the owner to cancel a %s order and restores stock once',
    async (status) => {
      const { service, order, posterModel, paymentService, getStock } =
        createCancellationService({ initialStatus: status });

      await service.cancelUserOrder(orderId, userId);

      expect(order.status).toBe('CANCELLED');
      expect(order.stockRestored).toBe(true);
      expect(posterModel.updateOne).toHaveBeenCalledTimes(1);
      expect(posterModel.updateOne).toHaveBeenCalledWith(
        { _id: posterId, stockRestorationOrderIds: { $ne: orderId } },
        {
          $inc: { stock: 2 },
          $addToSet: { stockRestorationOrderIds: orderId },
        },
      );
      expect(getStock()).toBe(12);
      expect(paymentService.refundPayment).not.toHaveBeenCalled();
    },
  );

  it('refunds a paid online cancellation while keeping its status CANCELLED', async () => {
    const { service, order, paymentService } = createCancellationService({
      initialStatus: 'SHIPPED',
      method: 'ONLINE',
      isPaid: true,
    });

    await service.cancelUserOrder(orderId, userId);

    expect(order.status).toBe('CANCELLED');
    expect(order.isPaid).toBe(false);
    expect(order.refundStatus).toBe('REFUNDED');
    expect(order.refundId).toBe('refund-reference');
    expect(order.refundCompletedAt).toBeInstanceOf(Date);
    expect(paymentService.refundPayment).toHaveBeenCalledWith(
      'payment-reference',
      500,
    );
  });

  it('can safely resume stock restoration without adding stock twice', async () => {
    const { service, order, posterModel, getStock } = createCancellationService({
      failStockCompletionOnce: true,
    });

    await expect(service.cancelUserOrder(orderId, userId)).rejects.toThrow(
      'stock restoration could not be confirmed',
    );
    expect(order.status).toBe('CANCELLED');
    expect(order.stockRestored).toBe(false);
    expect(getStock()).toBe(12);

    await service.cancelUserOrder(orderId, userId);

    expect(order.stockRestored).toBe(true);
    expect(posterModel.updateOne).toHaveBeenCalledTimes(2);
    expect(getStock()).toBe(12);
  });

  it('records failed online refunds for administrator retry', async () => {
    const { service, order, paymentService } = createCancellationService({
      method: 'ONLINE',
      isPaid: true,
      refundSucceeds: false,
    });

    await expect(service.cancelUserOrder(orderId, userId)).rejects.toThrow(
      'Order was cancelled, but the refund failed',
    );
    expect(order.status).toBe('CANCELLED');
    expect(order.isPaid).toBe(true);
    expect(order.refundStatus).toBe('FAILED');

    paymentService.refundPayment.mockResolvedValueOnce({
      id: 'retried-refund-reference',
    });
    await service.refundCancelledOrder(orderId);

    expect(order.status).toBe('CANCELLED');
    expect(order.isPaid).toBe(false);
    expect(order.refundStatus).toBe('REFUNDED');
    expect(order.refundId).toBe('retried-refund-reference');
  });

  it('does not cancel or restock another customer’s order', async () => {
    const { service, orderModel, posterModel } = createCancellationService({
      ownerId: '507f1f77bcf86cd799439099',
    });

    await expect(service.cancelUserOrder(orderId, userId)).rejects.toThrow(
      'Order with ID',
    );
    expect(posterModel.updateOne).not.toHaveBeenCalled();
    expect(orderModel.findOneAndUpdate).toHaveBeenCalledTimes(2);
  });
});

describe('OrderService return and exchange requests', () => {
  const orderId = '507f1f77bcf86cd799439011';
  const userId = '507f1f77bcf86cd799439012';
  const posterId = '507f1f77bcf86cd799439013';

  it('starts replacement processing immediately when an exchange is accepted', async () => {
    const approvedExchange = {
      status: 'RETURN_REQUESTED',
      returnRequest: {
        type: ReturnRequestType.EXCHANGE,
        status: 'APPROVED',
      },
    };
    const processingExchange = {
      ...approvedExchange,
      status: 'PROCESSING',
      returnRequest: {
        ...approvedExchange.returnRequest,
        status: 'EXCHANGED',
      },
    };
    const { service, orderModel } = createService();
    orderModel.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue(approvedExchange),
    });
    const completeExchange = jest
      .spyOn(service, 'completeExchangeRequest')
      .mockResolvedValue(processingExchange as never);

    await expect(
      service.resolveReturnRequest(
        orderId,
        ReturnRequestDecision.ACCEPT,
      ),
    ).resolves.toBe(processingExchange);

    expect(completeExchange).toHaveBeenCalledWith(orderId);
    expect(orderModel.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: orderId,
        status: 'RETURN_REQUESTED',
        $or: expect.arrayContaining([
          { 'returnRequest.status': 'REQUESTED' },
          expect.objectContaining({
            'returnRequest.type': 'EXCHANGE',
            'returnRequest.status': {
              $in: ['APPROVED', 'EXCHANGE_PROCESSING'],
            },
          }),
        ]),
      }),
      expect.objectContaining({
        $set: expect.objectContaining({
          'returnRequest.status': 'APPROVED',
        }),
      }),
      { returnDocument: 'after' },
    );
  });

  const createService = (
    orderOverrides: Record<string, unknown> = {},
    options: {
      testMode?: boolean;
      find?: jest.Mock;
      updateMany?: jest.Mock;
      backfillPaymentIds?: jest.Mock;
    } = {},
  ) => {
    const order = {
      _id: orderId,
      customer: { userId },
      status: 'DELIVERED',
      isPaid: true,
      paymentDetails: {
        method: 'ONLINE',
        transactionId: 'payment-reference',
      },
      totalPrice: 299,
      items: [{ posterId, quantity: 2, price: 299 }],
      trackingEvents: [
        {
          type: 'STATUS',
          status: 'DELIVERED',
          timestamp: new Date(Date.now() - 60_000),
        },
      ],
      ...orderOverrides,
    };
    const orderModel = {
      collection: {
        createIndex: jest.fn().mockResolvedValue('uniq_order_payment_idempotency'),
        updateMany:
          options.backfillPaymentIds ??
          jest.fn().mockResolvedValue({ modifiedCount: 0 }),
      },
      findById: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue(order),
      }),
      findOne: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue(order),
      }),
      find:
        options.find ??
        jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue([]),
        }),
      findOneAndUpdate: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue(order),
      }),
      updateOne: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({ matchedCount: 1 }),
      }),
      updateMany:
        options.updateMany ??
        jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue({ modifiedCount: 0 }),
        }),
    };
    const posterModel = {
      findById: jest.fn().mockReturnValue({
        lean: () => ({
          exec: jest.fn().mockResolvedValue({
            _id: '507f1f77bcf86cd799439014',
            price: 299,
            stock: 5,
            isAvailable: true,
          }),
        }),
      }),
      updateOne: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue({ matchedCount: 1 }),
      }),
      exists: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      }),
    };
    const paymentService = {
      isTestMode: jest.fn().mockReturnValue(options.testMode ?? false),
      refundPayment: jest.fn().mockResolvedValue({ id: 'real-refund-id' }),
    };
    const service = new OrderService(
      orderModel as unknown as ConstructorParameters<typeof OrderService>[0],
      posterModel as unknown as ConstructorParameters<typeof OrderService>[1],
      {} as ConstructorParameters<typeof OrderService>[2],
      paymentService as unknown as ConstructorParameters<typeof OrderService>[3],
    );
    return { service, order, orderModel, posterModel, paymentService };
  };

  it('creates a return request only for the owning customer and atomically claims the delivered order', async () => {
    const { service, orderModel } = createService();

    await service.requestReturn(orderId, userId, '  Damaged print  ');

    expect(orderModel.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: orderId,
        status: 'DELIVERED',
      }),
      expect.objectContaining({
        $set: expect.objectContaining({
          status: 'RETURN_REQUESTED',
          returnRequest: expect.objectContaining({
            message: 'Damaged print',
            type: 'RETURN',
            status: 'REQUESTED',
          }),
        }),
      }),
      expect.objectContaining({
        returnDocument: 'after',
        runValidators: true,
      }),
    );
  });

  it('rejects a return after the seven-day window', async () => {
    const { service, orderModel } = createService({
      trackingEvents: [
        {
          type: 'STATUS',
          status: 'DELIVERED',
          timestamp: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
        },
      ],
    });

    await expect(
      service.requestReturn(orderId, userId, 'Too late'),
    ).rejects.toThrow('7-day return and exchange window has expired');
    expect(orderModel.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('rejects exchanges for a different-price replacement', async () => {
    const { service, orderModel, posterModel } = createService();
    posterModel.findById.mockReturnValue({
      lean: () => ({
        exec: jest.fn().mockResolvedValue({
          _id: '507f1f77bcf86cd799439014',
          price: 350,
          stock: 5,
          isAvailable: true,
        }),
      }),
    });

    await expect(
      service.requestReturn(
        orderId,
        userId,
        'Exchange requested',
        ReturnRequestType.EXCHANGE,
        posterId,
        1,
        '507f1f77bcf86cd799439014',
      ),
    ).rejects.toThrow('same unit price');
    expect(orderModel.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('completes an approved exchange with atomic stock adjustments and a replacement shipment state', async () => {
    const replacementPosterId = '507f1f77bcf86cd799439014';
    const approvedExchange = {
      _id: orderId,
      status: 'RETURN_REQUESTED',
      items: [{ posterId, quantity: 2, price: 299 }],
      returnRequest: {
        type: 'EXCHANGE',
        status: 'APPROVED',
        sourcePosterId: posterId,
        replacementPosterId,
        quantity: 1,
      },
    };
    const { service, orderModel, posterModel } = createService(approvedExchange);
    const processingExchange = {
      ...approvedExchange,
      returnRequest: { ...approvedExchange.returnRequest, status: 'EXCHANGE_PROCESSING' },
    };
    const appliedExchange = {
      ...processingExchange,
      items: [
        { posterId, quantity: 1, price: 299 },
        { posterId: replacementPosterId, quantity: 1, price: 299 },
      ],
      returnRequest: { ...processingExchange.returnRequest, exchangeApplied: true },
    };
    const completedExchange = {
      ...appliedExchange,
      status: 'PROCESSING',
      returnRequest: { ...appliedExchange.returnRequest, status: 'EXCHANGED' },
    };
    orderModel.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(approvedExchange),
    });
    orderModel.findOneAndUpdate
      .mockReturnValueOnce({ exec: jest.fn().mockResolvedValue(processingExchange) })
      .mockReturnValueOnce({ exec: jest.fn().mockResolvedValue(appliedExchange) })
      .mockReturnValueOnce({ exec: jest.fn().mockResolvedValue(completedExchange) });
    posterModel.findById.mockImplementation((id) => ({
      lean: () => ({
        exec: jest.fn().mockResolvedValue({
          _id: id,
          price: 299,
          stock: 5,
          isAvailable: true,
        }),
      }),
    }));

    const result = await service.completeExchangeRequest(orderId);

    expect(result.status).toBe('PROCESSING');
    expect(result.items).toEqual([
      { posterId, quantity: 1, price: 299 },
      { posterId: replacementPosterId, quantity: 1, price: 299 },
    ]);
    expect(posterModel.updateOne).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ _id: replacementPosterId, stock: { $gte: 1 } }),
      expect.objectContaining({ $inc: { stock: -1 } }),
    );
    expect(posterModel.updateOne).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ _id: posterId }),
      expect.objectContaining({ $inc: { stock: 1 } }),
    );
  });

  it('releases an exchange approval when replacement inventory is no longer available', async () => {
    const replacementPosterId = '507f1f77bcf86cd799439014';
    const approvedExchange = {
      _id: orderId,
      status: 'RETURN_REQUESTED',
      items: [{ posterId, quantity: 1, price: 299 }],
      returnRequest: {
        type: 'EXCHANGE',
        status: 'APPROVED',
        sourcePosterId: posterId,
        replacementPosterId,
        quantity: 1,
      },
    };
    const { service, orderModel, posterModel } = createService(approvedExchange);
    orderModel.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(approvedExchange),
    });
    orderModel.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        ...approvedExchange,
        returnRequest: {
          ...approvedExchange.returnRequest,
          status: 'EXCHANGE_PROCESSING',
        },
      }),
    });
    posterModel.updateOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ matchedCount: 0 }),
    });
    posterModel.exists.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });

    await expect(service.completeExchangeRequest(orderId)).rejects.toThrow(
      'Replacement stock is no longer available',
    );
    expect(orderModel.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({ _id: orderId }),
      { $set: { 'returnRequest.status': 'APPROVED' } },
    );
  });

  it('keeps test-mode return refunds scheduled for 15 seconds before calling Razorpay', async () => {
    const approvedReturn = {
      _id: orderId,
      customer: { userId },
      status: 'RETURN_REQUESTED',
      isPaid: true,
      paymentDetails: { method: 'ONLINE', transactionId: 'test-payment-id' },
      totalPrice: 299,
      items: [{ posterId, quantity: 2, price: 299 }],
      returnRequest: { type: 'RETURN', status: 'APPROVED' },
    };
    const { service, orderModel, posterModel, paymentService } = createService(
      approvedReturn,
      { testMode: true },
    );
    const lockedReturn = {
      ...approvedReturn,
      returnRequest: { type: 'RETURN', status: 'REFUNDING' },
    };
    orderModel.findById.mockReturnValue({
      exec: jest.fn().mockResolvedValue(approvedReturn),
    });
    orderModel.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue(lockedReturn),
    });
    const startedAt = Date.now();

    await service.completeReturnRequest(orderId);

    const update = orderModel.findOneAndUpdate.mock.calls[0][1] as {
      $set: { refundScheduledAt: Date; refundStatus: string };
    };
    expect(update.$set.refundStatus).toBe('PROCESSING');
    expect(update.$set.refundScheduledAt.getTime()).toBeGreaterThanOrEqual(
      startedAt + 15_000,
    );
    expect(update.$set.refundScheduledAt.getTime()).toBeLessThanOrEqual(
      Date.now() + 15_000,
    );
    expect(paymentService.refundPayment).not.toHaveBeenCalled();
    expect(posterModel.updateOne).toHaveBeenCalledTimes(1);
  });

  it('starts COD return refund processing for 15 seconds after admin confirmation', async () => {
    const codReturn = {
      _id: orderId,
      status: 'RETURN_REQUESTED',
      isPaid: true,
      paymentDetails: { method: 'COD' },
      returnRequest: {
        type: 'RETURN',
        status: 'MANUAL_REFUND_PENDING',
      },
    };
    const { service, orderModel } = createService(codReturn);
    const startedAt = Date.now();

    await service.confirmManualReturnRefund(orderId);

    const [filter, update] = orderModel.findOneAndUpdate.mock.calls[0] as [
      Record<string, unknown>,
      { $set: { refundScheduledAt: Date; refundStatus: string; 'returnRequest.status': string } },
    ];
    expect(filter).toEqual(
      expect.objectContaining({
        _id: orderId,
        status: 'RETURN_REQUESTED',
        'returnRequest.type': 'RETURN',
        'returnRequest.status': 'MANUAL_REFUND_PENDING',
        'paymentDetails.method': 'COD',
        isPaid: true,
      }),
    );
    expect(update.$set.refundStatus).toBe('PROCESSING');
    expect(update.$set['returnRequest.status']).toBe('REFUNDING');
    expect(update.$set.refundScheduledAt.getTime()).toBeGreaterThanOrEqual(
      startedAt + 15_000,
    );
    expect(update.$set.refundScheduledAt.getTime()).toBeLessThanOrEqual(
      Date.now() + 15_000,
    );
  });

  it('recovers scheduled refunds after service startup', async () => {
    const updateMany = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({ modifiedCount: 0 }),
    });
    const { service } = createService({}, { updateMany });

    await service.onModuleInit();
    service.onModuleDestroy();

    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        'returnRequest.status': 'REFUNDING',
        refundStatus: 'PROCESSING',
        refundScheduledAt: { $lte: expect.any(Date) },
      }),
      expect.objectContaining({
        $set: expect.objectContaining({
          status: 'RETURNED',
          'returnRequest.status': 'REFUNDED',
          refundStatus: 'REFUNDED',
        }),
      }),
    );
  });

  it('backfills payment idempotency keys through the native collection pipeline', async () => {
    const backfillPaymentIds = jest.fn().mockResolvedValue({ modifiedCount: 1 });
    const { service } = createService({}, { backfillPaymentIds });

    await service.onModuleInit();
    service.onModuleDestroy();

    expect(backfillPaymentIds).toHaveBeenCalledWith(
      {
        paymentIdempotencyKey: { $exists: false },
        'paymentDetails.method': 'ONLINE',
        'paymentDetails.transactionId': { $type: 'string', $ne: '' },
      },
      [
        {
          $set: {
            paymentIdempotencyKey: '$paymentDetails.transactionId',
          },
        },
      ],
    );
  });

  it('does not complete a scheduled test refund before 15 seconds, then completes it automatically', async () => {
    jest.useFakeTimers();
    try {
      const startedAt = Date.now();
      const dueAt = startedAt + 15_000;
      const find = jest.fn().mockImplementation((filter) => ({
        exec: async () => {
          if (
            filter.refundScheduledAt?.$lte &&
            filter.refundScheduledAt.$lte.getTime() >= dueAt
          ) {
            return [
              {
                _id: orderId,
                paymentDetails: {
                  method: 'ONLINE',
                  transactionId: 'test-payment-id',
                },
                totalPrice: 299,
              },
            ];
          }
          return [];
        },
      }));
      const updateMany = jest.fn().mockImplementation((filter) => ({
        exec: async () => {
          return { modifiedCount: 0 };
        },
      }));
      const { service, paymentService, orderModel } = createService(
        {},
        { find, updateMany },
      );
      orderModel.findOneAndUpdate.mockReturnValue({
        exec: jest.fn().mockResolvedValue({
          _id: orderId,
          paymentDetails: {
            method: 'ONLINE',
            transactionId: 'test-payment-id',
          },
          totalPrice: 299,
        }),
      });

      await service.onModuleInit();
      await jest.advanceTimersByTimeAsync(14_999);
      expect(paymentService.refundPayment).not.toHaveBeenCalled();

      await jest.advanceTimersByTimeAsync(1);
      expect(paymentService.refundPayment).toHaveBeenCalledWith(
        'test-payment-id',
        299,
      );
      service.onModuleDestroy();
    } finally {
      jest.useRealTimers();
    }
  });
});
