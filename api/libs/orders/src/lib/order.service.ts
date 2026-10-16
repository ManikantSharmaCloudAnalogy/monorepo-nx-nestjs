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
  OrderStatus,
  ReturnRequestDecision,
  ReturnRequestStatus,
  Poster,
  PosterDocument,
  User,
  UserDocument,
} from '@poster-parlor-api/models';
import { PaginatedOrdersResponse } from '@poster-parlor-api/shared';
import { Model } from 'mongoose';
import { PaymentService } from './payment.service';

const AUTO_DELIVERY_DELAY_MS = 30_000;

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
this.scheduleAutoDelivery(saveOrder);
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
  const order = await this.findOrder(orderId);
  if (order.status !== OrderStatus.PENDING) throw new BadRequestException('Only pending orders can be accepted');
  order.status = OrderStatus.PROCESSING;
  return order.save();
}

public async markOrderDelivered(orderId: string): Promise<OrderDocument> {
  const order = await this.findOrder(orderId);
  if (![OrderStatus.PROCESSING, OrderStatus.SHIPPED].includes(order.status)) {
    throw new BadRequestException('Only processing or shipped orders can be delivered');
  }
  order.status = OrderStatus.DELIVERED;
  return order.save();
}

public async cancelOrder(orderId: string): Promise<OrderDocument> {
  if (!this.isValidObjectId(orderId)) throw new BadRequestException('Invalid OrderId format');
  const cancelled = await this.orderModel.findOneAndUpdate(
    { _id: orderId, status: { $in: [OrderStatus.PENDING, OrderStatus.PROCESSING, OrderStatus.SHIPPED] } },
    { $set: { status: OrderStatus.CANCELLED } },
    { new: true },
  ).exec();
  if (!cancelled) throw new BadRequestException('This order can no longer be cancelled');
  await Promise.all(cancelled.items.map((item) => this.posterModel.findByIdAndUpdate(item.posterId, {
    $inc: { stock: item.quantity },
  }).exec()));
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
  if (!transactionId) {
    await this.orderModel.updateOne(
      { _id: orderId, refundStatus: OrderRefundStatus.PROCESSING },
      { $unset: { refundStatus: 1 } },
    ).exec();
    throw new BadRequestException('Cancelled order has no payment transaction ID');
  }

  let refundId: string;
  try {
    const refund = await this.paymentService.refundPayment(transactionId, order.totalPrice);
    refundId = refund.id;
  } catch (error) {
    await this.orderModel.updateOne(
      { _id: orderId, refundStatus: OrderRefundStatus.PROCESSING },
      { $unset: { refundStatus: 1 } },
    ).exec();
    throw error;
  }

  const refunded = await this.orderModel.findOneAndUpdate(
    { _id: orderId, status: OrderStatus.CANCELLED, refundStatus: OrderRefundStatus.PROCESSING },
    { $set: { status: OrderStatus.CANCELLED_REFUNDED, isPaid: false, refundStatus: OrderRefundStatus.REFUNDED, refundId } },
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

public async getOrderByUserId(userId:string,page=1,limit=10):Promise<PaginatedOrdersResponse<OrderDocument>>{
if(!this.isValidObjectId(userId)){
  throw new BadRequestException('Invalid userId format');
}
await this.deliverOverdueOrders(userId);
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

private scheduleAutoDelivery(order: OrderDocument): void {
  const timer = setTimeout(() => {
    void this.deliverOrder(order._id.toString()).catch(() => undefined);
  }, AUTO_DELIVERY_DELAY_MS);
  timer.unref?.();
}

private async deliverOrder(orderId: string) {
  return this.orderModel.findOneAndUpdate(
    {
      _id: orderId,
      status: { $in: [OrderStatus.PENDING, OrderStatus.PROCESSING, OrderStatus.SHIPPED] },
      createdAt: { $lte: new Date(Date.now() - AUTO_DELIVERY_DELAY_MS) },
    },
    { $set: { status: OrderStatus.DELIVERED, isPaid: true } },
    { new: true },
  ).exec();
}

private async deliverOverdueOrders(userId: string): Promise<void> {
  await this.orderModel.updateMany(
    {
      'customer.userId': userId,
      status: { $in: [OrderStatus.PENDING, OrderStatus.PROCESSING, OrderStatus.SHIPPED] },
      createdAt: { $lte: new Date(Date.now() - AUTO_DELIVERY_DELAY_MS) },
    },
    { $set: { status: OrderStatus.DELIVERED, isPaid: true } },
  ).exec();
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
