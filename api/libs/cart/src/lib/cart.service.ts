import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  Cart,
  CartDocument,
  User,
  UserDocument,
} from '@poster-parlor-api/models';
import { Model, Types } from 'mongoose';
import { EmailOutboxService } from '@poster-parlor-api/notifications';
import { MAX_CART_ITEMS } from './cart.constants';
import { CartItemDto } from './cart.dto';

@Injectable()
export class CartService {
  constructor(
    @InjectModel(Cart.name)
    private readonly cartModel: Model<CartDocument>,
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
    private readonly emailOutbox: EmailOutboxService,
  ) {}

  async getCart(userId: string) {
    this.validateUserId(userId);
    const cart = await this.cartModel
      .findOne({ userId: new Types.ObjectId(userId) })
      .lean()
      .exec();

    return {
      items: (cart?.items ?? []).map((item) => ({
        posterId: String(item.posterId),
        quantity: item.quantity,
      })),
      lastActivityAt: cart?.lastActivityAt ?? null,
    };
  }

  async saveCart(userId: string, items: CartItemDto[]) {
    this.validateUserId(userId);
    const ownerId = new Types.ObjectId(userId);
    const normalizedItems = this.validateAndNormalizeItems(items);
    const lastActivityAt = new Date();
    const update = {
      $set: { items: normalizedItems, lastActivityAt },
      $inc: { activityVersion: 1 },
    };

    try {
      const cart = await this.cartModel
        .findOneAndUpdate({ userId: ownerId }, update, {
          upsert: true,
          returnDocument: 'after',
          setDefaultsOnInsert: true,
        })
        .lean()
        .exec();
      if (!cart) {
        throw new Error('Cart upsert returned no document');
      }

      return this.toCartResponse(cart);
    } catch (error) {
      if (!this.isDuplicateKeyError(error)) {
        throw error;
      }

      const cart = await this.cartModel
        .findOneAndUpdate(
          { userId: ownerId },
          update,
          { returnDocument: 'after' },
        )
        .lean()
        .exec();
      if (!cart) {
        throw error;
      }

      return this.toCartResponse(cart);
    }
  }

  async clearCart(userId: string) {
    this.validateUserId(userId);
    const result = await this.cartModel
      .deleteOne({ userId: new Types.ObjectId(userId) })
      .exec();
    return { removed: result.deletedCount > 0 };
  }

  async getReminderPreference(userId: string) {
    this.validateUserId(userId);
    const user = await this.userModel
      .findById(userId)
      .select('cartReminderEmailsEnabled')
      .lean()
      .exec();
    if (!user) throw new NotFoundException('User not found');

    return { enabled: user.cartReminderEmailsEnabled === true };
  }

  async setReminderPreference(userId: string, enabled: boolean) {
    this.validateUserId(userId);
    const update = enabled
      ? {
          $set: {
            cartReminderEmailsEnabled: true,
            cartReminderConsentAt: new Date(),
          },
        }
      : {
          $set: { cartReminderEmailsEnabled: false },
          $unset: { cartReminderConsentAt: 1 },
        };
    const user = await this.userModel
      .findByIdAndUpdate(userId, update, {
        returnDocument: 'after',
        runValidators: true,
      })
      .select('cartReminderEmailsEnabled')
      .lean()
      .exec();
    if (!user) throw new NotFoundException('User not found');

    if (!enabled) {
      await this.emailOutbox.cancelQueuedCartReminders(userId);
    }

    return { enabled: user.cartReminderEmailsEnabled === true };
  }

  private validateAndNormalizeItems(items: CartItemDto[]) {
    if (!Array.isArray(items) || items.length > MAX_CART_ITEMS) {
      throw new BadRequestException(
        `A cart can contain at most ${MAX_CART_ITEMS} different posters`,
      );
    }

    const seenPosterIds = new Set<string>();
    return items.map((item) => {
      if (!item || typeof item !== 'object') {
        throw new BadRequestException('Cart contains an invalid item');
      }

      const { posterId, quantity } = item;
      if (
        typeof posterId !== 'string' ||
        !/^[\da-f]{24}$/i.test(posterId)
      ) {
        throw new BadRequestException('Cart contains an invalid poster id');
      }
      if (
        !Number.isSafeInteger(quantity) ||
        quantity < 1 ||
        quantity > Number.MAX_SAFE_INTEGER
      ) {
        throw new BadRequestException(
          'Cart quantities must be positive safe integers',
        );
      }

      const normalizedPosterId = posterId.toLowerCase();
      if (seenPosterIds.has(normalizedPosterId)) {
        throw new BadRequestException(
          'A poster can only appear once in the cart',
        );
      }
      seenPosterIds.add(normalizedPosterId);

      return {
        posterId: new Types.ObjectId(normalizedPosterId),
        quantity,
      };
    });
  }

  private toCartResponse(cart: {
    items: { posterId: Types.ObjectId | string; quantity: number }[];
    lastActivityAt: Date;
  }) {
    return {
      items: cart.items.map((item) => ({
        posterId: String(item.posterId),
        quantity: item.quantity,
      })),
      lastActivityAt: cart.lastActivityAt,
    };
  }

  private validateUserId(userId: string): void {
    if (typeof userId !== 'string' || !/^[\da-f]{24}$/i.test(userId)) {
      throw new BadRequestException('Invalid user id');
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
