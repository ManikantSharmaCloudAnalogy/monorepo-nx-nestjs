import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type PaymentCheckoutDocument = PaymentCheckout & Document;

export enum PaymentCheckoutStatus {
  CREATED = 'CREATED',
  PAYMENT_FAILED = 'PAYMENT_FAILED',
  PROCESSING = 'PROCESSING',
  COMPLETED = 'COMPLETED',
  REFUNDING = 'REFUNDING',
  REFUNDED = 'REFUNDED',
  REFUND_FAILED = 'REFUND_FAILED',
  RECOVERY_REQUIRED = 'RECOVERY_REQUIRED',
}

@Schema({ timestamps: true, collection: 'payment_checkouts' })
export class PaymentCheckout {
  @Prop({ type: String, required: true })
  razorpayOrderId!: string;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId!: Types.ObjectId;

  @Prop({
    type: [
      {
        posterId: { type: Types.ObjectId, ref: 'Poster', required: true },
        quantity: { type: Number, required: true, min: 1 },
        price: { type: Number, required: true, min: 0 },
      },
    ],
    required: true,
  })
  items!: { posterId: Types.ObjectId | string; quantity: number; price: number }[];

  @Prop({
    type: {
      addressLine1: { type: String, required: true },
      addressLine2: { type: String },
      city: { type: String, required: true },
      state: { type: String, required: true },
      postalCode: { type: String, required: true },
      country: { type: String, required: true },
    },
    required: true,
  })
  shippingAddress!: {
    addressLine1: string;
    addressLine2?: string;
    city: string;
    state: string;
    postalCode: string;
    country: string;
  };

  @Prop({
    type: {
      name: { type: String, required: true },
      email: { type: String, required: true },
      phone: { type: String, default: '' },
    },
    required: true,
  })
  customer!: { name: string; email: string; phone: string };

  @Prop({ required: true, min: 0 })
  shippingCost!: number;

  @Prop({ required: true, min: 0 })
  taxAmount!: number;

  @Prop({ required: true, min: 0 })
  totalPrice!: number;

  @Prop({ type: Types.ObjectId, ref: 'Coupon' })
  couponId?: Types.ObjectId;

  @Prop({ type: String, trim: true, uppercase: true })
  couponCode?: string;

  @Prop({ type: Number, min: 0, default: 0 })
  discountAmount?: number;

  @Prop({ type: String })
  notes?: string;

  @Prop({ type: String, enum: PaymentCheckoutStatus, default: PaymentCheckoutStatus.CREATED })
  status!: PaymentCheckoutStatus;

  @Prop({ type: String })
  paymentId?: string;

  @Prop({ type: String })
  refundId?: string;

  @Prop({ type: String, maxlength: 500 })
  lastError?: string;

  @Prop({ type: [String], default: [] })
  recoveryPaymentIds!: string[];
}

export const PaymentCheckoutSchema =
  SchemaFactory.createForClass(PaymentCheckout);

PaymentCheckoutSchema.index(
  { razorpayOrderId: 1 },
  { unique: true, name: 'uniq_payment_checkout_razorpay_order' },
);
