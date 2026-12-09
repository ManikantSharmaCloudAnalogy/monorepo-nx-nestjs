import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

export type OrderTrackingRateLimitDocument = OrderTrackingRateLimit & {
  _id: string;
};

@Schema({ collection: 'order_tracking_rate_limits', _id: false })
export class OrderTrackingRateLimit {
  @Prop({ type: String, required: true })
  _id!: string;

  @Prop({ required: true, min: 1 })
  count!: number;

  @Prop({ required: true })
  windowStartedAt!: Date;

  @Prop({ required: true })
  expiresAt!: Date;
}

export const OrderTrackingRateLimitSchema = SchemaFactory.createForClass(
  OrderTrackingRateLimit,
);

OrderTrackingRateLimitSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0, name: 'order_tracking_rate_limit_expiry' },
);
