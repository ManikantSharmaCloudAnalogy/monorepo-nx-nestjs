import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type PosterCollectionDocument = PosterCollection &
  Document & { createdAt: Date; updatedAt: Date };

@Schema({ timestamps: true, collection: 'poster_collections' })
export class PosterCollection {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  ownerId!: Types.ObjectId;

  @Prop({ required: true, trim: true, minlength: 1, maxlength: 60 })
  name!: string;

  @Prop({ type: [{ type: Types.ObjectId, ref: 'Poster' }], default: [] })
  posterIds!: Types.ObjectId[];

  @Prop({ type: String, unique: true, sparse: true, select: false })
  shareToken?: string;

  @Prop({ type: String, unique: true, sparse: true, select: false })
  shareCode?: string;
}

export const PosterCollectionSchema =
  SchemaFactory.createForClass(PosterCollection);

PosterCollectionSchema.index({ ownerId: 1, createdAt: -1 });
