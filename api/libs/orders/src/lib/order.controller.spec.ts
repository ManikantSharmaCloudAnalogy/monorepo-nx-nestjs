import { BadRequestException, Logger, UnauthorizedException } from '@nestjs/common';
jest.mock('@poster-parlor-api/auth', () => ({
  Auth: () => () => undefined,
  Public: () => () => undefined,
  CurrentUser: () => () => undefined,
}));
jest.mock('@poster-parlor-api/models', () => ({
  UserRole: { ADMIN: 'ADMIN' },
  ReturnRequestDecision: { ACCEPT: 'ACCEPT' },
}));
jest.mock('@poster-parlor-api/utils', () => ({
  HttpResponse: { success: (data: unknown) => data },
}));
jest.mock('./payment.service', () => ({
  PaymentService: class PaymentService {},
}));
jest.mock('./order.service', () => ({
  OrderService: class OrderService {},
}));
jest.mock('./coupon.service', () => ({
  CouponService: class CouponService {},
}));

import { OrderController } from './order.controller';

describe('OrderController.initiatePayment', () => {
  it('persists the checkout customer and notes for webhook-first order creation', async () => {
    const orderService = {
      validateOrderItems: jest.fn().mockResolvedValue({
        validatedItems: [{ posterId: 'poster-id', quantity: 1, price: 100 }],
        subtotal: 100,
      }),
      getPriceBreakdown: jest.fn().mockReturnValue({
        subtotal: 100,
        shippingCost: 50,
        taxAmount: 18,
        totalPrice: 168,
      }),
      createPaymentCheckout: jest.fn().mockResolvedValue(undefined),
    };
    const paymentService = {
      createOrder: jest.fn().mockResolvedValue({
        id: 'razorpay-order',
        amount: 16800,
        currency: 'INR',
      }),
      getKeyId: jest.fn().mockReturnValue('rzp_test_key'),
    };
    const controller = new OrderController(
      orderService as never,
      paymentService as never,
    );

    await controller.initiatePayment(
      {
        items: [{ posterId: 'poster-id', quantity: 1 }],
        totalPrice: 168,
        shippingAddress: { state: 'Maharashtra' },
        customer: {
          name: 'Checkout Customer',
          email: 'checkout@example.com',
          phone: '+919876543210',
        },
        notes: 'Gift wrap',
      } as never,
      { id: '507f1f77bcf86cd799439011', name: 'Account Name', email: 'account@example.com' } as never,
    );

    expect(orderService.createPaymentCheckout).toHaveBeenCalledWith(
      expect.objectContaining({
        customer: {
          name: 'Checkout Customer',
          email: 'checkout@example.com',
          phone: '+919876543210',
        },
        notes: 'Gift wrap',
      }),
    );
  });

  it('stores the server-validated coupon discount in the online payment checkout', async () => {
    const couponQuote = {
      subtotal: 100,
      couponId: '507f1f77bcf86cd799439012',
      couponCode: 'SAVE20',
      discountAmount: 20,
      shippingCost: 50,
      taxAmount: 14,
      totalPrice: 144,
      freeShippingThreshold: 250,
      amountUntilFreeShipping: 170,
      remoteAreaSurcharge: 0,
    };
    const orderService = {
      validateOrderItems: jest.fn().mockResolvedValue({
        validatedItems: [{ posterId: 'poster-id', quantity: 1, price: 100 }],
        subtotal: 100,
      }),
      getCouponPriceBreakdown: jest.fn().mockResolvedValue(couponQuote),
      createPaymentCheckout: jest.fn().mockResolvedValue(undefined),
    };
    const paymentService = {
      createOrder: jest.fn().mockResolvedValue({
        id: 'razorpay-order',
        amount: 14400,
        currency: 'INR',
      }),
      getKeyId: jest.fn().mockReturnValue('rzp_test_key'),
    };
    const controller = new OrderController(
      orderService as never,
      paymentService as never,
    );

    await controller.initiatePayment(
      {
        items: [{ posterId: 'poster-id', quantity: 1 }],
        totalPrice: 144,
        shippingAddress: { state: 'Maharashtra' },
        customer: {
          name: 'Checkout Customer',
          email: 'checkout@example.com',
          phone: '+919876543210',
        },
        couponCode: 'SAVE20',
      } as never,
      { id: '507f1f77bcf86cd799439011' } as never,
    );

    expect(paymentService.createOrder).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 14400 }),
    );
    expect(orderService.createPaymentCheckout).toHaveBeenCalledWith(
      expect.objectContaining({
        couponCode: 'SAVE20',
        discountAmount: 20,
        totalPrice: 144,
      }),
    );
  });
});

describe('OrderController.verifyPaymentAndCreateOrder', () => {
  const paymentId = 'payment-reference';

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const createController = (
    orderError: Error,
    refundError?: Error,
  ) => {
    const orderService = {
      findOrderByPaymentId: jest.fn().mockResolvedValue(null),
      createOrder: jest.fn().mockRejectedValue(orderError),
      ensureOrderPlacedNotification: jest.fn().mockResolvedValue(undefined),
      markPaymentCheckoutCompleted: jest.fn().mockResolvedValue(undefined),
      getPaymentCheckout: jest.fn().mockResolvedValue(null),
      processCapturedPayment: jest.fn(),
    };
    const paymentService = {
      verifyPaymentSignature: jest.fn().mockReturnValue({ isValid: true }),
      getPaymentDetails: jest.fn(),
      refundPayment: refundError
        ? jest.fn().mockRejectedValue(refundError)
        : jest.fn().mockResolvedValue({ id: 'refund-reference' }),
    };
    return {
      controller: new OrderController(
        orderService as never,
        paymentService as never,
      ),
      orderService,
      paymentService,
    };
  };

  const dto = {
    razorpay_order_id: 'razorpay-order',
    razorpay_payment_id: paymentId,
    razorpay_signature: 'valid-signature',
    customer: { name: 'Customer', email: 'customer@example.com' },
    items: [{ posterId: '507f1f77bcf86cd799439012', quantity: 1 }],
    shippingAddress: {
      addressLine1: '1 Main Street',
      city: 'Mumbai',
      state: 'Maharashtra',
      postalCode: '400001',
      country: 'India',
    },
    totalPrice: 168,
    shippingCost: 50,
    taxAmount: 18,
  };

  it('refunds a verified payment when order creation fails', async () => {
    const orderError = new BadRequestException('Stock changed');
    const { controller, paymentService, orderService } =
      createController(orderError);

    await expect(
      controller.verifyPaymentAndCreateOrder(dto as never, { id: 'user-id' } as never),
    ).rejects.toBe(orderError);

    expect(paymentService.refundPayment).toHaveBeenCalledWith(paymentId, 168);
    expect(orderService.createOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        paymentDetails: expect.objectContaining({
          method: 'ONLINE',
          transactionId: paymentId,
        }),
      }),
      {
        razorpayPaymentId: paymentId,
        razorpayOrderId: 'razorpay-order',
      },
    );
  });

  it('returns the existing order for a repeated verified payment callback', async () => {
    const existingOrder = { id: 'existing-order' };
    const { controller, orderService, paymentService } = createController(
      new Error('must not create another order'),
    );
    orderService.findOrderByPaymentId.mockResolvedValue(existingOrder);

    await expect(
      controller.verifyPaymentAndCreateOrder(dto as never, { id: 'user-id' } as never),
    ).resolves.toBe(existingOrder);

    expect(orderService.createOrder).not.toHaveBeenCalled();
    expect(paymentService.refundPayment).not.toHaveBeenCalled();
    expect(orderService.ensureOrderPlacedNotification).toHaveBeenCalledWith(
      existingOrder,
    );
  });

  it('returns the committed order instead of refunding after a duplicate retry', async () => {
    const existingOrder = { id: 'committed-order' };
    const { controller, orderService, paymentService } = createController(
      new Error('duplicate payment idempotency key'),
    );
    orderService.findOrderByPaymentId
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(existingOrder);

    await expect(
      controller.verifyPaymentAndCreateOrder(dto as never, { id: 'user-id' } as never),
    ).resolves.toBe(existingOrder);

    expect(paymentService.refundPayment).not.toHaveBeenCalled();
    expect(orderService.ensureOrderPlacedNotification).toHaveBeenCalledWith(
      existingOrder,
    );
  });

  it('does not refund when MongoDB reports an unknown transaction commit result', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const unknownCommitError = Object.assign(
      new Error('commit result unknown'),
      { hasErrorLabel: (label: string) => label === 'UnknownTransactionCommitResult' },
    );
    const { controller, paymentService } = createController(unknownCommitError);

    await expect(
      controller.verifyPaymentAndCreateOrder(dto as never, { id: 'user-id' } as never),
    ).rejects.toThrow('do not pay again');

    expect(paymentService.refundPayment).not.toHaveBeenCalled();
  });

  it('surfaces a support message if automatic refund fails', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const { controller, paymentService } = createController(
      new BadRequestException('Stock changed'),
      new Error('gateway unavailable'),
    );

    await expect(
      controller.verifyPaymentAndCreateOrder(dto as never, { id: 'user-id' } as never),
    ).rejects.toThrow(
      `Payment was received but the order could not be completed and the automatic refund failed. Contact support with payment ID ${paymentId}.`,
    );
    expect(paymentService.refundPayment).toHaveBeenCalledWith(paymentId, 168);
  });

  it('uses the persisted checkout and Razorpay payment details when available', async () => {
    const { controller, orderService, paymentService } = createController(
      new Error('must not use the legacy request payload'),
    );
    const order = { id: 'webhook-created-order' };
    orderService.getPaymentCheckout.mockResolvedValue({ razorpayOrderId: 'razorpay-order' });
    orderService.processCapturedPayment = jest
      .fn()
      .mockResolvedValue({ status: 'ORDER_CREATED', order });
    paymentService.getPaymentDetails = jest.fn().mockResolvedValue({
      id: paymentId,
      order_id: 'razorpay-order',
      amount: 16800,
      currency: 'INR',
      status: 'captured',
    });

    await expect(
      controller.verifyPaymentAndCreateOrder(
        dto as never,
        { id: 'user-id' } as never,
      ),
    ).resolves.toBe(order);

    expect(paymentService.getPaymentDetails).toHaveBeenCalledWith(paymentId);
    expect(orderService.processCapturedPayment).toHaveBeenCalledWith(
      {
        id: paymentId,
        order_id: 'razorpay-order',
        amount: 16800,
        currency: 'INR',
      },
      'user-id',
    );
    expect(orderService.createOrder).not.toHaveBeenCalled();
  });
});

describe('OrderController.createOrder', () => {
  it('rejects non-COD orders without calling the order service', async () => {
    const orderService = { createOrder: jest.fn() };
    const controller = new OrderController(orderService as never, {} as never);

    await expect(
      controller.createOrder(
        { paymentDetails: { method: 'ONLINE' } } as never,
        { id: 'user-id' } as never,
      ),
    ).rejects.toThrow(
      'Online orders must be created through payment verification',
    );

    expect(orderService.createOrder).not.toHaveBeenCalled();
  });

  it('continues to create COD orders normally', async () => {
    const createdOrder = { id: 'cod-order' };
    const orderService = {
      createOrder: jest.fn().mockResolvedValue(createdOrder),
    };
    const controller = new OrderController(orderService as never, {} as never);
    const orderDetails = {
      paymentDetails: { method: 'COD' },
    };

    await expect(
      controller.createOrder(orderDetails as never, { id: 'user-id' } as never),
    ).resolves.toBe(createdOrder);

    expect(orderDetails).toHaveProperty('userId', 'user-id');
    expect(orderService.createOrder).toHaveBeenCalledWith(orderDetails);
  });
});

describe('OrderController.handleRazorpayWebhook', () => {
  it('rejects a webhook with an invalid signature', async () => {
    const paymentService = {
      verifyWebhookSignature: jest.fn().mockReturnValue(false),
    };
    const controller = new OrderController({} as never, paymentService as never);

    await expect(
      controller.handleRazorpayWebhook(
        {
          rawBody: Buffer.from('{}'),
          body: { event: 'payment.captured' },
        } as never,
        'invalid-signature',
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('creates an order from a verified captured payment', async () => {
    const paymentService = {
      verifyWebhookSignature: jest.fn().mockReturnValue(true),
    };
    const order = { id: 'order_123' };
    const orderService = {
      processCapturedPayment: jest
        .fn()
        .mockResolvedValue({ status: 'ORDER_CREATED', order }),
    };
    const controller = new OrderController(
      orderService as never,
      paymentService as never,
    );

    const result = await controller.handleRazorpayWebhook(
      {
        rawBody: Buffer.from('{}'),
        body: {
          event: 'payment.captured',
          payload: {
            payment: {
              entity: {
                id: 'pay_123',
                order_id: 'order_123',
                status: 'captured',
                amount: 12000,
                currency: 'INR',
              },
            },
          },
        },
      } as never,
      'valid-signature',
    );

    expect(orderService.processCapturedPayment).toHaveBeenCalledWith({
      id: 'pay_123',
      order_id: 'order_123',
      amount: 12000,
      currency: 'INR',
    });
    expect(result).toEqual({
      received: true,
      event: 'payment.captured',
      processed: true,
      processingStatus: 'ORDER_CREATED',
    });
  });

  it('records a failed payment attempt against its checkout', async () => {
    const orderService = {
      recordFailedPayment: jest.fn().mockResolvedValue(true),
    };
    const controller = new OrderController(
      orderService as never,
      { verifyWebhookSignature: jest.fn().mockReturnValue(true) } as never,
    );

    await controller.handleRazorpayWebhook(
      {
        rawBody: Buffer.from('{}'),
        body: {
          event: 'payment.failed',
          payload: {
            payment: {
              entity: {
                id: 'pay_failed',
                order_id: 'order_123',
                status: 'failed',
              },
            },
          },
        },
      } as never,
      'valid-signature',
    );

    expect(orderService.recordFailedPayment).toHaveBeenCalledWith(
      'order_123',
      'pay_failed',
    );
  });
});

describe('OrderController.getAdminEarnings', () => {
  it('converts an IST calendar day to an inclusive-start, exclusive-end UTC range', async () => {
    const orderService = {
      getAdminEarnings: jest.fn().mockResolvedValue({ grossPosterSales: 0 }),
    };
    const controller = new OrderController(orderService as never, {} as never);

    await controller.getAdminEarnings('2026-11-16', '2026-11-16');

    expect(orderService.getAdminEarnings).toHaveBeenCalledWith(
      new Date('2026-11-15T18:30:00.000Z'),
      new Date('2026-11-16T18:30:00.000Z'),
    );
  });

  it.each([
    ['invalid calendar date', '2026-02-30', undefined],
    ['reversed range', '2026-11-17', '2026-11-16'],
    ['invalid date format', '16-11-2026', undefined],
  ])('rejects an %s', async (_label, startDate, endDate) => {
    const orderService = { getAdminEarnings: jest.fn() };
    const controller = new OrderController(orderService as never, {} as never);

    await expect(
      controller.getAdminEarnings(startDate, endDate),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(orderService.getAdminEarnings).not.toHaveBeenCalled();
  });
});
