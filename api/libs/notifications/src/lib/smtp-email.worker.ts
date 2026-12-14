import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createTransport } from 'nodemailer';
import type { SMTPSentMessageInfo, Transporter } from 'nodemailer';
import { Model } from 'mongoose';
import { AppConfigService } from '@poster-parlor-api/config';
import {
  NotificationOutbox,
  NotificationOutboxDocument,
  NotificationOutboxStatus,
} from '@poster-parlor-api/models';

const POLL_INTERVAL_MS = 5_000;
const CLAIM_LEASE_MS = 5 * 60_000;
const MAX_ATTEMPTS = 8;
const INITIAL_RETRY_DELAY_MS = 10_000;
const MAX_RETRY_DELAY_MS = 6 * 60 * 60_000;

@Injectable()
export class SmtpEmailWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SmtpEmailWorker.name);
  private readonly transporter?: Transporter<SMTPSentMessageInfo>;
  private readonly sender?: string;
  private timer?: ReturnType<typeof setInterval>;
  private processing = false;

  constructor(
    @InjectModel(NotificationOutbox.name)
    private readonly outboxModel: Model<NotificationOutbox>,
    config: AppConfigService,
  ) {
    const smtp = config.smtpConfig;
    if (smtp.enabled) {
      if (!smtp.host || !smtp.port || !smtp.from) {
        this.logger.error(
          'SMTP configuration is incomplete; email delivery is disabled',
        );
        return;
      }
      if (/[\r\n]/.test(smtp.from)) {
        this.logger.error(
          'SMTP_FROM contains a line break; email delivery is disabled',
        );
        return;
      }
      if (Boolean(smtp.user) !== Boolean(smtp.password)) {
        this.logger.error(
          'SMTP_USER and SMTP_PASS must be configured together; email delivery is disabled',
        );
        return;
      }
      this.sender = smtp.from;
      this.transporter = createTransport({
        host: smtp.host,
        port: smtp.port,
        secure: smtp.port === 465,
        requireTLS: smtp.port !== 465,
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 30_000,
        ...(smtp.user && smtp.password
          ? { auth: { user: smtp.user, pass: smtp.password } }
          : {}),
      });
    }
  }

  async onModuleInit(): Promise<void> {
    await this.ensureOutboxIndexes();
    if (!this.transporter) {
      this.logger.warn(
        'SMTP delivery is disabled; queued emails will remain pending',
      );
      return;
    }
    if (process.env['VERCEL']) {
      this.logger.log('SMTP outbox processing is scheduled through Vercel Cron');
      return;
    }
    this.logger.log(
      `SMTP email worker enabled; polling every ${POLL_INTERVAL_MS} ms`,
    );
    this.timer = setInterval(() => {
      void this.processNextEmail();
    }, POLL_INTERVAL_MS);
    this.timer.unref?.();
    void this.processNextEmail();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
    }
    this.transporter?.close();
  }

  async processNextEmail(): Promise<void> {
    if (!this.transporter || this.processing) {
      return;
    }
    this.processing = true;
    try {
      const now = new Date();
      await this.expireOutboxItems(now);
      await this.failExpiredFinalAttempts(now);
      const email = await this.claimNextEmail(now);
      if (!email) {
        return;
      }

      let result: SMTPSentMessageInfo;
      try {
        result = await this.transporter.sendMail({
          from: this.sender,
          to: email.to,
          subject: email.subject,
          text: email.text,
          ...(email.html ? { html: email.html } : {}),
        });
        if (
          (result.rejected ?? []).length > 0 ||
          (result.accepted ?? []).length === 0
        ) {
          throw new Error('SMTP_RECIPIENT_REJECTED');
        }
      } catch (error) {
        await this.recordFailure(email, error);
        return;
      }

      try {
        const updateResult = await this.outboxModel
          .updateOne(
            { _id: email._id, status: NotificationOutboxStatus.PROCESSING },
            {
              $set: {
                status: NotificationOutboxStatus.SENT,
                sentAt: new Date(),
              },
              $unset: {
                lockUntil: 1,
                lastErrorCode: 1,
                ...(email.redactContentAfterSend
                  ? { text: 1, html: 1 }
                  : {}),
              },
            },
          )
          .exec();
        if (updateResult.matchedCount !== 1) {
          this.logger.error(
            `SMTP accepted outbox item ${String(email._id)}, but its status update matched no document; delivery may be retried`,
          );
        }
      } catch (error) {
        this.logger.error(
          `SMTP accepted outbox item ${String(email._id)}, but its sent status could not be saved; it will be retried after the claim expires`,
          this.safeErrorCode(error),
        );
      }
    } catch (error) {
      this.logger.error(
        'Email outbox processing failed before sending',
        this.safeErrorCode(error),
      );
    } finally {
      this.processing = false;
    }
  }

  private async claimNextEmail(
    now: Date,
  ): Promise<NotificationOutboxDocument | null> {
    return this.outboxModel
      .findOneAndUpdate(
        {
          attempts: { $lt: MAX_ATTEMPTS },
          $and: [
            {
              $or: [
                { expiresAt: { $gt: now } },
                { expiresAt: { $exists: false } },
              ],
            },
            {
              $or: [
                {
                  status: NotificationOutboxStatus.QUEUED,
                  nextAttemptAt: { $lte: now },
                },
                {
                  status: NotificationOutboxStatus.PROCESSING,
                  lockUntil: { $lte: now },
                },
              ],
            },
          ],
        },
        {
          $set: {
            status: NotificationOutboxStatus.PROCESSING,
            lockUntil: new Date(now.getTime() + CLAIM_LEASE_MS),
          },
          $inc: { attempts: 1 },
        },
        {
          returnDocument: 'after',
          sort: { nextAttemptAt: 1, createdAt: 1 },
        },
      )
      .exec();
  }

  private async ensureOutboxIndexes(): Promise<void> {
    try {
      await this.outboxModel.collection.createIndex(
        { status: 1, nextAttemptAt: 1, createdAt: 1 },
        { name: 'notification_outbox_due_items' },
      );
      await this.outboxModel.collection.createIndex(
        { expiresAt: 1 },
        { expireAfterSeconds: 0, name: 'notification_outbox_expiry' },
      );
    } catch (error) {
      this.logger.error(
        'Could not create the notification outbox polling index; email delivery may be slower',
        this.safeErrorCode(error),
      );
    }
  }

  private async expireOutboxItems(now: Date): Promise<void> {
    await this.outboxModel
      .updateMany(
        {
          expiresAt: { $lte: now },
          status: {
            $in: [
              NotificationOutboxStatus.QUEUED,
              NotificationOutboxStatus.PROCESSING,
            ],
          },
        },
        {
          $set: {
            status: NotificationOutboxStatus.FAILED,
            lastErrorCode: 'EMAIL_EXPIRED',
          },
          $unset: { lockUntil: 1, text: 1, html: 1 },
        },
      )
      .exec();
  }

  private async failExpiredFinalAttempts(now: Date): Promise<void> {
    await this.outboxModel
      .updateMany(
        {
          status: NotificationOutboxStatus.PROCESSING,
          attempts: { $gte: MAX_ATTEMPTS },
          lockUntil: { $lte: now },
        },
        {
          $set: {
            status: NotificationOutboxStatus.FAILED,
            lastErrorCode: 'RETRY_LIMIT_EXCEEDED',
          },
          $unset: { lockUntil: 1 },
        },
      )
      .exec();
  }

  private async recordFailure(
    email: NotificationOutboxDocument,
    error: unknown,
  ): Promise<void> {
    const errorCode = this.safeErrorCode(error);
    const isFinalAttempt = email.attempts >= MAX_ATTEMPTS;
    const retryDelay = Math.min(
      INITIAL_RETRY_DELAY_MS * 2 ** Math.max(0, email.attempts - 1),
      MAX_RETRY_DELAY_MS,
    );
    const update = isFinalAttempt
      ? {
          $set: {
            status: NotificationOutboxStatus.FAILED,
            lastErrorCode: errorCode,
          },
          $unset: { lockUntil: 1 },
        }
      : {
          $set: {
            status: NotificationOutboxStatus.QUEUED,
            nextAttemptAt: new Date(Date.now() + retryDelay),
            lastErrorCode: errorCode,
          },
          $unset: { lockUntil: 1 },
        };

    const updateResult = await this.outboxModel
      .updateOne(
        { _id: email._id, status: NotificationOutboxStatus.PROCESSING },
        update,
      )
      .exec();
    if (updateResult.matchedCount !== 1) {
      this.logger.error(
        `Could not persist delivery failure for outbox item ${String(email._id)}; the claim will expire and be retried`,
      );
      return;
    }
    this.logger.warn(
      `Email delivery failed for outbox item ${String(email._id)}; ${
        isFinalAttempt ? 'retry limit reached' : 'retry scheduled'
      } (${errorCode})`,
    );
  }

  private safeErrorCode(error: unknown): string {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      typeof error.code === 'string' &&
      /^[A-Z0-9_]{1,100}$/i.test(error.code)
    ) {
      return error.code;
    }
    return 'SMTP_SEND_FAILED';
  }
}
