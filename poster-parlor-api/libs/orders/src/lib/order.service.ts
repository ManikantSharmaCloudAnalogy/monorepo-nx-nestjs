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
  OrderStatus,
  PaymentDetailsDto,
  Poster,
  PosterDocument,
  User,
  UserDocument,
} from '@poster-parlor-api/models';
import { PaginatedOrdersResponse } from '@poster-parlor-api/shared';
import { Model } from 'mongoose';

@Injectable()
export class OrderService {
  constructor(
    @InjectModel(Order.name) private orderModel: Model<OrderDocument>,
    @InjectModel(Poster.name) private posterModel: Model<PosterDocument>,
    @InjectModel(User.name) private userModel: Model<UserDocument>,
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
      if (poster.stock !== undefined && poster.stock < item.quantity) {
        throw new BadRequestException(
          `Insufficient stock for poster '${poster.title}'`,
        );
      }
      validatedItems.push({
        posterId: item.posterId,
        quantity: item.quantity,
        price: item.price,
      });
      subtotal += item.price * item.quantity;
    }
    return { validatedItems, subtotal };
  }
public async createOrder(
  orderDetail: CreateOrderDto,
  paymentInfo?: { razorpayPaymentId?: string; razorpayOrderId?: string },
): Promise<OrderDocument> {
  try {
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
          phone: orderDetail.customer?.phone,
        };
      }
      const shippingCost =
        orderDetail.shippingCost ??
        this.calculateShipping(subtotal, orderDetail.shippingAddress.state);
      const taxAmount = orderDetail.taxAmount ?? this.calculateTax(subtotal);
      const totalPrice =
        orderDetail.totalPrice ?? subtotal + shippingCost + taxAmount;
      if (Math.abs(orderDetail.paymentDetails.amount - totalPrice) > 0.01) {
        throw new BadRequestException('payment amount mismatch');
      }
      const paymentDetails = {
        ...orderDetail.paymentDetails,
        transactionId:
          paymentInfo?.razorpayPaymentId ||
          orderDetail.paymentDetails.transactionId ||
          '',
      };
      const order = new this.orderModel({
        customer: customerInfo,
        items: validatedItems,
        shippingAddress: orderDetail.shippingAddress,
        paymentDetails,
        status: orderDetail.status || OrderStatus.PENDING,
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
  } catch (error) {
throw error;
    }
}
public async getOrderByUserId(userId:string,page:number=1,limit:number=10):Promise<PaginatedOrdersResponse>{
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
}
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

private calculateShipping(subtotal:number,state:string):number{
  const baseShipping= 50;
  const freeShippingThreshold= 250;
  const shipping = subtotal>= freeShippingThreshold ?0 :baseShipping;
  const remoteStates=['Punjab','Uttar Pradeesh','Ladaakh'];
  const remoteCharge= remoteStates.includes(state)?150:0;
return shipping+remoteCharge;
}
private calculateTax(subTotal:number):number{
  return Math.round(subTotal*0.18)
}

  private isValidObjectId(id: string): boolean {
    return /^[0-9a-fA-f]{24}$/.test(id);
  }
}
