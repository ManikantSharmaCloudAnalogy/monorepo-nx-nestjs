import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type PosterQuestionDocument = PosterQuestion & Document;

@Schema({ _id: false })
export class PosterQuestionAnswer {
  @Prop({ required: true, trim: true, minlength: 1, maxlength: 1000 })
  text!: string;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true })
  answeredBy!: Types.ObjectId;

  @Prop({ type: Date, required: true })
  answeredAt!: Date;
}

export const PosterQuestionAnswerSchema =
  SchemaFactory.createForClass(PosterQuestionAnswer);

@Schema({ timestamps: true, collection: 'poster_questions' })
export class PosterQuestion {
  @Prop({ type: Types.ObjectId, ref: 'Poster', required: true, index: true })
  posterId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId!: Types.ObjectId;

  @Prop({ required: true, trim: true, minlength: 3, maxlength: 500 })
  question!: string;

  @Prop({ type: PosterQuestionAnswerSchema, required: false })
  answer?: PosterQuestionAnswer;

  @Prop({ type: Boolean, default: true, index: true })
  isVisible!: boolean;

  createdAt!: Date;

  updatedAt!: Date;
}

export const PosterQuestionSchema =
  SchemaFactory.createForClass(PosterQuestion);

PosterQuestionSchema.index({ posterId: 1, createdAt: -1 });
PosterQuestionSchema.index({ posterId: 1, isVisible: 1, createdAt: -1 });
