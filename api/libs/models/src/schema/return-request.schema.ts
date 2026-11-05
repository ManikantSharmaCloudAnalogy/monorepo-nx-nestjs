import { Schema as MongooseSchema, Types } from 'mongoose';

export enum ReturnRequestStatus {
  REQUESTED = 'REQUESTED',
  APPROVED = 'APPROVED',
  REFUNDING = 'REFUNDING',
  MANUAL_REFUND_PENDING = 'MANUAL_REFUND_PENDING',
  REJECTED = 'REJECTED',
  REFUNDED = 'REFUNDED',
  EXCHANGE_PROCESSING = 'EXCHANGE_PROCESSING',
  EXCHANGED = 'EXCHANGED',
}

export enum ReturnRequestType {
  RETURN = 'RETURN',
  EXCHANGE = 'EXCHANGE',
}

export interface OrderReturnRequest {
  message: string;
  type?: ReturnRequestType;
  status: ReturnRequestStatus;
  requestedAt: Date;
  approvedAt?: Date;
  itemsReceivedAt?: Date;
  resolvedAt?: Date;
  refundId?: string;
  resolutionMessage?: string;
  sourcePosterId?: Types.ObjectId | string;
  quantity?: number;
  replacementPosterId?: Types.ObjectId | string;
  exchangeApplied?: boolean;
}

export const OrderReturnRequestSchema = new MongooseSchema(
  {
    message: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: Object.values(ReturnRequestType),
      default: ReturnRequestType.RETURN,
    },
    status: {
      type: String,
      enum: Object.values(ReturnRequestStatus),
      required: true,
    },
    requestedAt: { type: Date, required: true },
    approvedAt: { type: Date },
    itemsReceivedAt: { type: Date },
    resolvedAt: { type: Date },
    refundId: { type: String },
    resolutionMessage: { type: String, trim: true, maxlength: 500 },
    sourcePosterId: { type: MongooseSchema.Types.ObjectId, ref: 'Poster' },
    quantity: { type: Number, min: 1 },
    replacementPosterId: {
      type: MongooseSchema.Types.ObjectId,
      ref: 'Poster',
    },
    exchangeApplied: { type: Boolean, default: false },
  },
  { _id: false },
);
