import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isEmail } from 'class-validator';
import { ClientSession, Model } from 'mongoose';
import {
  NotificationOutbox,
  NotificationOutboxDocument,
  NotificationOutboxStatus,
} from '@poster-parlor-api/models';

export interface QueueEmailInput {
  eventKey: string;
  to: string;
  subject: string;
  text: string;
  html?: string;
  expiresAt?: Date;
  redactContentAfterSend?: boolean;
}

const MAX_EMAIL_BYTES = 512 * 1024;
const MAX_SUBJECT_BYTES = 998;

@Injectable()
export class EmailOutboxService {
  constructor(
    @InjectModel(NotificationOutbox.name)
    private readonly outboxModel: Model<NotificationOutbox>,
  ) {}

  async enqueue(
    input: QueueEmailInput,
    session?: ClientSession,
  ): Promise<NotificationOutboxDocument> {
    const normalizedInput = {
      ...input,
      eventKey:
        typeof input.eventKey === 'string'
          ? input.eventKey.trim()
          : input.eventKey,
      to: typeof input.to === 'string' ? input.to.trim() : input.to,
      subject:
        typeof input.subject === 'string'
          ? input.subject.trim()
          : input.subject,
    };
    this.validateInput(normalizedInput);

    try {
      const email = await this.outboxModel
        .findOneAndUpdate(
          { _id: normalizedInput.eventKey },
          {
            $setOnInsert: {
              _id: normalizedInput.eventKey,
              ...normalizedInput,
              status: NotificationOutboxStatus.QUEUED,
              attempts: 0,
              nextAttemptAt: new Date(),
            },
          },
          {
            upsert: true,
            returnDocument: 'after',
            setDefaultsOnInsert: true,
            ...(session ? { session } : {}),
          },
        )
        .exec();
      if (!email) {
        throw new Error('Email outbox upsert returned no document');
      }
      return email;
    } catch (error) {
      if (!this.isDuplicateKeyError(error)) {
        throw error;
      }

      const existingQuery = this.outboxModel.findOne({
        _id: normalizedInput.eventKey,
      });
      if (session) {
        existingQuery.session(session);
      }
      const existing = await existingQuery.exec();
      if (!existing) {
        throw error;
      }
      return existing;
    }
  }

  async cancelQueuedCartReminders(userId: string): Promise<void> {
    if (!/^[\da-f]{24}$/i.test(userId)) {
      throw new Error('Cart reminder user id is invalid');
    }

    await this.outboxModel
      .updateMany(
        {
          _id: { $regex: `^cart-reminder:${userId}:` },
          status: NotificationOutboxStatus.QUEUED,
        },
        {
          $set: {
            status: NotificationOutboxStatus.FAILED,
            lastErrorCode: 'USER_OPTED_OUT',
          },
        },
      )
      .exec();
  }

  async cancelQueuedCartReminder(eventKey: string): Promise<void> {
    if (!/^cart-reminder:[\da-f]{24}:\d+$/i.test(eventKey)) {
      throw new Error('Cart reminder event key is invalid');
    }

    await this.outboxModel
      .updateOne(
        { _id: eventKey, status: NotificationOutboxStatus.QUEUED },
        {
          $set: {
            status: NotificationOutboxStatus.FAILED,
            lastErrorCode: 'CART_NO_LONGER_ELIGIBLE',
          },
        },
      )
      .exec();
  }

  private validateInput(input: QueueEmailInput): void {
    const hasControlCharacters =
      typeof input.eventKey === 'string' &&
      Array.from(input.eventKey).some((character) => {
        const code = character.charCodeAt(0);
        return code < 32 || code === 127;
      });
    if (
      typeof input.eventKey !== 'string' ||
      !input.eventKey.trim() ||
      hasControlCharacters
    ) {
      throw new Error('Email eventKey is required');
    }
    if (input.eventKey.length > 200) {
      throw new Error('Email eventKey must not exceed 200 characters');
    }
    if (
      typeof input.to !== 'string' ||
      !isEmail(input.to) ||
      /[\r\n]/.test(input.to)
    ) {
      throw new Error('Email recipient is invalid');
    }
    if (
      typeof input.subject !== 'string' ||
      !input.subject.trim() ||
      /[\r\n]/.test(input.subject) ||
      Buffer.byteLength(input.subject, 'utf8') > MAX_SUBJECT_BYTES
    ) {
      throw new Error('Email subject is invalid');
    }
    if (
      (typeof input.text !== 'string' || !input.text.trim()) &&
      (typeof input.html !== 'string' || !input.html.trim())
    ) {
      throw new Error('Email must include text or HTML content');
    }
    if (input.html !== undefined && typeof input.html !== 'string') {
      throw new Error('Email HTML content must be a string');
    }
    if (
      input.expiresAt !== undefined &&
      (!(input.expiresAt instanceof Date) ||
        Number.isNaN(input.expiresAt.getTime()))
    ) {
      throw new Error('Email expiry must be a valid date');
    }
    if (
      input.redactContentAfterSend !== undefined &&
      typeof input.redactContentAfterSend !== 'boolean'
    ) {
      throw new Error('Email redaction option must be a boolean');
    }
    const bodyBytes =
      Buffer.byteLength(input.text ?? '', 'utf8') +
      Buffer.byteLength(input.html ?? '', 'utf8');
    if (bodyBytes > MAX_EMAIL_BYTES) {
      throw new Error('Email content exceeds the 512 KB limit');
    }
  }

  private isDuplicateKeyError(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 11000
    );
  }
}
