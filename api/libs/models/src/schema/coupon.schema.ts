import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type CouponDocument = Coupon & Document;

export enum CouponDiscountType {
  PERCENTAGE = 'PERCENTAGE',
  FIXED = 'FIXED',
}

@Schema({ timestamps: true, collection: 'coupons' })
export class Coupon {
  @Prop({ required: true, trim: true, uppercase: true, maxlength: 32 })
  code!: string;

  @Prop({ required: true, enum: CouponDiscountType })
  discountType!: CouponDiscountType;

  @Prop({ required: true, min: 0.01 })
  discountValue!: number;

  @Prop({ type: Number, min: 0, default: 0 })
  minimumOrderAmount!: number;

  @Prop({ type: Number, min: 0.01 })
  maximumDiscount?: number;

  @Prop({ type: Number, min: 1, default: null })
  usageLimit?: number | null;

  @Prop({ type: Number, min: 0, default: 0 })
  usageCount!: number;

  @Prop({ type: Boolean, default: true })
  isActive!: boolean;

  @Prop({ type: Date, required: true, default: Date.now })
  startsAt!: Date;

  @Prop({ type: Date })
  expiresAt?: Date;
}

export const CouponSchema = SchemaFactory.createForClass(Coupon);
CouponSchema.index({ code: 1 }, { unique: true, name: 'uniq_coupon_code' });

@Schema({ timestamps: true, collection: 'coupon_redemptions' })
export class CouponRedemption {
  @Prop({ type: Types.ObjectId, ref: Coupon.name, required: true })
  couponId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Order', required: true })
  orderId!: Types.ObjectId;

  @Prop({ required: true, trim: true, uppercase: true })
  code!: string;

  @Prop({ required: true, min: 0 })
  discountAmount!: number;
}

export type CouponRedemptionDocument = CouponRedemption & Document;

export const CouponRedemptionSchema =
  SchemaFactory.createForClass(CouponRedemption);
CouponRedemptionSchema.index(
  { couponId: 1, userId: 1 },
  { unique: true, name: 'uniq_coupon_redemption_per_customer' },
);
CouponRedemptionSchema.index(
  { couponId: 1, orderId: 1 },
  { unique: true, name: 'uniq_coupon_redemption_per_order' },
);
