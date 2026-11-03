import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type WishlistDocument = Wishlist &
  Document & { createdAt: Date; updatedAt: Date };

@Schema({ timestamps: true, collection: 'wishlists' })
export class Wishlist {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  userId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Poster', required: true })
  posterId!: Types.ObjectId;
}

export const WishlistSchema = SchemaFactory.createForClass(Wishlist);

WishlistSchema.index({ userId: 1, posterId: 1 }, { unique: true });
WishlistSchema.index({ userId: 1, createdAt: -1 });
