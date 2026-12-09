import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
export type NotificationOutboxDocument = NotificationOutbox & { _id: string };

export enum NotificationOutboxStatus {
  QUEUED = 'QUEUED',
  PROCESSING = 'PROCESSING',
  SENT = 'SENT',
  FAILED = 'FAILED',
}

@Schema({ timestamps: true, collection: 'notification_outbox', _id: false })
export class NotificationOutbox {
  @Prop({ type: String, required: true })
  _id!: string;

  @Prop({ required: true, trim: true })
  eventKey!: string;

  @Prop({ required: true, trim: true })
  to!: string;

  @Prop({ required: true, trim: true })
  subject!: string;

  @Prop({ required: true })
  text!: string;

  @Prop()
  html?: string;

  @Prop({
    type: String,
    enum: NotificationOutboxStatus,
    default: NotificationOutboxStatus.QUEUED,
    index: true,
  })
  status!: NotificationOutboxStatus;

  @Prop({ type: Number, default: 0, min: 0 })
  attempts!: number;

  @Prop({ type: Date, default: Date.now, index: true })
  nextAttemptAt!: Date;

  @Prop({ type: Date })
  lockUntil?: Date;

  @Prop({ type: Date })
  sentAt?: Date;

  @Prop({ type: String, maxlength: 100 })
  lastErrorCode?: string;

  @Prop({ type: Date })
  expiresAt?: Date;

  @Prop({ type: Boolean, default: false })
  redactContentAfterSend!: boolean;
}

export const NotificationOutboxSchema =
  SchemaFactory.createForClass(NotificationOutbox);

NotificationOutboxSchema.index(
  { status: 1, nextAttemptAt: 1, createdAt: 1 },
  { name: 'notification_outbox_due_items' },
);
NotificationOutboxSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0, name: 'notification_outbox_expiry' },
);
