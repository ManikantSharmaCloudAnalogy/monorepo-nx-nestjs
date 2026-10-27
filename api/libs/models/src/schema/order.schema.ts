import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type OrderDocument = Order & Document;

export enum OrderStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  SHIPPED = 'SHIPPED',
  DELIVERED = 'DELIVERED',
  CANCELLED = 'CANCELLED',
  CANCELLED_REFUNDED = 'CANCELLED_REFUNDED',
  RETURN_REQUESTED = 'RETURN_REQUESTED',
  RETURNED = 'RETURNED',
}

export enum OrderRefundStatus {
  PROCESSING = 'PROCESSING',
  REFUNDED = 'REFUNDED',
  FAILED = 'FAILED',
}

export enum ReturnRequestStatus {
  REQUESTED = 'REQUESTED',
  REFUNDING = 'REFUNDING',
  REJECTED = 'REJECTED',
  REFUNDED = 'REFUNDED',
}

export interface OrderReturnRequest {
  message: string;
  status: ReturnRequestStatus;
  requestedAt: Date;
  resolvedAt?: Date;
  refundId?: string;
}

export enum OrderTrackingEventType {
  STATUS = 'STATUS',
  UPDATE = 'UPDATE',
}

@Schema({ _id: false })
export class TrackingCoordinates {
  @Prop({ required: true, min: -90, max: 90 })
  latitude!: number;

  @Prop({ required: true, min: -180, max: 180 })
  longitude!: number;
}

const TrackingCoordinatesSchema =
  SchemaFactory.createForClass(TrackingCoordinates);

@Schema({ _id: false })
export class OrderTrackingEvent {
  @Prop({ type: String, enum: OrderTrackingEventType })
  type?: OrderTrackingEventType;

  @Prop({ required: true, enum: OrderStatus })
  status!: OrderStatus;

  @Prop({ required: true, trim: true, minlength: 1 })
  message!: string;

  @Prop({ required: true, default: Date.now })
  timestamp!: Date;

  @Prop({ trim: true })
  location?: string;

  @Prop({ type: TrackingCoordinatesSchema, required: false })
  coordinates?: TrackingCoordinates;
}

const OrderTrackingEventSchema =
  SchemaFactory.createForClass(OrderTrackingEvent);

export interface OrderItem {
  posterId: Types.ObjectId | string; // Can be populated
  quantity: number;
  price: number;
}

export interface ShippingAddress {
  street: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}

export interface PaymentDetails {
  method: string;
  transactionId?: string;
  amount: number;
  currency: string;
}

export interface CustomerInfo {
  userId: Types.ObjectId | string; // Can be populated
  name: string;
  email: string;
  phone: string;
}

@Schema({ timestamps: true, collection: 'orders' })
export class Order {
  @Prop({
    required: true,
    type: {
      userId: { type: Types.ObjectId, ref: 'User', required: true },
      name: { type: String, required: true },
      email: { type: String, required: true },
      phone: { type: String, required: true },
    },
  })
  customer!: CustomerInfo;

  @Prop({
    required: true,
    type: [
      {
        posterId: { type: Types.ObjectId, ref: 'Poster', required: true },
        quantity: { type: Number, required: true, min: 1 },
        price: { type: Number, required: true, min: 0 },
      },
    ],
  })
  items!: OrderItem[];

  @Prop({
    required: true,
    type: {
      street: { type: String, required: true },
      city: { type: String, required: true },
      state: { type: String, required: true },
      postalCode: { type: String, required: true },
      country: { type: String, required: true },
    },
  })
  shippingAddress!: ShippingAddress;

  @Prop({
    required: true,
    type: {
      method: { type: String, required: true },
      transactionId: {
        type: String,
        required: function (this: PaymentDetails) {
          return this.method !== 'COD';
        },
      },
      amount: { type: Number, required: true, min: 0 },
      currency: { type: String, required: true },
    },
  })
  paymentDetails!: PaymentDetails;

  @Prop({
    required: true,
    enum: OrderStatus,
    default: OrderStatus.PENDING,
    index: true,
  })
  status!: OrderStatus;

  @Prop({ default: false })
  isPaid!: boolean;

  @Prop({ type: String, enum: OrderRefundStatus })
  refundStatus?: OrderRefundStatus;

  @Prop({ type: String })
  refundId?: string;

  @Prop({ type: Date })
  refundCompletedAt?: Date;

  @Prop({ type: Boolean, default: false })
  cancelledByCustomer?: boolean;

  @Prop({ type: Boolean, default: false })
  stockRestored?: boolean;

  @Prop({ required: true, min: 0 })
  shippingCost!: number;

  @Prop({ required: true, min: 0 })
  taxAmount!: number;

  @Prop({ required: true, min: 0 })
  totalPrice!: number;

  @Prop({ type: String })
  trackingNumber?: string;

  @Prop({
    type: [OrderTrackingEventSchema],
    default: undefined,
  })
  trackingEvents?: OrderTrackingEvent[];

  @Prop({ type: String })
  notes?: string;

  @Prop({
    type: {
      message: { type: String, required: true },
      status: { type: String, enum: ReturnRequestStatus, required: true },
      requestedAt: { type: Date, required: true },
      resolvedAt: { type: Date },
      refundId: { type: String },
    },
  })
  returnRequest?: OrderReturnRequest;
}

export const OrderSchema = SchemaFactory.createForClass(Order);

OrderSchema.index({ 'customer.userId': 1, createdAt: -1 });
OrderSchema.index({ status: 1, createdAt: -1 });
OrderSchema.index({ 'paymentDetails.transactionId': 1 });
 