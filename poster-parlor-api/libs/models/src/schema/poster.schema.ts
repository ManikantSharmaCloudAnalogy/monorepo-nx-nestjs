import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { PosterImage } from '@poster-parlor-api/shared';

export type PosterDocument = Poster & Document;

@Schema({ timestamps: true })
export class Poster {
  @Prop({ required: true })
  title!: string;

  @Prop({ required: true })
  imageUrl!: string;

  @Prop({ type: [Object], default: [] })
  images!: PosterImage[];

  @Prop({ default: '' })
  description?: string;

  @Prop({ default: true })
  isPublished!: boolean;
}

export const PosterSchema = SchemaFactory.createForClass(Poster);
