import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type OrderTrackingOtpChallengeDocument =
  OrderTrackingOtpChallenge & Document;

@Schema({ timestamps: true, collection: 'order_tracking_otp_challenges' })
export class OrderTrackingOtpChallenge {
  @Prop({ type: Types.ObjectId, ref: 'Order', required: true })
  orderId!: Types.ObjectId;

  @Prop({ required: true })
  emailFingerprint!: string;

  @Prop({ required: true, select: false })
  codeHash!: string;

  @Prop({ required: true })
  expiresAt!: Date;

  @Prop({ required: true })
  recordExpiresAt!: Date;

  @Prop({ type: Number, default: 0, min: 0 })
  attemptCount!: number;

  @Prop({ type: Date })
  lastSentAt?: Date;

  @Prop({ type: Date })
  sendWindowStartedAt?: Date;

  @Prop({ type: Number, default: 0, min: 0 })
  sendCount!: number;

  @Prop({ type: Date })
  consumedAt?: Date;

  @Prop({ type: String, select: false })
  grantHash?: string;

  @Prop({ type: Date })
  grantExpiresAt?: Date;
}

export const OrderTrackingOtpChallengeSchema = SchemaFactory.createForClass(
  OrderTrackingOtpChallenge,
);

OrderTrackingOtpChallengeSchema.index(
  { orderId: 1, emailFingerprint: 1 },
  { unique: true, name: 'uniq_order_tracking_otp_order_email' },
);
OrderTrackingOtpChallengeSchema.index(
  { recordExpiresAt: 1 },
  { expireAfterSeconds: 0, name: 'order_tracking_otp_expiry' },
);
