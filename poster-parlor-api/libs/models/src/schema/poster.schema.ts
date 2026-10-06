import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type PosterDocument = Poster & Document;

@Schema({ timestamps: true })
export class Poster {
  @Prop({ required: true })
  title!: string;

  @Prop({ required: true })
  imageUrl!: string;

  @Prop({ default: '' })
  description?: string;

  @Prop({ default: true })
  isPublished!: boolean;
}

export const PosterSchema = SchemaFactory.createForClass(Poster);
