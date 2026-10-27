import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  CreateOrderDto,
  Order,
  OrderDocument,
  OrderRefundStatus,
  OrderTrackingEvent,
  OrderTrackingEventType,
  OrderMilestoneTrackingDto,
  OrderStatus,
  ReturnRequestDecision,
  ReturnRequestStatus,
  Poster,
  PosterDocument,
  UpdateOrderTrackingDto,
  User,
  UserDocument,
} from '@poster-parlor-api/models';
import { PaginatedOrdersResponse } from '@poster-parlor-api/shared';
import { Model } from 'mongoose';
import { PaymentService } from './payment.service';

@Injectable()
export class OrderService {
  constructor(
    @InjectModel(Order.name) private orderModel: Model<OrderDocument>,
    @InjectModel(Poster.name) private posterModel: Model<PosterDocument>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    private readonly paymentService: PaymentService,
  ) {}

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
public async createOrder(
  orderDetail: CreateOrderDto,
  paymentInfo?: { razorpayPaymentId?: string; razorpayOrderId?: string },
): Promise<OrderDocument> {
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
      const { shippingCost, taxAmount, totalPrice } = this.getPriceBreakdown(
        subtotal,
        orderDetail.shippingAddress.state,
      );
      if (Math.abs(orderDetail.paymentDetails.amount - totalPrice) > 0.01) {
        throw new BadRequestException('payment amount mismatch');
      }
      const transactionId =
        paymentInfo?.razorpayPaymentId || orderDetail.paymentDetails.transactionId;
      const paymentDetails = {
        ...orderDetail.paymentDetails,
        ...(transactionId ? { transactionId } : {}),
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
      const order = new this.orderModel({
        customer: customerInfo,
        items: validatedItems,
        shippingAddress,
        paymentDetails,
        status: OrderStatus.PENDING,
        isPaid: orderDetail.paymentDetails.method !== 'COD',
        shippingCost,
        taxAmount,
        totalPrice,
        notes: orderDetail.notes,
      });
const saveOrder= await order.save();
if(!saveOrder){
  throw new BadRequestException('failed to create Order');
}
for (const item of validatedItems){
  await this.posterModel.findByIdAndUpdate(item.posterId,{
    $inc:{stock:-item.quantity},
  });
}
return saveOrder;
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
      { new: true, runValidators: true },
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
    .findOneAndUpdate(filter, update, { new: true })
    .exec();
  if (!deliveredOrder) {
    throw new BadRequestException('Order status changed; refresh and try again');
  }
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
      { new: true },
    )
    .exec();
  if (!updatedOrder) {
    throw new BadRequestException(
      'Only delivered, unpaid COD orders can be marked as paid',
    );
  }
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
      ...(userId ? { 'customer.userId': userId } : {}),
    },
    {
      $set: {
        status: OrderStatus.CANCELLED,
        stockRestored: false,
        ...(userId ? { cancelledByCustomer: true } : {}),
      },
    },
    { new: true },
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
      { new: true },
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
    { new: true },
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
    { new: true },
  ).exec();
  if (!order) throw new BadRequestException('Only cancelled, paid online orders can be refunded');

  const transactionId = order.paymentDetails.transactionId;
  const keepCancelledStatus = order.cancelledByCustomer === true;
  if (!transactionId) {
    await this.orderModel.updateOne(
      { _id: orderId, refundStatus: OrderRefundStatus.PROCESSING },
      { $set: { refundStatus: OrderRefundStatus.FAILED } },
    ).exec();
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
    { new: true },
  ).exec();
  if (!refunded) throw new BadRequestException('Refund was issued but the order could not be updated');
  return refunded;
}

public async requestReturn(orderId: string, userId: string, message: string): Promise<OrderDocument> {
  const order = await this.findOrder(orderId);
  if (order.customer?.userId?.toString() !== userId) throw new NotFoundException(`Order with ID ${orderId} not found`);
  if (order.status !== OrderStatus.DELIVERED || order.returnRequest?.status === ReturnRequestStatus.REQUESTED || order.returnRequest?.status === ReturnRequestStatus.REFUNDED) {
    throw new BadRequestException('A return can only be requested for a delivered order without an active return');
  }
  order.status = OrderStatus.RETURN_REQUESTED;
  order.returnRequest = { message: message.trim(), status: ReturnRequestStatus.REQUESTED, requestedAt: new Date() };
  return order.save();
}

public async resolveReturnRequest(orderId: string, decision: ReturnRequestDecision): Promise<OrderDocument> {
  if (!this.isValidObjectId(orderId)) throw new BadRequestException('Invalid OrderId format');
  const order = await this.orderModel.findOne({
    _id: orderId,
    status: OrderStatus.RETURN_REQUESTED,
    'returnRequest.status': ReturnRequestStatus.REQUESTED,
  }).exec();
  if (!order) throw new BadRequestException('No pending return request exists for this order');

  if (decision === ReturnRequestDecision.REJECT) {
    const rejected = await this.orderModel.findOneAndUpdate(
      { _id: orderId, status: OrderStatus.RETURN_REQUESTED, 'returnRequest.status': ReturnRequestStatus.REQUESTED },
      { $set: { status: OrderStatus.DELIVERED, 'returnRequest.status': ReturnRequestStatus.REJECTED, 'returnRequest.resolvedAt': new Date() } },
      { new: true },
    ).exec();
    if (!rejected) throw new BadRequestException('Return request was already resolved');
    return rejected;
  }

  if (order.paymentDetails.method !== 'ONLINE' || !order.isPaid || !order.paymentDetails.transactionId) {
    throw new BadRequestException('Automatic refunds are only available for paid online orders');
  }
  const lockedOrder = await this.orderModel.findOneAndUpdate(
    { _id: orderId, status: OrderStatus.RETURN_REQUESTED, 'returnRequest.status': ReturnRequestStatus.REQUESTED },
    { $set: { 'returnRequest.status': ReturnRequestStatus.REFUNDING, refundStatus: OrderRefundStatus.PROCESSING } },
    { new: true },
  ).exec();
  if (!lockedOrder) throw new BadRequestException('Return request was already resolved');

  let refundId: string;
  try {
    const refund = await this.paymentService.refundPayment(order.paymentDetails.transactionId, order.totalPrice);
    refundId = refund.id;
  } catch (error) {
    await this.orderModel.updateOne(
      { _id: orderId, 'returnRequest.status': ReturnRequestStatus.REFUNDING },
      { $set: { 'returnRequest.status': ReturnRequestStatus.REQUESTED }, $unset: { refundStatus: 1 } },
    ).exec();
    throw error;
  }

  const refunded = await this.orderModel.findOneAndUpdate(
    { _id: orderId, 'returnRequest.status': ReturnRequestStatus.REFUNDING },
    { $set: { status: OrderStatus.RETURNED, isPaid: false, refundStatus: OrderRefundStatus.REFUNDED, refundId, 'returnRequest.status': ReturnRequestStatus.REFUNDED, 'returnRequest.refundId': refundId, 'returnRequest.resolvedAt': new Date() } },
    { new: true },
  ).exec();
  if (!refunded) throw new BadRequestException('Refund was issued but the order could not be updated');
  return refunded;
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
    { new: true },
  ).exec();
  if (!transitionedOrder) {
    throw new BadRequestException('Order status changed; refresh and try again');
  }
  return transitionedOrder;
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

public getPriceBreakdown(subtotal: number, state: string) {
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
