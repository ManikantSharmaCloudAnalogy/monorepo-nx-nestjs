import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isEmail } from 'class-validator';
import { Model, Types } from 'mongoose';
import { AppConfigService } from '@poster-parlor-api/config';
import { EmailOutboxService } from '@poster-parlor-api/notifications';
import {
  Cart,
  CartDocument,
  Order,
  OrderDocument,
  OrderStatus,
  Poster,
  PosterDocument,
  User,
  UserDocument,
} from '@poster-parlor-api/models';

const ABANDONMENT_AGE_MS = 60 * 60 * 1000;
const POLL_INTERVAL_MS = 5 * 1000;
const BATCH_SIZE = 100;
const OUTBOX_EXPIRY_MS = 24 * 60 * 60 * 1000;

interface AbandonedCartCandidate {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  items: { posterId: Types.ObjectId; quantity: number }[];
  lastActivityAt: Date;
  activityVersion?: number;
}

interface ReminderUser {
  _id: Types.ObjectId;
  email: string;
  name: string;
}

interface CandidateOrder {
  customer?: { userId?: Types.ObjectId | string };
  createdAt?: Date;
}

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });

@Injectable()
export class CartAbandonedReminderWorker
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(CartAbandonedReminderWorker.name);
  private readonly reminderEnabled: boolean;
  private timer?: ReturnType<typeof setInterval>;
  private processing = false;

  constructor(
    @InjectModel(Cart.name)
    private readonly cartModel: Model<CartDocument>,
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
    @InjectModel(Poster.name)
    private readonly posterModel: Model<PosterDocument>,
    @InjectModel(Order.name)
    private readonly orderModel: Model<OrderDocument>,
    private readonly emailOutbox: EmailOutboxService,
    config: AppConfigService,
  ) {
    this.reminderEnabled = config.smtpConfig.enabled;
    if (!this.reminderEnabled) {
      this.logger.warn(
        'Abandoned-cart reminders are disabled because SMTP is not enabled',
      );
      return;
    }
  }

  onModuleInit(): void {
    if (!this.reminderEnabled) return;

    if (process.env['VERCEL']) {
      this.logger.log('Abandoned-cart scans are scheduled through Vercel Cron');
      return;
    }

    this.logger.log(
      `Abandoned-cart reminder worker enabled; checking every ${POLL_INTERVAL_MS} ms`,
    );
    this.timer = setInterval(() => {
      void this.scanAbandonedCarts().catch((error: unknown) => {
        this.logger.error(
          'Abandoned-cart reminder scan failed',
          error instanceof Error ? error.stack : String(error),
        );
      });
    }, POLL_INTERVAL_MS);
    this.timer.unref?.();
    void this.scanAbandonedCarts().catch((error: unknown) => {
      this.logger.error(
        'Abandoned-cart reminder scan failed',
        error instanceof Error ? error.stack : String(error),
      );
    });
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async scanAbandonedCarts(now = new Date()): Promise<void> {
    if (!this.reminderEnabled || this.processing) return;
    this.processing = true;

    try {
      await this.processEligibleCarts(now);
    } finally {
      this.processing = false;
    }
  }

  private async processEligibleCarts(now: Date): Promise<void> {
    const abandonedBefore = new Date(now.getTime() - ABANDONMENT_AGE_MS);
    const candidates = await this.cartModel
      .aggregate<AbandonedCartCandidate>([
        {
          $match: {
            lastActivityAt: { $lte: abandonedBefore },
            'items.0': { $exists: true },
            $expr: {
              $ne: [
                { $ifNull: ['$reminderProcessedForVersion', -1] },
                { $ifNull: ['$activityVersion', 0] },
              ],
            },
          },
        },
        {
          $lookup: {
            from: this.userModel.collection.name,
            localField: 'userId',
            foreignField: '_id',
            as: 'reminderUser',
          },
        },
        { $unwind: '$reminderUser' },
        {
          $match: {
            'reminderUser.isActive': true,
            'reminderUser.cartReminderEmailsEnabled': true,
          },
        },
        { $sort: { lastActivityAt: 1, _id: 1 } },
        { $limit: BATCH_SIZE },
        {
          $project: {
            _id: 1,
            userId: 1,
            items: 1,
            lastActivityAt: 1,
            activityVersion: 1,
          },
        },
      ])
      .exec();
    if (candidates.length === 0) return;

    const userIds = candidates.map((cart) => cart.userId);
    const earliestActivity = candidates.reduce(
      (earliest, cart) =>
        cart.lastActivityAt < earliest ? cart.lastActivityAt : earliest,
      candidates[0].lastActivityAt,
    );
    const posterIds = [
      ...new Map(
        candidates
          .flatMap((cart) => cart.items)
          .map((item) => [String(item.posterId), item.posterId]),
      ).values(),
    ];

    const [users, posters, orders] = await Promise.all([
      this.userModel
        .find({
          _id: { $in: userIds },
          isActive: true,
          cartReminderEmailsEnabled: true,
        })
        .select('_id email name')
        .lean()
        .exec(),
      this.posterModel
        .find({
          _id: { $in: posterIds },
          isAvailable: { $ne: false },
          isPublished: { $ne: false },
          stock: { $gt: 0 },
        })
        .select('_id stock')
        .lean()
        .exec(),
      this.orderModel
        .find({
          'customer.userId': { $in: userIds },
          createdAt: { $gte: earliestActivity },
          status: {
            $nin: [OrderStatus.CANCELLED, OrderStatus.CANCELLED_REFUNDED],
          },
        })
        .select('customer.userId createdAt')
        .lean()
        .exec(),
    ]);

    const usersById = new Map(users.map((user) => [String(user._id), user]));
    const stockByPosterId = new Map(
      posters.map((poster) => [String(poster._id), poster.stock]),
    );
    const ordersByUserId = new Map<string, Date[]>();
    for (const order of orders as CandidateOrder[]) {
      const orderUserId = order.customer?.userId;
      if (!orderUserId || !order.createdAt) continue;
      const userKey = String(orderUserId);
      const orderDates = ordersByUserId.get(userKey) ?? [];
      orderDates.push(order.createdAt);
      ordersByUserId.set(userKey, orderDates);
    }

    for (const cart of candidates) {
      try {
        await this.processCandidate(
          cart,
          usersById.get(String(cart.userId)),
          stockByPosterId,
          ordersByUserId.get(String(cart.userId)) ?? [],
          now,
        );
      } catch (error) {
        this.logger.error(
          `Could not process abandoned cart ${String(cart._id)}`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
  }

  private async processCandidate(
    cart: AbandonedCartCandidate,
    user: ReminderUser | undefined,
    stockByPosterId: Map<string, number>,
    orderDates: Date[],
    now: Date,
  ): Promise<void> {
    const version =
      typeof cart.activityVersion === 'number' &&
      Number.isSafeInteger(cart.activityVersion)
        ? cart.activityVersion
        : 0;
    const hasOrderAfterCartActivity = orderDates.some(
      (createdAt) => createdAt >= cart.lastActivityAt,
    );
    const hasPurchasableItems = cart.items.some((item) => {
      const stock = stockByPosterId.get(String(item.posterId));
      return typeof stock === 'number' && stock >= item.quantity;
    });

    if (!user || !isEmail(user.email)) {
      if (user) {
        this.logger.warn(
          `Skipping abandoned-cart reminder for user ${String(user._id)} because their email is invalid`,
        );
        await this.markProcessed(cart, version);
      }
      return;
    }
    if (hasOrderAfterCartActivity || !hasPurchasableItems) {
      await this.markProcessed(cart, version);
      return;
    }

    const unchangedCart = await this.cartModel
      .findOne(this.currentCartFilter(cart))
      .select('_id')
      .lean()
      .exec();
    if (!unchangedCart) return;

    const name = user.name.trim() || 'there';
    const escapedName = escapeHtml(name);
    const eventKey = `cart-reminder:${String(cart._id)}:${version}`;
    await this.emailOutbox.enqueue({
      eventKey,
      to: user.email,
      subject: 'Your Poster Parlor cart is waiting',
      text: [
        `Hi ${name},`,
        '',
        'You left posters in your Poster Parlor cart.',
        'Your cart is not reserved, and prices or availability may change.',
        '',
        'Visit Poster Parlor and open your cart to continue shopping.',
        '',
        'To stop cart reminders, open My Account and turn off cart reminder emails.',
      ].join('\n'),
      html: [
        `<p>Hi ${escapedName},</p>`,
        '<p>You left posters in your Poster Parlor cart.</p>',
        '<p>Your cart is not reserved, and prices or availability may change.</p>',
        '<p>Visit Poster Parlor and open your cart to continue shopping.</p>',
        '<p>To stop cart reminders, open My Account and turn off cart reminder emails.</p>',
      ].join('\n'),
      expiresAt: new Date(now.getTime() + OUTBOX_EXPIRY_MS),
      redactContentAfterSend: true,
    });
    const stillCurrent = await this.cartModel
      .findOne(this.currentCartFilter(cart))
      .select('_id')
      .lean()
      .exec();
    if (!stillCurrent) {
      await this.emailOutbox.cancelQueuedCartReminder(eventKey);
      return;
    }

    const stillConsented = await this.userModel
      .findOne({
        _id: user._id,
        isActive: true,
        cartReminderEmailsEnabled: true,
      })
      .select('_id')
      .lean()
      .exec();
    if (!stillConsented) {
      await this.emailOutbox.cancelQueuedCartReminders(String(user._id));
      return;
    }
    await this.markProcessed(cart, version);
  }

  private currentCartFilter(cart: AbandonedCartCandidate) {
    return {
      _id: cart._id,
      lastActivityAt: cart.lastActivityAt,
      'items.0': { $exists: true },
      ...(cart.activityVersion === undefined
        ? { activityVersion: { $exists: false } }
        : { activityVersion: cart.activityVersion }),
    };
  }

  private async markProcessed(
    cart: AbandonedCartCandidate,
    version: number,
  ): Promise<void> {
    await this.cartModel
      .updateOne(this.currentCartFilter(cart), {
        $set: { reminderProcessedForVersion: version },
      })
      .exec();
  }
}
