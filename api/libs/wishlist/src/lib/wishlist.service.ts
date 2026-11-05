import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  Poster,
  PosterDocument,
  Wishlist,
  WishlistDocument,
} from '@poster-parlor-api/models';
import { Model } from 'mongoose';

const posterFields =
  '_id title imageUrl images description category material dimensions tags isAvailable isPublished stock price createdAt updatedAt';

type WishlistStatus =
  | 'AVAILABLE'
  | 'OUT_OF_STOCK'
  | 'UNAVAILABLE'
  | 'DELETED';

@Injectable()
export class WishlistService {
  constructor(
    @InjectModel(Wishlist.name)
    private readonly wishlistModel: Model<WishlistDocument>,
    @InjectModel(Poster.name)
    private readonly posterModel: Model<PosterDocument>,
  ) {}

  async getWishlist(userId: string) {
    this.validateObjectId(userId, 'user');

    const entries = await this.wishlistModel
      .find({ userId })
      .sort({ createdAt: -1, _id: -1 })
      .lean()
      .exec();
    const posters = entries.length
      ? await this.posterModel
          .find({ _id: { $in: entries.map((entry) => entry.posterId) } })
          .select(posterFields)
          .lean()
          .exec()
      : [];
    const postersById = new Map(
      posters.map((poster) => [String(poster._id), poster]),
    );

    return {
      items: entries.map((entry) => {
        const posterId = String(entry.posterId);
        const poster = postersById.get(posterId) ?? null;

        return {
          id: String(entry._id),
          posterId,
          savedAt: entry.createdAt,
          poster,
          status: this.getStatus(poster),
        };
      }),
    };
  }

  async addPoster(userId: string, posterId: string) {
    this.validateObjectId(userId, 'user');
    this.validateObjectId(posterId, 'poster');

    const poster = await this.posterModel
      .findById(posterId)
      .select('_id isPublished')
      .lean()
      .exec();
    if (!poster || poster.isPublished === false) {
      throw new NotFoundException('Poster not found');
    }

    try {
      const entry = await this.wishlistModel
        .findOneAndUpdate(
          { userId, posterId },
          { $setOnInsert: { userId, posterId } },
          {
            upsert: true,
            returnDocument: 'after',
            setDefaultsOnInsert: true,
          },
        )
        .exec();

      return {
        id: String(entry._id),
        posterId: String(entry.posterId),
        savedAt: entry.createdAt,
      };
    } catch (error) {
      if (!this.isDuplicateKeyError(error)) {
        throw error;
      }

      const existing = await this.wishlistModel
        .findOne({ userId, posterId })
        .exec();
      if (!existing) {
        throw error;
      }

      return {
        id: String(existing._id),
        posterId: String(existing.posterId),
        savedAt: existing.createdAt,
      };
    }
  }

  async removePoster(userId: string, posterId: string) {
    this.validateObjectId(userId, 'user');
    this.validateObjectId(posterId, 'poster');

    const removed = await this.wishlistModel
      .findOneAndDelete({ userId, posterId })
      .exec();

    return { posterId, removed: Boolean(removed) };
  }

  private getStatus(poster: Poster | null): WishlistStatus {
    if (!poster) {
      return 'DELETED';
    }
    if (poster.isPublished === false || poster.isAvailable === false) {
      return 'UNAVAILABLE';
    }
    if (typeof poster.stock !== 'number' || poster.stock <= 0) {
      return 'OUT_OF_STOCK';
    }
    return 'AVAILABLE';
  }

  private validateObjectId(id: string, label: string): void {
    if (!/^[\da-f]{24}$/i.test(id)) {
      throw new BadRequestException(`Invalid ${label} id`);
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
