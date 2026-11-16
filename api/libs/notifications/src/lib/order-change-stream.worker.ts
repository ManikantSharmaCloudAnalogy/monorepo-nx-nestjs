import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'crypto';
import { ResumeToken, Timestamp } from 'mongodb';
import { Model } from 'mongoose';
import {
  NotificationOutbox,
  Order,
  OrderDocument,
} from '@poster-parlor-api/models';
import {
  OrderChangeNotification,
  OrderEmailNotificationsService,
} from './order-email-notifications.service';

const CHECKPOINT_ID = 'orders';
const LEASE_DURATION_MS = 60_000;
const LEASE_RENEW_INTERVAL_MS = 15_000;
const RECONNECT_DELAY_MS = 2_000;
const INVALID_RESUME_TOKEN_CODE = 260;
const CHANGE_STREAM_HISTORY_LOST_CODE = 286;

interface ChangeStreamCheckpoint {
  _id: string;
  resumeToken?: ResumeToken;
  startAtOperationTime?: Timestamp;
  leaseOwner?: string;
  leaseUntil?: Date;
  updatedAt?: Date;
}

@Injectable()
export class OrderChangeStreamWorker
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(OrderChangeStreamWorker.name);
  private readonly ownerId = randomUUID();
  private stream?: ReturnType<Model<OrderDocument>['watch']>;
  private leaseTimer?: ReturnType<typeof setInterval>;
  private stopping = false;
  private leaseLost = false;

  constructor(
    @InjectModel(Order.name)
    private readonly orderModel: Model<OrderDocument>,
    @InjectModel(NotificationOutbox.name)
    private readonly outboxModel: Model<NotificationOutbox>,
    private readonly notifications: OrderEmailNotificationsService,
  ) {}

  onModuleInit(): void {
    void this.run();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopping = true;
    if (this.leaseTimer) {
      clearInterval(this.leaseTimer);
    }
    await this.closeStream();
    try {
      await this.checkpointCollection().updateOne(
        { _id: CHECKPOINT_ID, leaseOwner: this.ownerId },
        { $unset: { leaseOwner: 1, leaseUntil: 1 } },
      );
    } catch (error) {
      this.logger.warn(
        `Could not release order notification stream lease during shutdown (${this.safeErrorCode(error)})`,
      );
    }
  }

  private async run(): Promise<void> {
    let reconnectDelay = RECONNECT_DELAY_MS;
    while (!this.stopping) {
      try {
        if (!(await this.acquireLease())) {
          await this.delay(RECONNECT_DELAY_MS);
          continue;
        }
        await this.consumeChanges();
        reconnectDelay = RECONNECT_DELAY_MS;
      } catch (error) {
        if (!this.stopping) {
          if (this.isResumeTokenInvalid(error)) {
            try {
              await this.recoverFromInvalidResumeToken();
              this.logger.error(
                'Order notification change stream resume token is invalid or expired; restarting from the current MongoDB operation time. Changes before that point may not have been notified.',
              );
              reconnectDelay = RECONNECT_DELAY_MS;
              continue;
            } catch (recoveryError) {
              this.logger.error(
                `Could not recover the invalid order notification checkpoint (${this.safeErrorDetail(recoveryError)})`,
              );
            }
          }
          this.logger.error(
            `Order notification change stream paused; it will retry from the last saved checkpoint (${this.safeErrorDetail(error)})`,
          );
          await this.delay(reconnectDelay);
          reconnectDelay = Math.min(reconnectDelay * 2, 60_000);
        }
      }
      if (!this.stopping && reconnectDelay === RECONNECT_DELAY_MS) {
        await this.delay(RECONNECT_DELAY_MS);
      }
    }
  }

  private async acquireLease(): Promise<boolean> {
    const now = new Date();
    const collection = this.checkpointCollection();
    const update = await collection.updateOne(
      {
        _id: CHECKPOINT_ID,
        $or: [
          { leaseUntil: { $exists: false } },
          { leaseUntil: { $lte: now } },
          { leaseOwner: this.ownerId },
        ],
      },
      {
        $set: {
          leaseOwner: this.ownerId,
          leaseUntil: new Date(now.getTime() + LEASE_DURATION_MS),
        },
      },
    );
    if (update.matchedCount === 1) {
      return true;
    }

    try {
      await collection.insertOne({
        _id: CHECKPOINT_ID,
        leaseOwner: this.ownerId,
        leaseUntil: new Date(now.getTime() + LEASE_DURATION_MS),
      });
      return true;
    } catch (error) {
      if (this.safeErrorCode(error) === '11000') {
        return false;
      }
      throw error;
    }
  }

  private async consumeChanges(): Promise<void> {
    let checkpoint = await this.checkpointCollection().findOne({
      _id: CHECKPOINT_ID,
      leaseOwner: this.ownerId,
    });
    if (!checkpoint) {
      throw new Error('Order notification stream lease was lost');
    }
    if (!checkpoint.resumeToken && !checkpoint.startAtOperationTime) {
      const operationTime = await this.currentOperationTime();
      await this.checkpointCollection().updateOne(
        {
          _id: CHECKPOINT_ID,
          leaseOwner: this.ownerId,
          resumeToken: { $exists: false },
          startAtOperationTime: { $exists: false },
        },
        { $set: { startAtOperationTime: operationTime as Timestamp } },
      );
      checkpoint = await this.checkpointCollection().findOne({
        _id: CHECKPOINT_ID,
        leaseOwner: this.ownerId,
      });
      if (!checkpoint?.startAtOperationTime && !checkpoint?.resumeToken) {
        throw new Error('Could not persist the initial change stream position');
      }
    }

    this.leaseLost = false;
    const options = {
      fullDocument: 'updateLookup' as const,
      ...(checkpoint.resumeToken
        ? { resumeAfter: checkpoint.resumeToken }
        : { startAtOperationTime: checkpoint.startAtOperationTime }),
    };
    const stream = this.orderModel.watch([], options);
    this.stream = stream;
    this.leaseTimer = setInterval(() => {
      void this.renewLease();
    }, LEASE_RENEW_INTERVAL_MS);
    this.leaseTimer.unref?.();

    this.logger.log(
      checkpoint.resumeToken
        ? 'Resuming order notification change stream from its durable checkpoint'
        : 'Starting order notification change stream',
    );

    try {
      while (!this.stopping && !this.leaseLost) {
        const change = await stream.next();
        if (!change) {
          break;
        }
        if (this.stopping || this.leaseLost) {
          break;
        }
        await this.processChange(change);
      }
    } finally {
      if (this.leaseTimer) {
        clearInterval(this.leaseTimer);
        this.leaseTimer = undefined;
      }
      if (this.stream === stream) {
        this.stream = undefined;
      }
      await stream.close();
    }
  }

  private async processChange(
    change: {
      _id: ResumeToken;
      operationType: string;
      fullDocument?: OrderDocument | null;
      updateDescription?: { updatedFields?: Record<string, unknown> };
    },
  ): Promise<void> {
    if (change.fullDocument) {
      const operationType = change.operationType;
      if (
        operationType === 'insert' ||
        operationType === 'update' ||
        operationType === 'replace'
      ) {
        const notificationChange: OrderChangeNotification = {
          operationType,
          order: change.fullDocument,
          ...(change.updateDescription?.updatedFields
            ? { updatedFields: change.updateDescription.updatedFields }
            : {}),
        };
        await this.notifications.processOrderChange(notificationChange);
      }
    }

    const now = new Date();
    const checkpoint = await this.checkpointCollection().updateOne(
      { _id: CHECKPOINT_ID, leaseOwner: this.ownerId },
      {
        $set: {
          resumeToken: change._id,
          updatedAt: now,
          leaseUntil: new Date(now.getTime() + LEASE_DURATION_MS),
        },
      },
    );
    if (checkpoint.matchedCount !== 1) {
      throw new Error('Order notification stream lease was lost');
    }
  }

  private async renewLease(): Promise<void> {
    try {
      const result = await this.checkpointCollection().updateOne(
        { _id: CHECKPOINT_ID, leaseOwner: this.ownerId },
        {
          $set: {
            leaseUntil: new Date(Date.now() + LEASE_DURATION_MS),
          },
        },
      );
      if (result.matchedCount === 1) {
        return;
      }
      this.leaseLost = true;
      await this.closeStream();
    } catch (error) {
      this.logger.error(
        `Could not renew order notification stream lease (${this.safeErrorCode(error)})`,
      );
      this.leaseLost = true;
      await this.closeStream();
    }
  }

  private checkpointCollection() {
    return this.outboxModel.db.collection<ChangeStreamCheckpoint>(
      'notification_change_stream_state',
    );
  }

  private async recoverFromInvalidResumeToken(): Promise<void> {
    const collection = this.checkpointCollection();
    const checkpoint = await collection.findOne({
      _id: CHECKPOINT_ID,
      leaseOwner: this.ownerId,
    });
    if (!checkpoint?.resumeToken) {
      throw new Error('Order notification stream lease or resume token was lost');
    }

    const operationTime = await this.currentOperationTime();
    const now = new Date();
    const result = await collection.updateOne(
      {
        _id: CHECKPOINT_ID,
        leaseOwner: this.ownerId,
        resumeToken: checkpoint.resumeToken,
      },
      {
        $unset: { resumeToken: 1 },
        $set: {
          startAtOperationTime: operationTime,
          updatedAt: now,
          leaseUntil: new Date(now.getTime() + LEASE_DURATION_MS),
        },
      },
    );
    if (result.matchedCount !== 1) {
      throw new Error('Order notification stream checkpoint changed during recovery');
    }
  }

  private async currentOperationTime(): Promise<Timestamp> {
    const database = this.outboxModel.db.db;
    if (!database) {
      throw new Error('MongoDB connection is not ready for change streams');
    }
    const hello = await database.admin().command({ hello: 1 });
    const operationTime = hello['operationTime'];
    if (typeof operationTime !== 'object' || operationTime === null) {
      throw new Error('MongoDB did not provide an operation time');
    }
    return operationTime as Timestamp;
  }

  private isResumeTokenInvalid(error: unknown): boolean {
    if (typeof error !== 'object' || error === null) {
      return false;
    }
    const code = 'code' in error ? error.code : undefined;
    const codeName = 'codeName' in error ? error.codeName : undefined;
    return (
      code === INVALID_RESUME_TOKEN_CODE ||
      code === String(INVALID_RESUME_TOKEN_CODE) ||
      code === CHANGE_STREAM_HISTORY_LOST_CODE ||
      code === String(CHANGE_STREAM_HISTORY_LOST_CODE) ||
      codeName === 'InvalidResumeToken' ||
      codeName === 'ChangeStreamHistoryLost'
    );
  }

  private async closeStream(): Promise<void> {
    if (this.stream) {
      try {
        await this.stream.close();
      } catch (error) {
        if (!this.stopping) {
          this.logger.warn(
            `Could not close order notification change stream (${this.safeErrorCode(error)})`,
          );
        }
      }
      this.stream = undefined;
    }
  }

  private safeErrorCode(error: unknown): string {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (typeof error.code === 'string' || typeof error.code === 'number')
    ) {
      return String(error.code).slice(0, 100);
    }
    return error instanceof Error ? error.name : 'UnknownError';
  }

  private safeErrorDetail(error: unknown): string {
    if (error instanceof TypeError) {
      return `${error.name}: ${error.message}`;
    }
    return this.safeErrorCode(error);
  }

  private delay(milliseconds: number): Promise<void> {
    return new Promise((resolve) => {
      setTimeout(resolve, milliseconds);
    });
  }
}
