import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  CreateOrderDto,
  Order,
  OrderDocument,
  Cart,
  CartDocument,
  OrderRefundStatus,
  PaymentCheckout,
  PaymentCheckoutDocument,
  PaymentCheckoutStatus,
  OrderTrackingEvent,
  OrderTrackingEventType,
  OrderMilestoneTrackingDto,
  OrderStatus,
  ReturnRequestDecision,
  ReturnRequestStatus,
  ReturnRequestType,
  Poster,
  PosterDocument,
  UpdateOrderTrackingDto,
  User,
  UserDocument,
} from '@poster-parlor-api/models';
import { PaginatedOrdersResponse } from '@poster-parlor-api/shared';
import {
  EmailOutboxService,
  OrderEmailNotificationsService,
} from '@poster-parlor-api/notifications';
import { Model, Types } from 'mongoose';
import { PaymentService } from './payment.service';
import { CouponOrderSnapshot, CouponService } from './coupon.service';

export type CapturedPaymentResult =
  | { status: 'ORDER_CREATED'; order: OrderDocument }
  | { status: 'REFUNDED' }
  | { status: 'PROCESSING' }
  | { status: 'RECOVERY_REQUIRED' }
  | { status: 'NO_CHECKOUT' };

export interface OrderPriceBreakdown {
  subtotal: number;
  shippingCost: number;
  taxAmount: number;
  totalPrice: number;
  freeShippingThreshold: number;
  amountUntilFreeShipping: number;
  remoteAreaSurcharge: number;
}

export interface CouponPriceBreakdown extends OrderPriceBreakdown {
  couponId: string;
  couponCode: string;
  discountAmount: number;
}

@Injectable()
export class OrderService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OrderService.name);
  private refundCompletionTimer?: ReturnType<typeof setInterval>;
  private isCompletingDueRefunds = false;
  private refundSweepBackoffUntil = 0;

  constructor(
    @InjectModel(Order.name) private orderModel: Model<OrderDocument>,
    @InjectModel(Poster.name) private posterModel: Model<PosterDocument>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    private readonly paymentService: PaymentService,
    @Optional()
    private readonly orderEmailNotifications?: OrderEmailNotificationsService,
    @Optional()
    @InjectModel(PaymentCheckout.name)
    private readonly paymentCheckoutModel?: Model<PaymentCheckoutDocument>,
    @Optional()
    private readonly couponService?: CouponService,
    @Optional()
    @InjectModel(Cart.name)
    private readonly cartModel?: Model<CartDocument>,
    @Optional()
    private readonly emailOutbox?: EmailOutboxService,
  ) {}

  public async ensureOrderPlacedNotification(
    order: OrderDocument,
  ): Promise<void> {
    await this.notifyEmailSafely(
      'order-placed',
      order,
      () => this.orderEmailNotifications?.ensureOrderPlaced(order),
    );
  }

  async onModuleInit(): Promise<void> {
    await this.orderModel.collection.updateMany(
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
    await this.orderModel.collection.createIndex(
      { paymentIdempotencyKey: 1 },
      { unique: true, sparse: true, name: 'uniq_order_payment_idempotency' },
    );
    this.refundCompletionTimer = setInterval(() => {
      void this.completeDueTestRefunds();
    }, 1_000);
    void this.completeDueTestRefunds();
  }

  onModuleDestroy(): void {
    if (this.refundCompletionTimer) {
      clearInterval(this.refundCompletionTimer);
    }
  }

  private async completeDueTestRefunds(): Promise<void> {
    if (
      this.isCompletingDueRefunds ||
      Date.now() < this.refundSweepBackoffUntil
    ) {
      return;
    }
    this.isCompletingDueRefunds = true;
    try {
      const completedAt = new Date();
      const dueOnlineReturns = await this.orderModel
        .find({
          'returnRequest.type': ReturnRequestType.RETURN,
          'returnRequest.status': ReturnRequestStatus.REFUNDING,
          refundStatus: OrderRefundStatus.PROCESSING,
          'paymentDetails.method': 'ONLINE',
          'paymentDetails.transactionId': { $type: 'string', $ne: '' },
          refundScheduledAt: { $lte: completedAt },
        })
        .exec();
      for (const dueReturn of dueOnlineReturns) {
        const claimedReturn = await this.orderModel
          .findOneAndUpdate(
            {
              _id: dueReturn._id,
              'returnRequest.status': ReturnRequestStatus.REFUNDING,
              refundStatus: OrderRefundStatus.PROCESSING,
              refundScheduledAt: { $lte: completedAt },
            },
            { $unset: { refundScheduledAt: 1 } },
            { returnDocument: 'after' },
          )
          .exec();
        if (!claimedReturn) continue;

        let refund: Awaited<ReturnType<PaymentService['refundPayment']>>;
        try {
          refund = await this.paymentService.refundPayment(
            claimedReturn.paymentDetails.transactionId!,
            claimedReturn.totalPrice,
          );
        } catch (refundError) {
          const failedRefund = await this.orderModel
            .updateOne(
              {
                _id: claimedReturn._id,
                'returnRequest.status': ReturnRequestStatus.REFUNDING,
                refundStatus: OrderRefundStatus.PROCESSING,
              },
              {
                $set: {
                  'returnRequest.status': ReturnRequestStatus.APPROVED,
                  refundStatus: OrderRefundStatus.FAILED,
                },
                $unset: {
                  refundId: 1,
                  'returnRequest.refundId': 1,
                },
              },
            )
            .exec();
          if (failedRefund.matchedCount === 1) {
            await this.notifyEmailSafely(
              'return-refund-failed',
              claimedReturn,
              () => this.orderEmailNotifications?.returnRefundFailed(claimedReturn),
            );
          } else {
            this.logger.error(
              `Could not persist failed scheduled return refund for order ${claimedReturn._id}`,
            );
          }
          this.logger.error(
            `Scheduled return refund failed for order ${claimedReturn._id}`,
            refundError instanceof Error
              ? refundError.stack
              : String(refundError),
          );
          continue;
        }

        const refunded = await this.orderModel
          .findOneAndUpdate(
            {
              _id: claimedReturn._id,
              'returnRequest.status': ReturnRequestStatus.REFUNDING,
              refundStatus: OrderRefundStatus.PROCESSING,
            },
            {
              $set: {
                status: OrderStatus.RETURNED,
                isPaid: false,
                refundStatus: OrderRefundStatus.REFUNDED,
                refundId: refund.id,
                refundCompletedAt: completedAt,
                'returnRequest.status': ReturnRequestStatus.REFUNDED,
                'returnRequest.refundId': refund.id,
                'returnRequest.resolvedAt': completedAt,
              },
            },
            { returnDocument: 'after' },
          )
          .exec();
        if (!refunded) {
          this.logger.error(
            `Refund ${refund.id} was issued for return order ${claimedReturn._id}, but its status could not be updated`,
          );
          continue;
        }
        await this.notifyEmailSafely(
          'return-refund-completed',
          refunded,
          () => this.orderEmailNotifications?.returnRefundCompleted(refunded),
        );
      }

      const completionResult = await this.orderModel.updateMany(
        {
          'returnRequest.type': ReturnRequestType.RETURN,
          'returnRequest.status': ReturnRequestStatus.REFUNDING,
          refundStatus: OrderRefundStatus.PROCESSING,
          'paymentDetails.method': 'COD',
          refundScheduledAt: { $lte: new Date() },
        },
        {
          $set: {
            status: OrderStatus.RETURNED,
            isPaid: false,
            refundStatus: OrderRefundStatus.REFUNDED,
            refundCompletedAt: completedAt,
            'returnRequest.status': ReturnRequestStatus.REFUNDED,
            'returnRequest.resolvedAt': new Date(),
          },
          $unset: { refundScheduledAt: 1 },
        },
      ).exec();
      if (
        (completionResult?.modifiedCount ?? 0) > 0 &&
        this.orderEmailNotifications
      ) {
        try {
          const completedReturns = await this.orderModel
            .find({
              refundCompletedAt: completedAt,
              status: OrderStatus.RETURNED,
              refundStatus: OrderRefundStatus.REFUNDED,
            })
            .exec();
          for (const order of completedReturns) {
            await this.notifyEmailSafely(
              'return-refund-completed',
              order,
              () => this.orderEmailNotifications?.returnRefundCompleted(order),
            );
          }
        } catch (notificationError) {
          this.logger.error(
            `Could not queue scheduled return refund emails (${this.emailErrorName(notificationError)})`,
          );
        }
      }
    } catch (error) {
      this.refundSweepBackoffUntil = Date.now() + 5_000;
      this.logger.error(
        'Could not complete scheduled test-mode return refunds',
        error instanceof Error ? error.stack : String(error),
      );
    } finally {
      this.isCompletingDueRefunds = false;
    }
  }

  public async validateOrderItems(
    items: { posterId: string; quantity: number; price: number }[],
  ): Promise<{
    validatedItems: { posterId: string; quantity: number; price: number }[];
    subtotal: number;
  }> {
    if (!items || items.length === 0) {
      throw new BadRequestException('order must have at least one item');
    }
    if (items.some((item) => !Number.isInteger(item.quantity) || item.quantity <= 0)) {
      throw new BadRequestException('Order item quantity must be a positive integer');
    }
    if (items.some((item) => !this.isValidObjectId(item.posterId))) {
      throw new BadRequestException('Invalid poster ID Format');
    }
    let subtotal = 0;
    const validatedItems: { posterId: string; quantity: number; price: number }[] = [];
    for (const item of items) {
      const poster = await this.posterModel.findById(item.posterId).lean().exec();
      if (!poster) {
        throw new NotFoundException(`poster with ID ${item.posterId} not found`);
      }
      if (poster.isAvailable === false) {
        throw new BadRequestException(`Poster '${poster.title}' is not available for sale`);
      }
      if (poster.stock !== undefined && poster.stock < item.quantity) {
        throw new BadRequestException(
          `Insufficient stock for poster '${poster.title}'`,
        );
      }
      if (!Number.isFinite(poster.price) || poster.price < 0) {
        throw new BadRequestException(`Poster '${poster.title}' has an invalid price`);
      }
      const unitPrice = poster.price;
      validatedItems.push({
        posterId: item.posterId,
        quantity: item.quantity,
        price: unitPrice,
      });
      subtotal += unitPrice * item.quantity;
    }
    return { validatedItems, subtotal };
  }

  async findOrderByPaymentId(
    paymentId: string,
    userId: string,
  ): Promise<OrderDocument | null> {
    const order = await this.orderModel
      .findOne({ paymentIdempotencyKey: paymentId })
      .exec();
    if (order && order.customer?.userId?.toString() !== userId) {
      throw new BadRequestException(
        'Payment is already associated with a different customer',
      );
    }
    return order;
  }

  async createPaymentCheckout(
    checkout: Omit<
      PaymentCheckout,
      | 'status'
      | 'paymentId'
      | 'userId'
      | 'refundId'
      | 'lastError'
      | 'recoveryPaymentIds'
    > & {
      userId: string;
    },
  ): Promise<void> {
    if (!this.paymentCheckoutModel) {
      throw new Error('Payment checkout persistence is not configured');
    }
    await new this.paymentCheckoutModel({
      ...checkout,
      userId: new Types.ObjectId(checkout.userId),
    }).save();
  }

  async getPaymentCheckout(
    razorpayOrderId: string,
    userId?: string,
  ): Promise<PaymentCheckoutDocument | null> {
    if (!this.paymentCheckoutModel) {
      throw new Error('Payment checkout persistence is not configured');
    }
    const checkout = await this.paymentCheckoutModel
      .findOne({ razorpayOrderId })
      .exec();
    if (checkout && userId && checkout.userId.toString() !== userId) {
      throw new BadRequestException(
        'Payment checkout belongs to a different customer',
      );
    }
    return checkout;
  }

  private get paymentCheckoutStore(): Model<PaymentCheckoutDocument> {
    if (!this.paymentCheckoutModel) {
      throw new Error('Payment checkout persistence is not configured');
    }
    return this.paymentCheckoutModel;
  }

  async recordFailedPayment(
    razorpayOrderId: string,
    paymentId: string,
  ): Promise<boolean> {
    if (!this.paymentCheckoutModel) {
      throw new Error('Payment checkout persistence is not configured');
    }
    const result = await this.paymentCheckoutModel
      .updateOne(
        {
          razorpayOrderId,
          status: {
            $nin: [
              PaymentCheckoutStatus.PROCESSING,
              PaymentCheckoutStatus.COMPLETED,
              PaymentCheckoutStatus.REFUNDING,
              PaymentCheckoutStatus.REFUNDED,
              PaymentCheckoutStatus.REFUND_FAILED,
              PaymentCheckoutStatus.RECOVERY_REQUIRED,
            ],
          },
        },
        {
          $set: {
            status: PaymentCheckoutStatus.PAYMENT_FAILED,
            paymentId,
          },
        },
      )
      .exec();
    return result.matchedCount === 1;
  }

  async markPaymentCheckoutCompleted(
    razorpayOrderId: string,
    paymentId: string,
    userId: string,
  ): Promise<void> {
    if (!this.paymentCheckoutModel) {
      throw new Error('Payment checkout persistence is not configured');
    }
    const checkout = await this.getPaymentCheckout(razorpayOrderId, userId);
    if (!checkout) return;
    if (
      [
        PaymentCheckoutStatus.REFUNDING,
        PaymentCheckoutStatus.REFUNDED,
        PaymentCheckoutStatus.REFUND_FAILED,
      ].includes(checkout.status)
    ) {
      throw new BadRequestException(
        'Payment checkout requires recovery and cannot be marked complete',
      );
    }
    if (
      checkout.status === PaymentCheckoutStatus.PROCESSING &&
      checkout.paymentId !== paymentId
    ) {
      throw new BadRequestException(
        'Razorpay checkout is processing a different payment',
      );
    }
    const result = await this.paymentCheckoutModel
      .updateOne(
        {
          razorpayOrderId,
          status: {
            $in: [
              PaymentCheckoutStatus.CREATED,
              PaymentCheckoutStatus.PAYMENT_FAILED,
              PaymentCheckoutStatus.PROCESSING,
              PaymentCheckoutStatus.RECOVERY_REQUIRED,
            ],
          },
          ...(checkout.status === PaymentCheckoutStatus.PROCESSING ||
          checkout.status === PaymentCheckoutStatus.RECOVERY_REQUIRED
            ? { paymentId }
            : {}),
        },
        {
          $set: {
            status: PaymentCheckoutStatus.COMPLETED,
            paymentId,
          },
        },
      )
      .exec();
    if (result.matchedCount === 0) {
      const current = await this.getPaymentCheckout(razorpayOrderId, userId);
      if (
        current?.status !== PaymentCheckoutStatus.COMPLETED ||
        current.paymentId !== paymentId
      ) {
        throw new BadRequestException(
          'Payment checkout changed while confirming the order',
        );
      }
    }
  }

  async processCapturedPayment(payment: {
    id: string;
    order_id: string;
    amount: number;
    currency: string;
  }, expectedUserId?: string): Promise<CapturedPaymentResult> {
    if (!this.paymentCheckoutModel) {
      throw new Error('Payment checkout persistence is not configured');
    }
    const checkout = await this.getPaymentCheckout(
      payment.order_id,
      expectedUserId,
    );
    if (!checkout) {
      return { status: 'NO_CHECKOUT' };
    }

    if (
      payment.currency !== 'INR' ||
      payment.amount !== Math.round(checkout.totalPrice * 100)
    ) {
      throw new BadRequestException(
        'Captured payment amount does not match the checkout',
      );
    }

    const userId = checkout.userId.toString();
    if (checkout.paymentId && checkout.paymentId !== payment.id) {
      if (
        checkout.status !== PaymentCheckoutStatus.CREATED &&
        checkout.status !== PaymentCheckoutStatus.PAYMENT_FAILED
      ) {
        await this.paymentCheckoutModel.updateOne(
          { razorpayOrderId: payment.order_id },
          { $addToSet: { recoveryPaymentIds: payment.id } },
        ).exec();
        this.logger.error(
          `Additional captured payment ${payment.id} for Razorpay order ${payment.order_id} requires refund recovery`,
        );
        return { status: 'RECOVERY_REQUIRED' };
      }
    }

    if (
      checkout.status === PaymentCheckoutStatus.REFUNDING ||
      checkout.status === PaymentCheckoutStatus.REFUND_FAILED ||
      checkout.status === PaymentCheckoutStatus.REFUNDED
    ) {
      return {
        status:
          checkout.status === PaymentCheckoutStatus.REFUNDED
            ? 'REFUNDED'
            : 'RECOVERY_REQUIRED',
      };
    }

    if (checkout.status === PaymentCheckoutStatus.RECOVERY_REQUIRED) {
      const existingOrder = await this.findOrderByPaymentId(payment.id, userId);
      if (existingOrder) {
        await this.markPaymentCheckoutCompleted(
          payment.order_id,
          payment.id,
          userId,
        );
        return { status: 'ORDER_CREATED', order: existingOrder };
      }
      return { status: 'RECOVERY_REQUIRED' };
    }

    if (checkout.status === PaymentCheckoutStatus.COMPLETED) {
      const existingOrder = await this.findOrderByPaymentId(payment.id, userId);
      if (existingOrder) {
        return { status: 'ORDER_CREATED', order: existingOrder };
      }
      this.logger.error(
        `Completed checkout ${payment.order_id} has no order for payment ${payment.id}`,
      );
      return { status: 'RECOVERY_REQUIRED' };
    }

    if (checkout.status === PaymentCheckoutStatus.PROCESSING) {
      const existingOrder = await this.findOrderByPaymentId(payment.id, userId);
      if (existingOrder) {
        await this.markPaymentCheckoutCompleted(
          payment.order_id,
          payment.id,
          userId,
        );
        return { status: 'ORDER_CREATED', order: existingOrder };
      }
      return { status: 'PROCESSING' };
    }

    const claimed = await this.paymentCheckoutModel.updateOne(
      {
        razorpayOrderId: payment.order_id,
        status: {
          $in: [
            PaymentCheckoutStatus.CREATED,
            PaymentCheckoutStatus.PAYMENT_FAILED,
          ],
        },
      },
      {
        $set: {
          status: PaymentCheckoutStatus.PROCESSING,
          paymentId: payment.id,
        },
        $unset: { lastError: 1 },
      },
    ).exec();
    if (claimed.matchedCount !== 1) {
      const current = await this.getPaymentCheckout(payment.order_id);
      if (
        (current?.status === PaymentCheckoutStatus.PROCESSING ||
          current?.status === PaymentCheckoutStatus.COMPLETED) &&
        current.paymentId !== payment.id
      ) {
        await this.paymentCheckoutModel.updateOne(
          { razorpayOrderId: payment.order_id },
          { $addToSet: { recoveryPaymentIds: payment.id } },
        ).exec();
        this.logger.error(
          `Additional captured payment ${payment.id} for Razorpay order ${payment.order_id} requires refund recovery`,
        );
        return { status: 'RECOVERY_REQUIRED' };
      }
      if (current?.status === PaymentCheckoutStatus.COMPLETED) {
        return { status: 'RECOVERY_REQUIRED' };
      }
      return { status: 'PROCESSING' };
    }

    let order: OrderDocument | null;
    try {
      order = await this.findOrderByPaymentId(payment.id, userId);
    } catch (lookupError) {
      this.logger.error(
        `Could not check for an existing order for payment ${payment.id}`,
        lookupError instanceof Error
          ? lookupError.stack
          : String(lookupError),
      );
      await this.markPaymentCheckoutForRecovery(
        payment.order_id,
        payment.id,
        'Could not check whether an order already exists',
      );
      return { status: 'RECOVERY_REQUIRED' };
    }
    if (!order) {
      const orderData: CreateOrderDto = {
        userId,
        customer: checkout.customer,
        items: checkout.items.map((item) => ({
          posterId: item.posterId.toString(),
          quantity: item.quantity,
          price: item.price,
        })),
        shippingAddress: checkout.shippingAddress,
        paymentDetails: {
          method: 'ONLINE',
          amount: checkout.totalPrice,
          currency: payment.currency,
          transactionId: payment.id,
        },
        shippingCost: checkout.shippingCost,
        taxAmount: checkout.taxAmount,
        totalPrice: checkout.totalPrice,
        ...(checkout.couponCode ? { couponCode: checkout.couponCode } : {}),
        notes: checkout.notes,
      };

      try {
        const paymentInfo = {
          razorpayPaymentId: payment.id,
          razorpayOrderId: payment.order_id,
        };
        const couponSnapshot = checkout.couponId && checkout.couponCode
          ? {
              couponId: checkout.couponId.toString(),
              code: checkout.couponCode,
              discountAmount: checkout.discountAmount ?? 0,
            }
          : null;
        order = couponSnapshot
          ? await this.createOrder(orderData, paymentInfo, couponSnapshot)
          : await this.createOrder(orderData, paymentInfo);
      } catch (error) {
        try {
          order = await this.findOrderByPaymentId(payment.id, userId);
        } catch (lookupError) {
          this.logger.error(
            `Could not determine whether captured payment ${payment.id} already has an order`,
            lookupError instanceof Error
              ? lookupError.stack
              : String(lookupError),
          );
          await this.markPaymentCheckoutForRecovery(
            payment.order_id,
            payment.id,
            'Could not confirm whether order creation committed',
          );
          return { status: 'RECOVERY_REQUIRED' };
        }
        if (!order) {
          if (
            typeof error === 'object' &&
            error !== null &&
            'hasErrorLabel' in error &&
            typeof error.hasErrorLabel === 'function' &&
            error.hasErrorLabel('UnknownTransactionCommitResult')
          ) {
            this.logger.error(
              `Order transaction outcome is unknown for captured payment ${payment.id}`,
              error instanceof Error ? error.stack : String(error),
            );
            await this.markPaymentCheckoutForRecovery(
              payment.order_id,
              payment.id,
              'Order transaction commit result is unknown; reconcile order before refunding',
            );
            return { status: 'RECOVERY_REQUIRED' };
          }
          return this.refundCapturedPaymentAfterOrderFailure(
            payment.order_id,
            payment.id,
            checkout.totalPrice,
            error,
          );
        }
        await this.ensureOrderPlacedNotification(order);
      }
    }

    await this.markPaymentCheckoutCompleted(
      payment.order_id,
      payment.id,
      userId,
    );

    return { status: 'ORDER_CREATED', order };
  }

  private async refundCapturedPaymentAfterOrderFailure(
    razorpayOrderId: string,
    paymentId: string,
    amount: number,
    orderError: unknown,
  ): Promise<CapturedPaymentResult> {
    const message =
      orderError instanceof Error ? orderError.message : String(orderError);
    const checkoutModel = this.paymentCheckoutStore;
    const claimed = await checkoutModel.updateOne(
      {
        razorpayOrderId,
        status: PaymentCheckoutStatus.PROCESSING,
        paymentId,
      },
      {
        $set: {
          status: PaymentCheckoutStatus.REFUNDING,
          lastError: message.slice(0, 500),
        },
      },
    ).exec();
    if (claimed.matchedCount !== 1) {
      return { status: 'RECOVERY_REQUIRED' };
    }

    try {
      const refund = await this.paymentService.refundPayment(paymentId, amount);
      const saved = await checkoutModel.updateOne(
        {
          razorpayOrderId,
          status: PaymentCheckoutStatus.REFUNDING,
          paymentId,
        },
        {
          $set: {
            status: PaymentCheckoutStatus.REFUNDED,
            refundId: refund.id,
          },
        },
      ).exec();
      if (saved.matchedCount !== 1) {
        this.logger.error(
          `Refund ${refund.id} was issued for payment ${paymentId}, but checkout recovery status could not be saved`,
        );
        return { status: 'RECOVERY_REQUIRED' };
      }
      return { status: 'REFUNDED' };
    } catch (refundError) {
      const failure = await checkoutModel.updateOne(
        {
          razorpayOrderId,
          status: PaymentCheckoutStatus.REFUNDING,
          paymentId,
        },
        {
          $set: {
            status: PaymentCheckoutStatus.REFUND_FAILED,
            lastError:
              refundError instanceof Error
                ? refundError.message.slice(0, 500)
                : 'Payment refund failed',
          },
        },
      ).exec();
      this.logger.error(
        `Order creation failed for payment ${paymentId}; refund requires manual recovery`,
        refundError instanceof Error
          ? refundError.stack
          : String(refundError),
      );
      if (failure.matchedCount !== 1) {
        this.logger.error(
          `Could not persist refund failure status for payment ${paymentId}`,
        );
      }
      return { status: 'RECOVERY_REQUIRED' };
    }
  }

  private async markPaymentCheckoutForRecovery(
    razorpayOrderId: string,
    paymentId: string,
    reason: string,
  ): Promise<void> {
    await this.paymentCheckoutStore.updateOne(
      {
        razorpayOrderId,
        paymentId,
        status: PaymentCheckoutStatus.PROCESSING,
      },
      {
        $set: {
          status: PaymentCheckoutStatus.RECOVERY_REQUIRED,
          lastError: reason.slice(0, 500),
        },
      },
    ).exec();
  }

  async getPaymentCheckoutRecoveries() {
    if (!this.paymentCheckoutModel) {
      throw new Error('Payment checkout persistence is not configured');
    }
    return this.paymentCheckoutModel
      .find({
        $or: [
          {
            status: {
              $in: [
                PaymentCheckoutStatus.REFUNDING,
                PaymentCheckoutStatus.REFUND_FAILED,
                PaymentCheckoutStatus.RECOVERY_REQUIRED,
                PaymentCheckoutStatus.PROCESSING,
              ],
            },
          },
          { 'recoveryPaymentIds.0': { $exists: true } },
        ],
      })
      .select(
        'razorpayOrderId paymentId recoveryPaymentIds status totalPrice refundId lastError createdAt',
      )
      .sort({ createdAt: -1 })
      .lean()
      .exec();
  }

public async createOrder(
  orderDetail: CreateOrderDto,
  paymentInfo?: { razorpayPaymentId: string; razorpayOrderId: string },
  couponSnapshot?: CouponOrderSnapshot,
): Promise<OrderDocument> {
    const paymentMethod = orderDetail.paymentDetails?.method;
    if (paymentMethod !== 'COD' && paymentMethod !== 'ONLINE') {
      throw new BadRequestException('Unsupported payment method');
    }
    if (
      paymentMethod === 'ONLINE' &&
      (!paymentInfo?.razorpayPaymentId?.trim() ||
        !paymentInfo.razorpayOrderId?.trim())
    ) {
      throw new BadRequestException(
        'Online orders require verified payment details',
      );
    }
    if (
      paymentMethod === 'ONLINE' &&
      orderDetail.paymentDetails.transactionId &&
      orderDetail.paymentDetails.transactionId !==
        paymentInfo?.razorpayPaymentId
    ) {
      throw new BadRequestException(
        'Payment transaction ID does not match the verified payment',
      );
    }
    if (
      (orderDetail.userId && !this.isValidObjectId(orderDetail.userId)) ||
      orderDetail.items?.some((item) => !this.isValidObjectId(item.posterId))
    ) {
      throw new BadRequestException('Invalid ID format');
    }

      const { validatedItems, subtotal } = await this.validateOrderItems(orderDetail.items);
      let customerInfo: {
        userId: string;
        name: string;
        email: string;
        phone?: string;
      } | null = null;
      if (orderDetail.userId) {
        const user = await this.userModel.findById(orderDetail.userId);
        if (!user) {
          throw new NotFoundException('User not found');
        }
        customerInfo = {
          userId: orderDetail.userId,
          name: orderDetail.customer?.name || user.name,
          email: orderDetail.customer?.email || user.email,
          phone: orderDetail.customer?.phone || '',
        };
      }
      let couponValidation = couponSnapshot;
      if (orderDetail.couponCode && !couponValidation) {
        if (!orderDetail.userId || !this.couponService) {
          throw new BadRequestException('Coupons require an authenticated customer');
        }
        couponValidation = await this.couponService.validateCoupon(
          orderDetail.couponCode,
          orderDetail.userId,
          subtotal,
        );
      }
      if (
        couponValidation &&
        (!orderDetail.userId ||
          couponValidation.discountAmount < 0 ||
          couponValidation.discountAmount > subtotal ||
          (orderDetail.couponCode &&
            orderDetail.couponCode.trim().toUpperCase() !==
              couponValidation.code))
      ) {
        throw new BadRequestException('Coupon pricing is invalid');
      }
      const discountAmount = couponValidation?.discountAmount ?? 0;
      const basePrice = this.getPriceBreakdown(
        subtotal - discountAmount,
        orderDetail.shippingAddress.state,
      );
      const taxAmount = this.calculateTax(subtotal - discountAmount);
      const shippingCost = basePrice.shippingCost;
      const totalPrice =
        subtotal - discountAmount + shippingCost + taxAmount;
      if (Math.abs(orderDetail.paymentDetails.amount - totalPrice) > 0.01) {
        throw new BadRequestException('payment amount mismatch');
      }
      const transactionId =
        paymentMethod === 'ONLINE'
          ? paymentInfo?.razorpayPaymentId
          : undefined;
      const paymentDetails = {
        ...orderDetail.paymentDetails,
        transactionId,
      };
      const shippingAddress = {
        street: [
          orderDetail.shippingAddress.addressLine1,
          orderDetail.shippingAddress.addressLine2,
        ].filter(Boolean).join(', '),
        city: orderDetail.shippingAddress.city,
        state: orderDetail.shippingAddress.state,
        postalCode: orderDetail.shippingAddress.postalCode,
        country: orderDetail.shippingAddress.country,
      };
      const orderData = {
        customer: customerInfo,
        items: validatedItems,
        shippingAddress,
        paymentDetails,
        ...(paymentMethod === 'ONLINE' && transactionId
          ? { paymentIdempotencyKey: transactionId }
          : {}),
        status: OrderStatus.PENDING,
        isPaid: paymentMethod === 'ONLINE',
        shippingCost,
        taxAmount,
        totalPrice,
        ...(couponValidation
          ? {
              coupon: {
                couponId: new Types.ObjectId(couponValidation.couponId),
                code: couponValidation.code,
                discountAmount,
              },
            }
          : {}),
        notes: orderDetail.notes,
      };
      const quantitiesByPoster = new Map<string, number>();
      for (const item of validatedItems) {
        const posterId = item.posterId;
        quantitiesByPoster.set(
          posterId,
          (quantitiesByPoster.get(posterId) ?? 0) + item.quantity,
        );
      }

      const session = await this.orderModel.db.startSession();
      let savedOrder: OrderDocument | null = null;
      try {
        await session.withTransaction(async () => {
          for (const [posterId, quantity] of quantitiesByPoster) {
            const reservation = await this.posterModel
              .updateOne(
                {
                  _id: posterId,
                  isAvailable: { $ne: false },
                  stock: { $gte: quantity },
                },
                { $inc: { stock: -quantity } },
                { session },
              )
              .exec();

            if (reservation.matchedCount !== 1) {
              throw new BadRequestException(
                'Poster stock changed while placing your order. Please review your cart and try again.',
              );
            }
          }

          const order = new this.orderModel(orderData);
          if (couponValidation) {
            if (!this.couponService || !order.customer?.userId) {
              throw new Error('Coupon redemption is not configured');
            }
            await this.couponService.redeemCoupon(
              couponValidation,
              order.customer.userId.toString(),
              order._id,
              session,
              paymentMethod === 'COD',
            );
          }
          savedOrder = await order.save({ session });
          if (!savedOrder) {
            throw new BadRequestException('failed to create Order');
          }
        });
        if (!savedOrder) {
          throw new BadRequestException('failed to create Order');
        }
        const createdOrder = savedOrder;
        await this.markCartConverted(createdOrder);
        await this.notifyEmailSafely(
          'order-placed',
          createdOrder,
          () => this.orderEmailNotifications?.orderPlaced(createdOrder),
        );
        return createdOrder;
      } finally {
        await session.endSession();
      }
}

private async markCartConverted(order: OrderDocument): Promise<void> {
  const userId = order.customer?.userId;
  if (!userId) return;

  if (this.cartModel) {
    try {
      await this.cartModel.deleteOne({ userId }).exec();
    } catch (error) {
      this.logger.error(
        `Order ${String(order._id)} was placed, but the saved cart could not be cleared`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  if (this.emailOutbox) {
    try {
      await this.emailOutbox.cancelQueuedCartReminders(String(userId));
    } catch (error) {
      this.logger.error(
        `Order ${String(order._id)} was placed, but queued cart reminders could not be cancelled`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}

public async getAllOrders(page = 1, limit = 10): Promise<PaginatedOrdersResponse<OrderDocument>> {
  const validPage = Math.max(1, page);
  const validLimit = Math.min(50, Math.max(1, limit));
  const skip = (validPage - 1) * validLimit;
  const totalOrders = await this.orderModel.countDocuments().exec();
  const orders = await this.orderModel.find().sort({ createdAt: -1 }).skip(skip).limit(validLimit).exec();
  const totalPages = Math.ceil(totalOrders / validLimit);
  return {
    orders,
    pagination: {
      currentPage: validPage,
      totalPages,
      totalOrders,
      limit: validLimit,
      hasNextPage: validPage < totalPages,
      hasPrevPage: validPage > 1,
    },
  };
}

public async getAdminEarnings(
  startDate?: Date,
  endDateExclusive?: Date,
): Promise<{
  grossPosterSales: number;
  couponDiscounts: number;
  refundedPosterSales: number;
  netPosterEarnings: number;
  shippingCollected: number;
  taxCollected: number;
  paidOrderCount: number;
  refundedOrderCount: number;
  pendingRefundPosterSales: number;
  pendingRefundOrderCount: number;
}> {
  const createdAt: { $gte?: Date; $lt?: Date } = {};
  if (startDate) createdAt.$gte = startDate;
  if (endDateExclusive) createdAt.$lt = endDateExclusive;
  const [summary] = await this.orderModel
    .aggregate<{
      grossPosterSales: number;
      couponDiscounts: number;
      refundedPosterSales: number;
      netPosterEarnings: number;
      shippingCollected: number;
      taxCollected: number;
      paidOrderCount: number;
      refundedOrderCount: number;
      pendingRefundPosterSales: number;
      pendingRefundOrderCount: number;
    }>([
      {
        $match: {
          'paymentDetails.currency': 'INR',
          ...(Object.keys(createdAt).length > 0 ? { createdAt } : {}),
          $or: [
            { isPaid: true },
            { refundStatus: OrderRefundStatus.REFUNDED },
          ],
        },
      },
      {
        $project: {
          isPaid: { $eq: ['$isPaid', true] },
          isRefunded: {
            $eq: ['$refundStatus', OrderRefundStatus.REFUNDED],
          },
          hasPendingRefund: {
            $in: [
              '$refundStatus',
              [OrderRefundStatus.PROCESSING, OrderRefundStatus.MANUAL_PENDING],
            ],
          },
          shippingCost: '$shippingCost',
          taxAmount: '$taxAmount',
          couponDiscountAmount: {
            $cond: [
              {
                $and: [
                  { $isNumber: '$coupon.discountAmount' },
                  { $gte: ['$coupon.discountAmount', 0] },
                ],
              },
              '$coupon.discountAmount',
              0,
            ],
          },
          posterSubtotal: {
            $reduce: {
              input: {
                $cond: [{ $isArray: '$items' }, '$items', []],
              },
              initialValue: 0,
              in: {
                $cond: [
                  {
                    $and: [
                      { $isNumber: '$$this.price' },
                      { $gte: ['$$this.price', 0] },
                      { $isNumber: '$$this.quantity' },
                      { $gt: ['$$this.quantity', 0] },
                    ],
                  },
                  {
                    $add: [
                      '$$value',
                      { $multiply: ['$$this.price', '$$this.quantity'] },
                    ],
                  },
                  '$$value',
                ],
              },
            },
          },
        },
      },
      {
        $addFields: {
          couponDiscount: {
            $min: [
              { $max: ['$couponDiscountAmount', 0] },
              '$posterSubtotal',
            ],
          },
          netPosterSubtotal: {
            $max: [
              { $subtract: ['$posterSubtotal', '$couponDiscountAmount'] },
              0,
            ],
          },
        },
      },
      {
        $group: {
          _id: null,
          grossPosterSales: { $sum: '$posterSubtotal' },
          couponDiscounts: { $sum: '$couponDiscount' },
          refundedPosterSales: {
            $sum: {
              $cond: ['$isRefunded', '$netPosterSubtotal', 0],
            },
          },
          grossShippingCollected: { $sum: '$shippingCost' },
          refundedShippingCollected: {
            $sum: {
              $cond: ['$isRefunded', '$shippingCost', 0],
            },
          },
          grossTaxCollected: { $sum: '$taxAmount' },
          refundedTaxCollected: {
            $sum: {
              $cond: ['$isRefunded', '$taxAmount', 0],
            },
          },
          paidOrderCount: {
            $sum: { $cond: ['$isPaid', 1, 0] },
          },
          refundedOrderCount: {
            $sum: { $cond: ['$isRefunded', 1, 0] },
          },
          pendingRefundPosterSales: {
            $sum: {
              $cond: ['$hasPendingRefund', '$netPosterSubtotal', 0],
            },
          },
          pendingRefundOrderCount: {
            $sum: { $cond: ['$hasPendingRefund', 1, 0] },
          },
        },
      },
      {
        $project: {
          _id: 0,
          grossPosterSales: { $round: ['$grossPosterSales', 2] },
          couponDiscounts: { $round: ['$couponDiscounts', 2] },
          refundedPosterSales: { $round: ['$refundedPosterSales', 2] },
          netPosterEarnings: {
            $round: [
              {
                $subtract: [
                  {
                    $subtract: [
                      '$grossPosterSales',
                      '$couponDiscounts',
                    ],
                  },
                  '$refundedPosterSales',
                ],
              },
              2,
            ],
          },
          shippingCollected: {
            $round: [
              {
                $subtract: [
                  '$grossShippingCollected',
                  '$refundedShippingCollected',
                ],
              },
              2,
            ],
          },
          taxCollected: {
            $round: [
              { $subtract: ['$grossTaxCollected', '$refundedTaxCollected'] },
              2,
            ],
          },
          paidOrderCount: 1,
          refundedOrderCount: 1,
          pendingRefundPosterSales: {
            $round: ['$pendingRefundPosterSales', 2],
          },
          pendingRefundOrderCount: 1,
        },
      },
    ])
    .exec();

  return summary ?? {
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
  };
}

public async acceptOrder(orderId: string): Promise<OrderDocument> {
  return this.transitionOrder(
    orderId,
    OrderStatus.PENDING,
    OrderStatus.PROCESSING,
    'Only pending orders can be accepted',
  );
}

public async shipOrder(
  orderId: string,
  tracking: OrderMilestoneTrackingDto,
): Promise<OrderDocument> {
  this.validateMilestoneTracking(tracking);
  return this.transitionOrder(
    orderId,
    OrderStatus.PROCESSING,
    OrderStatus.SHIPPED,
    'Only processing orders can be shipped',
    tracking,
  );
}

public async addTrackingEvent(
  orderId: string,
  update: UpdateOrderTrackingDto,
): Promise<OrderDocument> {
  const hasLatitude = update.latitude !== undefined;
  const hasLongitude = update.longitude !== undefined;
  if (hasLatitude !== hasLongitude) {
    throw new BadRequestException(
      'Latitude and longitude must be provided together',
    );
  }

  const messageWithoutOutForDelivery = update.message.replace(
    /\bout\s+(?:for|of)\s+delivery\b/gi,
    '',
  );
  if (
    /\b(?:ship(?:ped|ping|ments?|s)?|deliver(?:ed|ing|y|ies)?)\b/i.test(
      messageWithoutOutForDelivery,
    )
  ) {
    throw new BadRequestException(
      'Tracking updates cannot include shipping or delivery status terms; use the status actions instead',
    );
  }

  const order = await this.findOrder(orderId);
  if (order.status !== OrderStatus.SHIPPED) {
    throw new BadRequestException(
      'Tracking updates are only available after shipping and before delivery',
    );
  }

  const event: OrderTrackingEvent = {
    type: OrderTrackingEventType.UPDATE,
    status: order.status,
    message: update.message.trim(),
    timestamp: new Date(),
    ...(update.location?.trim() ? { location: update.location.trim() } : {}),
    ...(update.latitude !== undefined && update.longitude !== undefined
      ? {
          coordinates: {
            latitude: update.latitude,
            longitude: update.longitude,
          },
        }
      : {}),
  };
  const updatedOrder = await this.orderModel
    .findOneAndUpdate(
      { _id: orderId, status: order.status },
      { $push: { trackingEvents: event } },
      { returnDocument: 'after', runValidators: true },
    )
    .exec();
  if (!updatedOrder) {
    throw new BadRequestException('Order status changed; refresh and try again');
  }
  return updatedOrder;
}

public async markOrderDelivered(
  orderId: string,
  tracking: OrderMilestoneTrackingDto,
  codPaymentReceived = false,
): Promise<OrderDocument> {
  this.validateMilestoneTracking(tracking);
  const order = await this.findOrder(orderId);
  if (order.status !== OrderStatus.SHIPPED) {
    throw new BadRequestException('Only shipped orders can be delivered');
  }

  const isCodOrder = order.paymentDetails.method === 'COD';
  if (isCodOrder && !order.isPaid && !codPaymentReceived) {
    throw new BadRequestException(
      'COD payment must be confirmed before marking the order delivered',
    );
  }

  const update = {
    $set: {
      status: OrderStatus.DELIVERED,
      ...(isCodOrder ? { isPaid: true } : {}),
    },
    $push: {
      trackingEvents: this.createStatusTrackingEvent(
        OrderStatus.DELIVERED,
        tracking,
      ),
    },
  };
  const filter = {
    _id: orderId,
    status: OrderStatus.SHIPPED,
    ...(isCodOrder
      ? { 'paymentDetails.method': 'COD', isPaid: order.isPaid }
      : {}),
  };
  const deliveredOrder = await this.orderModel
    .findOneAndUpdate(filter, update, { returnDocument: 'after' })
    .exec();
  if (!deliveredOrder) {
    throw new BadRequestException('Order status changed; refresh and try again');
  }
  await this.notifyEmailSafely(
    'order-delivered',
    deliveredOrder,
    () => this.orderEmailNotifications?.orderDelivered(deliveredOrder),
  );
  return deliveredOrder;
}

public async markCodPaymentReceived(orderId: string): Promise<OrderDocument> {
  if (!this.isValidObjectId(orderId)) {
    throw new BadRequestException('Invalid OrderId format');
  }
  const updatedOrder = await this.orderModel
    .findOneAndUpdate(
      {
        _id: orderId,
        status: OrderStatus.DELIVERED,
        'paymentDetails.method': 'COD',
        isPaid: false,
      },
      { $set: { isPaid: true } },
      { returnDocument: 'after' },
    )
    .exec();
  if (!updatedOrder) {
    throw new BadRequestException(
      'Only delivered, unpaid COD orders can be marked as paid',
    );
  }
  await this.notifyEmailSafely(
    'cod-payment-received',
    updatedOrder,
    () => this.orderEmailNotifications?.codPaymentReceived(updatedOrder),
  );
  return updatedOrder;
}

public async cancelOrder(orderId: string): Promise<OrderDocument> {
  return this.cancelOrderAndRestock(orderId);
}

public async cancelUserOrder(orderId: string, userId: string): Promise<OrderDocument> {
  if (!this.isValidObjectId(userId)) {
    throw new BadRequestException('Invalid userId format');
  }
  const cancelled = await this.cancelOrderAndRestock(orderId, userId);
  if (cancelled.paymentDetails.method !== 'ONLINE' || !cancelled.isPaid) {
    return cancelled;
  }
  return this.refundCancelledOrder(orderId);
}

private async cancelOrderAndRestock(
  orderId: string,
  userId?: string,
): Promise<OrderDocument> {
  if (!this.isValidObjectId(orderId)) {
    throw new BadRequestException('Invalid OrderId format');
  }

  let cancelled = await this.orderModel.findOneAndUpdate(
    {
      _id: orderId,
      status: {
        $in: [OrderStatus.PENDING, OrderStatus.PROCESSING, OrderStatus.SHIPPED],
      },
      'returnRequest.status': { $ne: ReturnRequestStatus.EXCHANGED },
      ...(userId ? { 'customer.userId': userId } : {}),
    },
    {
      $set: {
        status: OrderStatus.CANCELLED,
        stockRestored: false,
        ...(userId ? { cancelledByCustomer: true } : {}),
      },
    },
    { returnDocument: 'after' },
  ).exec();

  if (!cancelled) {
    cancelled = await this.orderModel.findOneAndUpdate(
      {
        _id: orderId,
        status: OrderStatus.CANCELLED,
        stockRestored: { $ne: true },
        ...(userId
          ? { 'customer.userId': userId, cancelledByCustomer: true }
          : {}),
      },
      { $set: { stockRestored: false } },
      { returnDocument: 'after' },
    ).exec();
  }

  if (!cancelled) {
    if (userId) {
      const ownedOrder = await this.orderModel.exists({
        _id: orderId,
        'customer.userId': userId,
      }).exec();
      if (!ownedOrder) {
        throw new NotFoundException(`Order with ID ${orderId} not found`);
      }
    }
    throw new BadRequestException('This order can no longer be cancelled');
  }

  const quantitiesByPoster = new Map<string, number>();
  for (const item of cancelled.items) {
    const posterId = item.posterId.toString();
    quantitiesByPoster.set(
      posterId,
      (quantitiesByPoster.get(posterId) ?? 0) + item.quantity,
    );
  }

  for (const [posterId, quantity] of quantitiesByPoster) {
    const result = await this.posterModel.updateOne(
      { _id: posterId, stockRestorationOrderIds: { $ne: orderId } },
      {
        $inc: { stock: quantity },
        $addToSet: { stockRestorationOrderIds: orderId },
      },
    ).exec();
    if (result.matchedCount === 0) {
      const posterWasRestored = await this.posterModel.exists({
        _id: posterId,
        stockRestorationOrderIds: orderId,
      }).exec();
      if (!posterWasRestored) {
        throw new NotFoundException(
          `Poster with ID ${posterId} could not be restocked`,
        );
      }
    }
  }

  const restockedOrder = await this.orderModel.findOneAndUpdate(
    { _id: orderId, status: OrderStatus.CANCELLED, stockRestored: { $ne: true } },
    { $set: { stockRestored: true } },
    { returnDocument: 'after' },
  ).exec();
  if (!restockedOrder) {
    const stockAlreadyRestored = await this.orderModel.exists({
      _id: orderId,
      status: OrderStatus.CANCELLED,
      stockRestored: true,
    }).exec();
    if (!stockAlreadyRestored) {
      throw new BadRequestException(
        'Order was cancelled, but stock restoration could not be confirmed',
      );
    }
  } else {
    cancelled = restockedOrder;
  }
  await this.notifyEmailSafely(
    'order-cancelled',
    cancelled,
    () => this.orderEmailNotifications?.orderCancelled(cancelled),
  );
  return cancelled;
}

public async refundCancelledOrder(orderId: string): Promise<OrderDocument> {
  if (!this.isValidObjectId(orderId)) throw new BadRequestException('Invalid OrderId format');
  const order = await this.orderModel.findOneAndUpdate(
    {
      _id: orderId,
      status: OrderStatus.CANCELLED,
      isPaid: true,
      'paymentDetails.method': 'ONLINE',
      'paymentDetails.transactionId': { $exists: true, $ne: '' },
      refundStatus: { $ne: OrderRefundStatus.PROCESSING },
    },
    { $set: { refundStatus: OrderRefundStatus.PROCESSING } },
    { returnDocument: 'after' },
  ).exec();
  if (!order) throw new BadRequestException('Only cancelled, paid online orders can be refunded');

  const transactionId = order.paymentDetails.transactionId;
  const keepCancelledStatus = order.cancelledByCustomer === true;
  if (!transactionId) {
    const failedRefund = await this.orderModel.updateOne(
      { _id: orderId, refundStatus: OrderRefundStatus.PROCESSING },
      { $set: { refundStatus: OrderRefundStatus.FAILED } },
    ).exec();
    if (failedRefund.matchedCount === 1) {
      await this.notifyEmailSafely(
        'cancellation-refund-failed',
        order,
        () =>
          this.orderEmailNotifications?.cancellationRefundFailed(order),
      );
    }
    throw new BadRequestException('Cancelled order has no payment transaction ID');
  }

  let refundId: string;
  try {
    const refund = await this.paymentService.refundPayment(transactionId, order.totalPrice);
    refundId = refund.id;
  } catch {
    const failedRefund = await this.orderModel.updateOne(
      { _id: orderId, refundStatus: OrderRefundStatus.PROCESSING },
      { $set: { refundStatus: OrderRefundStatus.FAILED } },
    ).exec();
    if (failedRefund.matchedCount !== 1) {
      throw new BadRequestException(
        'Refund failed and its status could not be saved; please check the order before retrying',
      );
    }
    await this.notifyEmailSafely(
      'cancellation-refund-failed',
      order,
      () => this.orderEmailNotifications?.cancellationRefundFailed(order),
    );
    throw new BadRequestException(
      'Order was cancelled, but the refund failed. An administrator can retry the refund.',
    );
  }

  const refunded = await this.orderModel.findOneAndUpdate(
    { _id: orderId, status: OrderStatus.CANCELLED, refundStatus: OrderRefundStatus.PROCESSING },
    {
      $set: {
        ...(!keepCancelledStatus ? { status: OrderStatus.CANCELLED_REFUNDED } : {}),
        isPaid: false,
        refundStatus: OrderRefundStatus.REFUNDED,
        refundId,
        refundCompletedAt: new Date(),
      },
    },
    { returnDocument: 'after' },
  ).exec();
  if (!refunded) throw new BadRequestException('Refund was issued but the order could not be updated');
  await this.notifyEmailSafely(
    'cancellation-refund-completed',
    refunded,
    () =>
      this.orderEmailNotifications?.cancellationRefundCompleted(refunded),
  );
  return refunded;
}

public async requestReturn(
  orderId: string,
  userId: string,
  message: string,
  type: ReturnRequestType = ReturnRequestType.RETURN,
  sourcePosterId?: string,
  quantity?: number,
  replacementPosterId?: string,
): Promise<OrderDocument> {
  const order = await this.findOrder(orderId);
  if (order.customer?.userId?.toString() !== userId) {
    throw new NotFoundException(`Order with ID ${orderId} not found`);
  }
  if (order.status !== OrderStatus.DELIVERED) {
    throw new BadRequestException('A return or exchange can only be requested for a delivered order');
  }
  if (
    order.returnRequest &&
    order.returnRequest.status !== ReturnRequestStatus.REJECTED
  ) {
    throw new BadRequestException('This order already has a return or exchange case');
  }

  const deliveredAt = [...(order.trackingEvents ?? [])]
    .reverse()
    .find(
      (event) =>
        event.type === OrderTrackingEventType.STATUS &&
        event.status === OrderStatus.DELIVERED,
    )?.timestamp;
  if (!deliveredAt || Number.isNaN(new Date(deliveredAt).getTime())) {
    throw new BadRequestException(
      'Delivery time is unavailable; contact support to request a return or exchange',
    );
  }
  const returnWindowMs = 7 * 24 * 60 * 60 * 1000;
  if (Date.now() - new Date(deliveredAt).getTime() > returnWindowMs) {
    throw new BadRequestException('The 7-day return and exchange window has expired');
  }
  if (new Date(deliveredAt).getTime() > Date.now()) {
    throw new BadRequestException('The recorded delivery time is invalid');
  }
  if (!message?.trim()) {
    throw new BadRequestException('A reason is required for a return or exchange');
  }

  const request: Record<string, unknown> = {
    message: message.trim(),
    type,
    status: ReturnRequestStatus.REQUESTED,
    requestedAt: new Date(),
  };
  if (type === ReturnRequestType.EXCHANGE) {
    if (
      !sourcePosterId ||
      !replacementPosterId ||
      !this.isValidObjectId(sourcePosterId) ||
      !this.isValidObjectId(replacementPosterId) ||
      !Number.isInteger(quantity) ||
      (quantity ?? 0) < 1
    ) {
      throw new BadRequestException(
        'Select an item, a positive whole quantity, and an exchange replacement',
      );
    }
    if (sourcePosterId === replacementPosterId) {
      throw new BadRequestException('Choose a different poster for an exchange');
    }
    const sourceQuantity = order.items
      .filter((item) => item.posterId.toString() === sourcePosterId)
      .reduce((total, item) => total + item.quantity, 0);
    if (sourceQuantity < quantity!) {
      throw new BadRequestException('Exchange quantity exceeds the purchased quantity');
    }

    const replacement = await this.posterModel
      .findById(replacementPosterId)
      .lean()
      .exec();
    if (
      !replacement ||
      replacement.isAvailable === false ||
      replacement.stock < quantity!
    ) {
      throw new BadRequestException('The exchange replacement is unavailable or out of stock');
    }
    const sourceItem = order.items.find(
      (item) => item.posterId.toString() === sourcePosterId,
    );
    if (!sourceItem || Math.abs(sourceItem.price - replacement.price) > 0.01) {
      throw new BadRequestException(
        'Exchanges currently require a replacement with the same unit price',
      );
    }
    Object.assign(request, {
      sourcePosterId,
      quantity,
      replacementPosterId,
    });
  } else if (
    type !== ReturnRequestType.RETURN ||
    sourcePosterId ||
    quantity !== undefined ||
    replacementPosterId
  ) {
    throw new BadRequestException('Invalid return or exchange request details');
  }

  const created = await this.orderModel
    .findOneAndUpdate(
      {
        _id: orderId,
        status: OrderStatus.DELIVERED,
        $or: [
          { 'returnRequest.status': { $exists: false } },
          { 'returnRequest.status': ReturnRequestStatus.REJECTED },
        ],
      },
      {
        $set: {
          status: OrderStatus.RETURN_REQUESTED,
          returnRequest: request,
        },
      },
      { returnDocument: 'after', runValidators: true },
    )
    .exec();
  if (!created) {
    throw new BadRequestException(
      'Order status changed or another return/exchange request was submitted; refresh and try again',
    );
  }
  await this.notifyEmailSafely(
    'return-requested',
    created,
    () => this.orderEmailNotifications?.returnRequested(created),
  );
  return created;
}

public async resolveReturnRequest(
  orderId: string,
  decision: ReturnRequestDecision,
  reason?: string,
): Promise<OrderDocument> {
  if (!this.isValidObjectId(orderId)) {
    throw new BadRequestException('Invalid OrderId format');
  }
  if (![ReturnRequestDecision.ACCEPT, ReturnRequestDecision.REJECT].includes(decision)) {
    throw new BadRequestException('Invalid return request decision');
  }

  const approved = decision === ReturnRequestDecision.ACCEPT;
  const requestFilter = approved
    ? {
        $or: [
          { 'returnRequest.status': ReturnRequestStatus.REQUESTED },
          {
            'returnRequest.type': ReturnRequestType.EXCHANGE,
            'returnRequest.status': {
              $in: [
                ReturnRequestStatus.APPROVED,
                ReturnRequestStatus.EXCHANGE_PROCESSING,
              ],
            },
          },
        ],
      }
    : {
        'returnRequest.status': {
          $in: [ReturnRequestStatus.REQUESTED, ReturnRequestStatus.APPROVED],
        },
      };
  const resolved = await this.orderModel.findOneAndUpdate(
    {
      _id: orderId,
      status: OrderStatus.RETURN_REQUESTED,
      ...requestFilter,
    },
    {
      $set: approved
        ? {
            'returnRequest.status': ReturnRequestStatus.APPROVED,
            'returnRequest.approvedAt': new Date(),
          }
        : {
            status: OrderStatus.DELIVERED,
            'returnRequest.status': ReturnRequestStatus.REJECTED,
            'returnRequest.resolutionMessage':
              reason?.trim() || 'The request did not meet the return/exchange policy.',
            'returnRequest.resolvedAt': new Date(),
          },
    },
    { returnDocument: 'after' },
  ).exec();
  if (!resolved) {
    throw new BadRequestException(
      approved
        ? 'No pending return or exchange request exists for this order'
        : 'Return or exchange request is already being processed or was resolved',
    );
  }
  if (!approved) {
    await this.notifyEmailSafely(
      'return-rejected',
      resolved,
      () => this.orderEmailNotifications?.returnRejected(resolved),
    );
  }
  if (approved) {
    await this.notifyEmailSafely(
      'return-approved',
      resolved,
      () => this.orderEmailNotifications?.returnApproved(resolved),
    );
  }
  if (
    approved &&
    resolved.returnRequest?.type === ReturnRequestType.EXCHANGE
  ) {
    return this.completeExchangeRequest(orderId);
  }
  return resolved;
}

public async completeReturnRequest(orderId: string): Promise<OrderDocument> {
  const order = await this.findOrder(orderId);
  if (
    order.status !== OrderStatus.RETURN_REQUESTED ||
    order.returnRequest?.status !== ReturnRequestStatus.APPROVED ||
    (order.returnRequest.type ?? ReturnRequestType.RETURN) !== ReturnRequestType.RETURN
  ) {
    throw new BadRequestException('Only an approved return can be completed after inspection');
  }

  const isCod = order.paymentDetails.method === 'COD';
  if (!order.isPaid || (!isCod && !order.paymentDetails.transactionId)) {
    throw new BadRequestException('An unpaid order cannot be refunded');
  }
  const isTestRefund = !isCod && this.paymentService.isTestMode();
  const nextRequestStatus = isCod
    ? ReturnRequestStatus.MANUAL_REFUND_PENDING
    : ReturnRequestStatus.REFUNDING;
  const scheduledAt = isTestRefund
    ? new Date(Date.now() + 15_000)
    : undefined;
  const testRefundId = isTestRefund
    ? `TEST-REFUND-${orderId}-${Date.now()}`
    : undefined;

  let locked = await this.orderModel.findOneAndUpdate(
    {
      _id: orderId,
      status: OrderStatus.RETURN_REQUESTED,
      'returnRequest.status': ReturnRequestStatus.APPROVED,
    },
    {
      $set: {
        'returnRequest.status': nextRequestStatus,
        refundStatus: isCod
          ? OrderRefundStatus.MANUAL_PENDING
          : OrderRefundStatus.PROCESSING,
        ...(scheduledAt ? { refundScheduledAt: scheduledAt } : {}),
        ...(testRefundId
          ? {
              refundId: testRefundId,
              'returnRequest.refundId': testRefundId,
            }
          : {}),
      },
    },
    { returnDocument: 'after' },
  ).exec();
  if (!locked) {
    throw new BadRequestException('Return request changed; refresh and try again');
  }

  try {
    await this.restockReturnItems(locked);
  } catch (error) {
    await this.orderModel.updateOne(
      { _id: orderId, 'returnRequest.status': nextRequestStatus },
      {
        $set: {
          'returnRequest.status': ReturnRequestStatus.APPROVED,
          refundStatus: OrderRefundStatus.FAILED,
        },
        $unset: {
          refundScheduledAt: 1,
          ...(isTestRefund ? { refundId: 1, 'returnRequest.refundId': 1 } : {}),
        },
      },
    ).exec();
    throw error;
  }

  try {
    const markedReceived = await this.orderModel.findOneAndUpdate(
      {
        _id: orderId,
        'returnRequest.status': nextRequestStatus,
      },
      { $set: { 'returnRequest.itemsReceivedAt': new Date() } },
      { returnDocument: 'after' },
    ).exec();
    if (markedReceived) {
      locked = markedReceived;
    } else {
      this.logger.error(
        `Could not persist the received-items notification marker for order ${orderId}`,
      );
    }
  } catch (error) {
    this.logger.error(
      `Could not persist the received-items notification marker for order ${orderId} (${this.emailErrorName(error)})`,
    );
  }

  await this.notifyEmailSafely(
    'return-received',
    locked,
    () => this.orderEmailNotifications?.returnReceived(locked),
  );
  if (isCod || isTestRefund) return locked;

  let refund: Awaited<ReturnType<PaymentService['refundPayment']>>;
  try {
    refund = await this.paymentService.refundPayment(
      order.paymentDetails.transactionId!,
      order.totalPrice,
    );
  } catch (error) {
    const failedRefund = await this.orderModel.updateOne(
      { _id: orderId, 'returnRequest.status': ReturnRequestStatus.REFUNDING },
      {
        $set: {
          'returnRequest.status': ReturnRequestStatus.APPROVED,
          refundStatus: OrderRefundStatus.FAILED,
        },
        $unset: { refundScheduledAt: 1 },
      },
    ).exec();
    if (failedRefund.matchedCount === 1) {
      await this.notifyEmailSafely(
        'return-refund-failed',
        locked,
        () => this.orderEmailNotifications?.returnRefundFailed(locked),
      );
    }
    throw error;
  }

  const refunded = await this.orderModel.findOneAndUpdate(
    {
      _id: orderId,
      'returnRequest.status': ReturnRequestStatus.REFUNDING,
    },
    {
      $set: {
        status: OrderStatus.RETURNED,
        isPaid: false,
        refundStatus: OrderRefundStatus.REFUNDED,
        refundId: refund.id,
        refundCompletedAt: new Date(),
        'returnRequest.status': ReturnRequestStatus.REFUNDED,
        'returnRequest.refundId': refund.id,
        'returnRequest.resolvedAt': new Date(),
      },
    },
    { returnDocument: 'after' },
  ).exec();
  if (!refunded) {
    throw new BadRequestException(
      `Refund ${refund.id} was issued, but the order status could not be updated; verify the provider refund before retrying`,
    );
  }
  await this.notifyEmailSafely(
    'return-refund-completed',
    refunded,
    () => this.orderEmailNotifications?.returnRefundCompleted(refunded),
  );
  return refunded;
}

public async confirmManualReturnRefund(orderId: string): Promise<OrderDocument> {
  if (!this.isValidObjectId(orderId)) {
    throw new BadRequestException('Invalid OrderId format');
  }
  const scheduledAt = new Date(Date.now() + 15_000);
  const processing = await this.orderModel.findOneAndUpdate(
    {
      _id: orderId,
      status: OrderStatus.RETURN_REQUESTED,
      'returnRequest.type': ReturnRequestType.RETURN,
      'returnRequest.status': ReturnRequestStatus.MANUAL_REFUND_PENDING,
      'paymentDetails.method': 'COD',
      isPaid: true,
    },
    {
      $set: {
        refundStatus: OrderRefundStatus.PROCESSING,
        refundScheduledAt: scheduledAt,
        'returnRequest.status': ReturnRequestStatus.REFUNDING,
      },
    },
    { returnDocument: 'after' },
  ).exec();
  if (!processing) {
    throw new BadRequestException(
      'Only a received, paid COD return awaiting refund confirmation can be processed',
    );
  }
  return processing;
}

public async completeExchangeRequest(orderId: string): Promise<OrderDocument> {
  if (!this.isValidObjectId(orderId)) {
    throw new BadRequestException('Invalid OrderId format');
  }
  let order = await this.orderModel.findOne({
    _id: orderId,
    status: OrderStatus.RETURN_REQUESTED,
    'returnRequest.type': ReturnRequestType.EXCHANGE,
    'returnRequest.status': {
      $in: [
        ReturnRequestStatus.APPROVED,
        ReturnRequestStatus.EXCHANGE_PROCESSING,
      ],
    },
  }).exec();
  if (!order) {
    throw new BadRequestException('No approved exchange is ready to complete');
  }

  if (order.returnRequest?.status === ReturnRequestStatus.APPROVED) {
    order = await this.orderModel.findOneAndUpdate(
      {
        _id: orderId,
        status: OrderStatus.RETURN_REQUESTED,
        'returnRequest.type': ReturnRequestType.EXCHANGE,
        'returnRequest.status': ReturnRequestStatus.APPROVED,
      },
      { $set: { 'returnRequest.status': ReturnRequestStatus.EXCHANGE_PROCESSING } },
      { returnDocument: 'after' },
    ).exec();
    if (!order) {
      throw new BadRequestException('Exchange request changed; refresh and try again');
    }
  }

  const request = order.returnRequest;
  const sourcePosterId = request?.sourcePosterId?.toString();
  const replacementPosterId = request?.replacementPosterId?.toString();
  const quantity = request?.quantity;
  if (
    !sourcePosterId ||
    !replacementPosterId ||
    !quantity ||
    sourcePosterId === replacementPosterId
  ) {
    await this.releaseExchangeProcessing(orderId);
    throw new BadRequestException('Exchange request details are incomplete');
  }

  if (!request.exchangeApplied) {
    const [sourcePoster, replacementPoster] = await Promise.all([
      this.posterModel.findById(sourcePosterId).lean().exec(),
      this.posterModel.findById(replacementPosterId).lean().exec(),
    ]);
    if (!sourcePoster || !replacementPoster) {
      await this.releaseExchangeProcessing(orderId);
      throw new NotFoundException('The original or replacement poster no longer exists');
    }
    const sourceItem = order.items.find(
      (item) => item.posterId.toString() === sourcePosterId,
    );
    if (
      replacementPoster.isAvailable === false ||
      !sourceItem ||
      Math.abs(sourceItem.price - replacementPoster.price) > 0.01
    ) {
      await this.releaseExchangeProcessing(orderId);
      throw new BadRequestException(
        'Replacement is unavailable or its price no longer matches the original item',
      );
    }

    const marker = `exchange:${orderId}`;
    const reservation = await this.posterModel.updateOne(
      {
        _id: replacementPosterId,
        isAvailable: { $ne: false },
        stock: { $gte: quantity },
        stockAdjustmentIds: { $ne: `${marker}:replacement` },
      },
      {
        $inc: { stock: -quantity },
        $addToSet: { stockAdjustmentIds: `${marker}:replacement` },
      },
    ).exec();
    if (reservation.matchedCount === 0) {
      const alreadyReserved = await this.posterModel.exists({
        _id: replacementPosterId,
        stockAdjustmentIds: `${marker}:replacement`,
      }).exec();
      if (!alreadyReserved) {
        await this.orderModel.updateOne(
          { _id: orderId, 'returnRequest.status': ReturnRequestStatus.EXCHANGE_PROCESSING },
          { $set: { 'returnRequest.status': ReturnRequestStatus.APPROVED } },
        ).exec();
        throw new BadRequestException('Replacement stock is no longer available');
      }
    }

    const restored = await this.posterModel.updateOne(
      {
        _id: sourcePosterId,
        stockAdjustmentIds: { $ne: `${marker}:original` },
      },
      {
        $inc: { stock: quantity },
        $addToSet: { stockAdjustmentIds: `${marker}:original` },
      },
    ).exec();
    if (restored.matchedCount === 0) {
      const alreadyRestored = await this.posterModel.exists({
        _id: sourcePosterId,
        stockAdjustmentIds: `${marker}:original`,
      }).exec();
      if (!alreadyRestored) {
        await this.posterModel.updateOne(
          {
            _id: replacementPosterId,
            stockAdjustmentIds: `${marker}:replacement`,
          },
          {
            $inc: { stock: quantity },
            $pull: { stockAdjustmentIds: `${marker}:replacement` },
          },
        ).exec();
        await this.orderModel.updateOne(
          { _id: orderId, 'returnRequest.status': ReturnRequestStatus.EXCHANGE_PROCESSING },
          { $set: { 'returnRequest.status': ReturnRequestStatus.APPROVED } },
        ).exec();
        throw new NotFoundException('The returned poster could not be restocked');
      }
    }

    let remainingToExchange = quantity;
    let replacementQuantity = 0;
    const updatedItems = order.items.flatMap((item) => {
      if (item.posterId.toString() !== sourcePosterId || remainingToExchange === 0) {
        return [{ posterId: item.posterId, quantity: item.quantity, price: item.price }];
      }
      const exchanged = Math.min(item.quantity, remainingToExchange);
      remainingToExchange -= exchanged;
      replacementQuantity += exchanged;
      return item.quantity > exchanged
        ? [{ posterId: item.posterId, quantity: item.quantity - exchanged, price: item.price }]
        : [];
    });
    if (remainingToExchange !== 0 || replacementQuantity !== quantity) {
      await this.posterModel.updateOne(
        {
          _id: replacementPosterId,
          stockAdjustmentIds: `${marker}:replacement`,
        },
        {
          $inc: { stock: quantity },
          $pull: { stockAdjustmentIds: `${marker}:replacement` },
        },
      ).exec();
      await this.posterModel.updateOne(
        { _id: sourcePosterId, stockAdjustmentIds: `${marker}:original` },
        {
          $inc: { stock: -quantity },
          $pull: { stockAdjustmentIds: `${marker}:original` },
        },
      ).exec();
      await this.orderModel.updateOne(
        { _id: orderId, 'returnRequest.status': ReturnRequestStatus.EXCHANGE_PROCESSING },
        { $set: { 'returnRequest.status': ReturnRequestStatus.APPROVED } },
      ).exec();
      throw new BadRequestException('Exchange quantity no longer matches the order');
    }

    const replacementLine = updatedItems.find(
      (item) => item.posterId.toString() === replacementPosterId,
    );
    if (replacementLine) {
      replacementLine.quantity += quantity;
    } else {
      updatedItems.push({
        posterId: replacementPoster._id,
        quantity,
        price: replacementPoster.price,
      });
    }

    order = await this.orderModel.findOneAndUpdate(
      {
        _id: orderId,
        status: OrderStatus.RETURN_REQUESTED,
        'returnRequest.status': ReturnRequestStatus.EXCHANGE_PROCESSING,
        'returnRequest.exchangeApplied': { $ne: true },
      },
      {
        $set: {
          items: updatedItems,
          'returnRequest.exchangeApplied': true,
        },
      },
      { returnDocument: 'after', runValidators: true },
    ).exec();
    if (!order) {
      throw new BadRequestException(
        'Exchange stock was updated, but the order update needs an admin retry',
      );
    }
  }

  const completed = await this.orderModel.findOneAndUpdate(
    {
      _id: orderId,
      status: OrderStatus.RETURN_REQUESTED,
      'returnRequest.type': ReturnRequestType.EXCHANGE,
      'returnRequest.status': ReturnRequestStatus.EXCHANGE_PROCESSING,
      'returnRequest.exchangeApplied': true,
    },
    {
      $set: {
        status: OrderStatus.PROCESSING,
        trackingEvents: [],
        'returnRequest.status': ReturnRequestStatus.EXCHANGED,
        'returnRequest.resolvedAt': new Date(),
      },
      $unset: { trackingNumber: 1 },
    },
    { returnDocument: 'after' },
  ).exec();
  if (!completed) {
    throw new BadRequestException('Exchange was applied but could not be finalized; retry it');
  }
  await this.notifyEmailSafely(
    'exchange-completed',
    completed,
    () => this.orderEmailNotifications?.exchangeCompleted(completed),
  );
  return completed;
}

private async releaseExchangeProcessing(orderId: string): Promise<void> {
  await this.orderModel.updateOne(
    {
      _id: orderId,
      'returnRequest.status': ReturnRequestStatus.EXCHANGE_PROCESSING,
      'returnRequest.exchangeApplied': { $ne: true },
    },
    { $set: { 'returnRequest.status': ReturnRequestStatus.APPROVED } },
  ).exec();
}

private async restockReturnItems(order: OrderDocument): Promise<void> {
  const quantities = new Map<string, number>();
  for (const item of order.items) {
    const posterId = item.posterId.toString();
    quantities.set(posterId, (quantities.get(posterId) ?? 0) + item.quantity);
  }
  const marker = `return:${order._id.toString()}`;
  for (const [posterId, quantity] of quantities) {
    const result = await this.posterModel.updateOne(
      { _id: posterId, stockAdjustmentIds: { $ne: marker } },
      {
        $inc: { stock: quantity },
        $addToSet: { stockAdjustmentIds: marker },
      },
    ).exec();
    if (result.matchedCount === 0) {
      const alreadyRestocked = await this.posterModel.exists({
        _id: posterId,
        stockAdjustmentIds: marker,
      }).exec();
      if (!alreadyRestocked) {
        throw new NotFoundException(`Poster ${posterId} could not be restocked`);
      }
    }
  }
}

private async findOrder(orderId: string): Promise<OrderDocument> {
  if (!this.isValidObjectId(orderId)) throw new BadRequestException('Invalid OrderId format');
  const order = await this.orderModel.findById(orderId).exec();
  if (!order) throw new NotFoundException(`Order with ID ${orderId} not found`);
  return order;
}

private async transitionOrder(
  orderId: string,
  currentStatus: OrderStatus,
  nextStatus: OrderStatus,
  invalidTransitionMessage: string,
  tracking?: OrderMilestoneTrackingDto,
): Promise<OrderDocument> {
  const order = await this.findOrder(orderId);
  if (order.status !== currentStatus) {
    throw new BadRequestException(invalidTransitionMessage);
  }

  let trackingEvent: OrderTrackingEvent | undefined;
  if (
    nextStatus === OrderStatus.SHIPPED ||
    nextStatus === OrderStatus.DELIVERED
  ) {
    if (!tracking) {
      throw new BadRequestException(
        'Location and coordinates are required for shipment status updates',
      );
    }
    trackingEvent = this.createStatusTrackingEvent(nextStatus, tracking);
  }
  const update = {
    $set: { status: nextStatus },
    ...(trackingEvent ? { $push: { trackingEvents: trackingEvent } } : {}),
  };
  const transitionedOrder = await this.orderModel.findOneAndUpdate(
    { _id: orderId, status: currentStatus },
    update,
    { returnDocument: 'after' },
  ).exec();
  if (!transitionedOrder) {
    throw new BadRequestException('Order status changed; refresh and try again');
  }
  if (nextStatus === OrderStatus.SHIPPED) {
    await this.notifyEmailSafely(
      'order-shipped',
      transitionedOrder,
      () => this.orderEmailNotifications?.orderShipped(transitionedOrder),
    );
  } else if (nextStatus === OrderStatus.PROCESSING) {
    await this.notifyEmailSafely(
      'order-accepted',
      transitionedOrder,
      () => this.orderEmailNotifications?.orderAccepted(transitionedOrder),
    );
  }
  return transitionedOrder;
}

private async notifyEmailSafely(
  event: string,
  order: OrderDocument,
  notify?: () => Promise<void> | undefined,
): Promise<void> {
  if (!notify) {
    return;
  }
  try {
    await notify();
  } catch (error) {
    this.logger.error(
      `Could not queue ${event} email for order ${String(order._id)}; the existing order operation was not affected (${this.emailErrorName(error)})`,
    );
  }
}

private emailErrorName(error: unknown): string {
  return error instanceof Error ? error.name : 'UnknownError';
}

private createStatusTrackingEvent(
  status: OrderStatus,
  tracking: OrderMilestoneTrackingDto,
): OrderTrackingEvent {
  const messages: Partial<Record<OrderStatus, string>> = {
    [OrderStatus.SHIPPED]: 'Your order has been shipped.',
    [OrderStatus.DELIVERED]: 'Your order has been delivered.',
  };
  const message = messages[status];
  if (!message) {
    throw new BadRequestException(
      `No tracking milestone message is configured for ${status}`,
    );
  }
  return {
    type: OrderTrackingEventType.STATUS,
    status,
    message,
    timestamp: new Date(),
    location: tracking.location.trim(),
    coordinates: {
      latitude: tracking.latitude,
      longitude: tracking.longitude,
    },
  };
}

private validateMilestoneTracking(tracking: OrderMilestoneTrackingDto): void {
  if (
    !tracking ||
    typeof tracking.location !== 'string' ||
    tracking.location.trim().length === 0 ||
    !Number.isFinite(tracking.latitude) ||
    tracking.latitude < -90 ||
    tracking.latitude > 90 ||
    !Number.isFinite(tracking.longitude) ||
    tracking.longitude < -180 ||
    tracking.longitude > 180
  ) {
    throw new BadRequestException(
      'A location and valid latitude and longitude are required',
    );
  }
}

public async getOrderByUserId(userId:string,page=1,limit=10):Promise<PaginatedOrdersResponse<OrderDocument>>{
if(!this.isValidObjectId(userId)){
  throw new BadRequestException('Invalid userId format');
}
const validPage= Math.max(1,page);
const validLimit= Math.min(50,Math.max(1,limit));
const skip = (validPage-1)* validLimit;
const totalOrders= await this.orderModel.countDocuments({'customer.userId':userId}).exec();
const orders= await this.orderModel.find({'customer.userId':userId}).sort({createdAt:-1}).skip(skip).limit(validLimit).exec();
const totalPages = Math.ceil(totalOrders/validLimit);
return {
  orders,
  pagination:{
    currentPage:validPage,
    totalPages,
    totalOrders,
    limit:validLimit,
    hasNextPage:validPage<totalPages,hasPrevPage:validPage>1,
  }
};
}

public async getOrderById(orderId:string,userId?:string,):Promise<OrderDocument>{
  if(!this.isValidObjectId(orderId)){
    throw new BadRequestException('Invalid OrderId format');
  }
  const order = await this.orderModel.findById(orderId).populate({
    path:'item.posterId',
    model:'Poster',
    select:'title, images dimensions material category',
  }).exec();
  if(!order){
    throw new NotFoundException(`Order with  Id ${orderId} not found `);
  }
  if(userId && order.customer?.userId?.toString()!==userId){
    throw new NotFoundException(`order with ID ${orderId} not found`);
  }
  return order ;
}

public async getOrderTracking(
  orderId: string,
  userId: string,
): Promise<{
  status: OrderStatus;
  trackingNumber?: string;
  trackingEvents: OrderTrackingEvent[];
}> {
  if (!this.isValidObjectId(orderId)) {
    throw new BadRequestException('Invalid OrderId format');
  }
  const order = await this.orderModel
    .findOne({ _id: orderId, 'customer.userId': userId })
    .select('status trackingNumber trackingEvents')
    .exec();
  if (!order) {
    throw new NotFoundException(`order with ID ${orderId} not found`);
  }
  return {
    status: order.status,
    ...(order.trackingNumber ? { trackingNumber: order.trackingNumber } : {}),
    trackingEvents: order.trackingEvents ?? [],
  };
}

public getPriceBreakdown(
  subtotal: number,
  state: string,
): OrderPriceBreakdown {
  if (!Number.isFinite(subtotal) || subtotal < 0) {
    throw new BadRequestException('Subtotal must be a non-negative number');
  }
  const freeShippingThreshold = 250;
  const remoteAreaSurcharge = this.getRemoteAreaSurcharge(state);
  const shippingCost = this.calculateShipping(subtotal, state);
  const taxAmount = this.calculateTax(subtotal);
  return {
    subtotal,
    shippingCost,
    taxAmount,
    totalPrice: subtotal + shippingCost + taxAmount,
    freeShippingThreshold,
    amountUntilFreeShipping: Math.max(0, freeShippingThreshold - subtotal),
    remoteAreaSurcharge,
  };
}

public async getCouponPriceBreakdown(
  code: string,
  subtotal: number,
  state: string,
  userId: string,
): Promise<CouponPriceBreakdown> {
  if (!this.couponService) {
    throw new Error('Coupon validation is not configured');
  }
  const coupon = await this.couponService.validateCoupon(code, userId, subtotal);
  const netSubtotal = subtotal - coupon.discountAmount;
  const basePrice = this.getPriceBreakdown(netSubtotal, state);
  const taxAmount = this.calculateTax(subtotal - coupon.discountAmount);
  return {
    ...basePrice,
    subtotal,
    couponId: coupon.couponId,
    discountAmount: coupon.discountAmount,
    couponCode: coupon.code,
    taxAmount,
    totalPrice:
      netSubtotal + basePrice.shippingCost + taxAmount,
  };
}

private calculateShipping(subtotal:number,state:string):number{
  const baseShipping= 50;
  const freeShippingThreshold= 250;
  const shipping = subtotal>= freeShippingThreshold ?0 :baseShipping;
  return shipping + this.getRemoteAreaSurcharge(state);
}

private getRemoteAreaSurcharge(state: string): number {
  const remoteStates=['Punjab','Uttar Pradesh','Ladakh'];
  return remoteStates.includes(state) ? 150 : 0;
}
private calculateTax(subTotal:number):number{
  return Math.round(subTotal*0.18)
}

  private isValidObjectId(id: string): boolean {
    return /^[0-9a-fA-f]{24}$/.test(id);
  }
}
