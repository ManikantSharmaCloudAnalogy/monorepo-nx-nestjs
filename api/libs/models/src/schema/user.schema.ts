import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type UserDocument = User & Document;

export enum UserRole {
  USER = 'USER',
  ADMIN = 'ADMIN',
}

@Schema({ _id: true })
export class SavedDeliveryAddress {
  _id!: Types.ObjectId;

  @Prop({ required: true, trim: true, maxlength: 40 })
  label!: string;

  @Prop({ required: true, trim: true, maxlength: 100 })
  recipientName!: string;

  @Prop({ required: true, trim: true, match: /^\d{10}$/ })
  phone!: string;

  @Prop({ required: true, trim: true, maxlength: 200 })
  addressLine1!: string;

  @Prop({ trim: true, maxlength: 200 })
  addressLine2?: string;

  @Prop({ required: true, trim: true, maxlength: 100 })
  city!: string;

  @Prop({ required: true, trim: true, maxlength: 100 })
  state!: string;

  @Prop({ required: true, trim: true, match: /^\d{6}$/ })
  postalCode!: string;

  @Prop({ required: true, trim: true, maxlength: 100 })
  country!: string;
}

const SavedDeliveryAddressSchema =
  SchemaFactory.createForClass(SavedDeliveryAddress);

@Schema({ timestamps: true })
export class User {
  @Prop({ required: true, unique: true })
  email!: string;

  @Prop({ required: true })
  name!: string;

  @Prop({ type: String, enum: UserRole, default: UserRole.USER })
  role!: UserRole;

  @Prop({ default: true })
  isActive!: boolean;

  @Prop({ type: Date, default: null })
  lastLogin!: Date | null;

  @Prop({ type: String, default: null })
  googleId?: string | null;

  @Prop({ type: String, default: null, select: false })
  passwordHash?: string | null;

  @Prop({ type: [SavedDeliveryAddressSchema], default: [] })
  savedAddresses!: SavedDeliveryAddress[];

  @Prop({ type: String, default: null })
  defaultAddressId!: string | null;

  @Prop({ type: Boolean, default: false })
  cartReminderEmailsEnabled!: boolean;

  @Prop({ type: Date })
  cartReminderConsentAt?: Date;
}

export const UserSchema = SchemaFactory.createForClass(User);
