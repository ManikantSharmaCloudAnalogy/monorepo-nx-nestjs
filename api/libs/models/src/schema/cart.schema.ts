import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type CartDocument = Cart & Document;

@Schema({ _id: false })
export class CartItem {
  @Prop({ type: Types.ObjectId, ref: 'Poster', required: true })
  posterId!: Types.ObjectId;

  @Prop({
    type: Number,
    required: true,
    min: 1,
    max: Number.MAX_SAFE_INTEGER,
  })
  quantity!: number;
}

export const CartItemSchema = SchemaFactory.createForClass(CartItem);

@Schema({ timestamps: true, collection: 'carts' })
export class Cart {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId!: Types.ObjectId;

  @Prop({ type: [CartItemSchema], default: [] })
  items!: CartItem[];

  @Prop({ type: Date, required: true, default: Date.now })
  lastActivityAt!: Date;

  @Prop({ type: Number, min: 1 })
  activityVersion?: number;

  @Prop({ type: Number, min: 0 })
  reminderProcessedForVersion?: number;
}

export const CartSchema = SchemaFactory.createForClass(Cart);

CartSchema.index({ userId: 1 }, { unique: true });
CartSchema.index({ lastActivityAt: 1 });
CartSchema.index({ lastActivityAt: 1, reminderProcessedForVersion: 1 });
