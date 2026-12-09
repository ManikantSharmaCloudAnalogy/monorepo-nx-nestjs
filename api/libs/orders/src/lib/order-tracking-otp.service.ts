import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';
import {
  Injectable,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isEmail } from 'class-validator';
import { Model, Types } from 'mongoose';
import { AppConfigService } from '@poster-parlor-api/config';
import {
  Order,
  OrderDocument,
  OrderTrackingOtpChallenge,
  OrderTrackingOtpChallengeDocument,
} from '@poster-parlor-api/models';
import { EmailOutboxService } from '@poster-parlor-api/notifications';

const OTP_TTL_MS = 10 * 60_000;
const GRANT_TTL_MS = 15 * 60_000;
const RESEND_COOLDOWN_MS = 60_000;
const SEND_WINDOW_MS = 60 * 60_000;
const MAX_SENDS_PER_WINDOW = 5;
const MAX_VERIFY_ATTEMPTS = 5;
const OTP_DIGITS = 6;

@Injectable()
export class OrderTrackingOtpService implements OnModuleInit {
  private readonly otpHashKey: Buffer;

  constructor(
    @InjectModel(Order.name)
    private readonly orderModel: Model<OrderDocument>,
    @InjectModel(OrderTrackingOtpChallenge.name)
    private readonly challengeModel: Model<OrderTrackingOtpChallengeDocument>,
    private readonly emailOutbox: EmailOutboxService,
    private readonly config: AppConfigService,
  ) {
    this.otpHashKey = createHmac(
      'sha256',
      config.authConfig.jwtRefreshTokenSecret,
    )
      .update('poster-parlor:order-tracking-otp:v1')
      .digest();
  }

  async onModuleInit(): Promise<void> {
    await this.challengeModel.collection.createIndex(
      { orderId: 1, emailFingerprint: 1 },
      { unique: true, name: 'uniq_order_tracking_otp_order_email' },
    );
    await this.challengeModel.collection.createIndex(
      { recordExpiresAt: 1 },
      { expireAfterSeconds: 0, name: 'order_tracking_otp_expiry' },
    );
  }

  async requestOtp(orderId: string, email: string): Promise<void> {
    const normalizedEmail = this.normalizeEmail(email);
    if (
      !Types.ObjectId.isValid(orderId) ||
      !normalizedEmail ||
      !isEmail(normalizedEmail)
    ) {
      return;
    }

    if (!this.isEmailDeliveryEnabled()) {
      throw new ServiceUnavailableException(
        'Email verification is temporarily unavailable',
      );
    }

    const order = await this.orderModel
      .findById(orderId)
      .select('customer.email')
      .lean()
      .exec();
    if (
      !order ||
      this.normalizeEmail(order.customer?.email) !== normalizedEmail
    ) {
      return;
    }

    const objectId = new Types.ObjectId(orderId);
    const emailFingerprint = this.emailFingerprint(normalizedEmail);
    const now = new Date();
    const code = String(randomInt(0, 10 ** OTP_DIGITS)).padStart(
      OTP_DIGITS,
      '0',
    );
    const codeHash = this.hashOtp(
      objectId.toString(),
      emailFingerprint,
      code,
    );
    const challenge = await this.claimChallenge(
      objectId,
      emailFingerprint,
      codeHash,
      now,
    );
    if (!challenge) {
      return;
    }

    try {
      const expiresAt = new Date(now.getTime() + OTP_TTL_MS);
      await this.emailOutbox.enqueue({
        eventKey: `tracking-otp:${String(challenge._id)}:${randomBytes(12).toString('hex')}`,
        to: normalizedEmail,
        subject: 'Your Poster Parlour order tracking code',
        text: [
          'Use this code to view your order tracking:',
          '',
          code,
          '',
          'This code expires in 10 minutes and can only be used once.',
          'If you did not request this code, you can ignore this email.',
        ].join('\n'),
        expiresAt,
        redactContentAfterSend: true,
      });
    } catch (error) {
      await this.challengeModel
        .updateOne(
          { _id: challenge._id, lastSentAt: now },
          { $set: { expiresAt: now } },
        )
        .exec();
      throw error;
    }
  }

  async verifyOtp(
    orderId: string,
    email: string,
    code: string,
  ): Promise<string | null> {
    const normalizedEmail = this.normalizeEmail(email);
    if (
      !Types.ObjectId.isValid(orderId) ||
      !normalizedEmail ||
      !isEmail(normalizedEmail)
    ) {
      return null;
    }

    const objectId = new Types.ObjectId(orderId);
    const emailFingerprint = this.emailFingerprint(normalizedEmail);
    const now = new Date();
    const challenge = await this.challengeModel
      .findOne({
        orderId: objectId,
        emailFingerprint,
        expiresAt: { $gt: now },
        consumedAt: { $exists: false },
        attemptCount: { $lt: MAX_VERIFY_ATTEMPTS },
      })
      .select('+codeHash')
      .exec();
    if (!challenge) {
      return null;
    }

    const expectedHash = Buffer.from(challenge.codeHash, 'hex');
    const candidateHash = Buffer.from(
      this.hashOtp(objectId.toString(), emailFingerprint, code),
      'hex',
    );
    const codeMatches =
      typeof code === 'string' &&
      new RegExp(`^\\d{${OTP_DIGITS}}$`).test(code) &&
      expectedHash.length === candidateHash.length &&
      timingSafeEqual(expectedHash, candidateHash);

    if (!codeMatches) {
      await this.challengeModel
        .updateOne(
          {
            _id: challenge._id,
            expiresAt: { $gt: now },
            consumedAt: { $exists: false },
            attemptCount: { $lt: MAX_VERIFY_ATTEMPTS },
          },
          { $inc: { attemptCount: 1 } },
        )
        .exec();
      return null;
    }

    const grant = randomBytes(32).toString('base64url');
    const grantExpiresAt = new Date(now.getTime() + GRANT_TTL_MS);
    const consumed = await this.challengeModel
      .findOneAndUpdate(
        {
          _id: challenge._id,
          codeHash: challenge.codeHash,
          expiresAt: { $gt: now },
          consumedAt: { $exists: false },
          attemptCount: { $lt: MAX_VERIFY_ATTEMPTS },
        },
        {
          $set: {
            consumedAt: now,
            grantHash: this.hashGrant(grant),
            grantExpiresAt,
            expiresAt: grantExpiresAt,
            recordExpiresAt: grantExpiresAt,
          },
        },
        { returnDocument: 'after' },
      )
      .exec();

    return consumed ? grant : null;
  }

  async validateGrant(orderId: string, grant: string): Promise<boolean> {
    if (
      !Types.ObjectId.isValid(orderId) ||
      typeof grant !== 'string' ||
      !/^[A-Za-z0-9_-]{43}$/.test(grant)
    ) {
      return false;
    }

    const challenge = await this.challengeModel
      .findOne({
        orderId: new Types.ObjectId(orderId),
        grantHash: this.hashGrant(grant),
        grantExpiresAt: { $gt: new Date() },
      })
      .select('_id')
      .lean()
      .exec();
    return Boolean(challenge);
  }

  async getTracking(orderId: string, grant: string) {
    if (!(await this.validateGrant(orderId, grant))) {
      return null;
    }

    const order = await this.orderModel
      .findById(orderId)
      .select('status trackingNumber trackingEvents')
      .lean()
      .exec();
    if (!order) {
      return null;
    }

    return {
      status: order.status,
      ...(order.trackingNumber ? { trackingNumber: order.trackingNumber } : {}),
      trackingEvents: (order.trackingEvents ?? []).map((event) => ({
        ...(event.type ? { type: event.type } : {}),
        status: event.status,
        message: event.message,
        timestamp: event.timestamp,
        ...(event.location ? { location: event.location } : {}),
        ...(event.coordinates
          ? {
              coordinates: {
                latitude: event.coordinates.latitude,
                longitude: event.coordinates.longitude,
              },
            }
          : {}),
      })),
    };
  }

  private async claimChallenge(
    orderId: Types.ObjectId,
    emailFingerprint: string,
    codeHash: string,
    now: Date,
  ): Promise<OrderTrackingOtpChallengeDocument | null> {
    const existing = await this.challengeModel
      .findOne({ orderId, emailFingerprint })
      .exec();

    if (existing) {
      if (
        existing.lastSentAt &&
        now.getTime() - existing.lastSentAt.getTime() < RESEND_COOLDOWN_MS
      ) {
        return null;
      }

      const windowExpired =
        !existing.sendWindowStartedAt ||
        now.getTime() - existing.sendWindowStartedAt.getTime() >=
          SEND_WINDOW_MS;
      if (!windowExpired && existing.sendCount >= MAX_SENDS_PER_WINDOW) {
        return null;
      }

      const filter: Record<string, unknown> = {
        _id: existing._id,
        sendCount: existing.sendCount,
        lastSentAt: existing.lastSentAt
          ? existing.lastSentAt
          : { $exists: false },
      };
      const update = {
        $set: {
          codeHash,
          lastSentAt: now,
          expiresAt: new Date(now.getTime() + OTP_TTL_MS),
          attemptCount: 0,
          ...(windowExpired
            ? {
                sendWindowStartedAt: now,
                sendCount: 1,
                recordExpiresAt: new Date(now.getTime() + SEND_WINDOW_MS),
              }
            : {}),
        },
        $unset: {
          consumedAt: 1,
          grantHash: 1,
          grantExpiresAt: 1,
        },
        ...(!windowExpired ? { $inc: { sendCount: 1 } } : {}),
      };

      return this.challengeModel
        .findOneAndUpdate(filter, update, { returnDocument: 'after' })
        .exec();
    }

    try {
      return await this.challengeModel.create({
        orderId,
        emailFingerprint,
        codeHash,
        expiresAt: new Date(now.getTime() + OTP_TTL_MS),
        recordExpiresAt: new Date(now.getTime() + SEND_WINDOW_MS),
        lastSentAt: now,
        sendWindowStartedAt: now,
        sendCount: 1,
        attemptCount: 0,
      });
    } catch (error) {
      if (this.isDuplicateKeyError(error)) {
        return null;
      }
      throw error;
    }
  }

  private normalizeEmail(email: string): string | null {
    return typeof email === 'string' ? email.trim().toLowerCase() : null;
  }

  private emailFingerprint(email: string): string {
    return createHmac('sha256', this.otpHashKey)
      .update(`email:${email}`)
      .digest('hex');
  }

  private hashOtp(
    orderId: string,
    emailFingerprint: string,
    code: string,
  ): string {
    return createHmac('sha256', this.otpHashKey)
      .update(`otp:${orderId}:${emailFingerprint}:${code}`)
      .digest('hex');
  }

  private hashGrant(grant: string): string {
    return createHash('sha256').update(grant).digest('hex');
  }

  private isEmailDeliveryEnabled(): boolean {
    const smtp = this.config.smtpConfig;
    return Boolean(smtp.enabled && smtp.host && smtp.port && smtp.from);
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
