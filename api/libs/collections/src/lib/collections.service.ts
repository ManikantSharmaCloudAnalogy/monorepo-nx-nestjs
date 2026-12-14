import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import {
  Poster,
  PosterCollection,
  PosterCollectionDocument,
  PosterDocument,
  User,
  UserDocument,
} from '@poster-parlor-api/models';
import { randomBytes } from 'node:crypto';
import { Model, Types } from 'mongoose';

const MAX_POSTERS_PER_COLLECTION = 50;
const posterFields =
  '_id title imageUrl images description category material dimensions tags isAvailable isPublished stock price createdAt updatedAt';

type CollectionPosterStatus =
  | 'AVAILABLE'
  | 'OUT_OF_STOCK'
  | 'UNAVAILABLE'
  | 'DELETED';

@Injectable()
export class CollectionsService {
  constructor(
    @InjectModel(PosterCollection.name)
    private readonly collectionModel: Model<PosterCollectionDocument>,
    @InjectModel(Poster.name)
    private readonly posterModel: Model<PosterDocument>,
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
  ) {}

  async getCollections(ownerId: string) {
    this.validateObjectId(ownerId, 'user');
    const collections = await this.collectionModel
      .find({ ownerId })
      .select('+shareToken')
      .sort({ createdAt: -1, _id: -1 })
      .lean()
      .exec();

    return {
      items: collections.map((collection) => ({
        id: String(collection._id),
        name: collection.name,
        itemCount: collection.posterIds.length,
        sharingEnabled: Boolean(collection.shareToken),
        createdAt: collection.createdAt,
        updatedAt: collection.updatedAt,
      })),
    };
  }

  async getCollection(ownerId: string, collectionId: string) {
    this.validateObjectId(ownerId, 'user');
    this.validateObjectId(collectionId, 'collection');
    const collection = await this.findOwnedCollection(ownerId, collectionId);

    return {
      id: String(collection._id),
      name: collection.name,
      sharingEnabled: Boolean(collection.shareToken),
      createdAt: collection.createdAt,
      updatedAt: collection.updatedAt,
      items: await this.getPosterEntries(collection.posterIds, false),
    };
  }

  async createCollection(ownerId: string, name: string) {
    this.validateObjectId(ownerId, 'user');
    const normalizedName = this.normalizeName(name);
    const collection = await this.collectionModel.create({
      ownerId,
      name: normalizedName,
      posterIds: [],
    });

    return {
      id: String(collection._id),
      name: collection.name,
      itemCount: 0,
      sharingEnabled: false,
      createdAt: collection.createdAt,
      updatedAt: collection.updatedAt,
    };
  }

  async renameCollection(
    ownerId: string,
    collectionId: string,
    name: string,
  ) {
    this.validateObjectId(ownerId, 'user');
    this.validateObjectId(collectionId, 'collection');
    const collection = await this.collectionModel
      .findOneAndUpdate(
        { _id: collectionId, ownerId },
        { $set: { name: this.normalizeName(name) } },
        { returnDocument: 'after', runValidators: true },
      )
      .select('+shareToken')
      .exec();

    if (!collection) {
      throw new NotFoundException('Collection not found');
    }

    return {
      id: String(collection._id),
      name: collection.name,
      itemCount: collection.posterIds.length,
      sharingEnabled: Boolean(collection.shareToken),
      createdAt: collection.createdAt,
      updatedAt: collection.updatedAt,
    };
  }

  async deleteCollection(ownerId: string, collectionId: string) {
    this.validateObjectId(ownerId, 'user');
    this.validateObjectId(collectionId, 'collection');
    const deleted = await this.collectionModel
      .findOneAndDelete({ _id: collectionId, ownerId })
      .exec();

    if (!deleted) {
      throw new NotFoundException('Collection not found');
    }

    return { id: collectionId, deleted: true };
  }

  async addPoster(
    ownerId: string,
    collectionId: string,
    posterId: string,
  ) {
    this.validateObjectId(ownerId, 'user');
    this.validateObjectId(collectionId, 'collection');
    this.validateObjectId(posterId, 'poster');

    const poster = await this.posterModel
      .findById(posterId)
      .select('_id isPublished')
      .lean()
      .exec();
    if (!poster || poster.isPublished === false) {
      throw new NotFoundException('Poster not found');
    }

    const collection = await this.collectionModel
      .findOne({ _id: collectionId, ownerId })
      .select('posterIds')
      .lean()
      .exec();
    if (!collection) {
      throw new NotFoundException('Collection not found');
    }

    if (collection.posterIds.some((id) => String(id) === posterId)) {
      return { posterId, added: false };
    }

    const updated = await this.collectionModel
      .updateOne(
        {
          _id: collectionId,
          ownerId,
          $expr: {
            $lt: [
              { $size: { $ifNull: ['$posterIds', []] } },
              MAX_POSTERS_PER_COLLECTION,
            ],
          },
        },
        { $addToSet: { posterIds: new Types.ObjectId(posterId) } },
      )
      .exec();

    if (updated.modifiedCount === 1) {
      return { posterId, added: true };
    }

    const latest = await this.collectionModel
      .findOne({ _id: collectionId, ownerId })
      .select('posterIds')
      .lean()
      .exec();
    if (!latest) {
      throw new NotFoundException('Collection not found');
    }
    if (latest.posterIds.some((id) => String(id) === posterId)) {
      return { posterId, added: false };
    }

    throw new ConflictException(
      `A collection can contain up to ${MAX_POSTERS_PER_COLLECTION} posters`,
    );
  }

  async removePoster(
    ownerId: string,
    collectionId: string,
    posterId: string,
  ) {
    this.validateObjectId(ownerId, 'user');
    this.validateObjectId(collectionId, 'collection');
    this.validateObjectId(posterId, 'poster');

    const result = await this.collectionModel
      .updateOne(
        { _id: collectionId, ownerId, posterIds: new Types.ObjectId(posterId) },
        { $pull: { posterIds: new Types.ObjectId(posterId) } },
      )
      .exec();

    if (result.matchedCount > 0) {
      return { posterId, removed: true };
    }

    const collectionExists = await this.collectionModel.exists({
      _id: collectionId,
      ownerId,
    });
    if (!collectionExists) {
      throw new NotFoundException('Collection not found');
    }

    return { posterId, removed: false };
  }

  async enableSharing(ownerId: string, collectionId: string) {
    this.validateObjectId(ownerId, 'user');
    this.validateObjectId(collectionId, 'collection');
    const existing = await this.collectionModel
      .findOne({ _id: collectionId, ownerId })
      .select('+shareToken +shareCode')
      .exec();

    if (!existing) {
      throw new NotFoundException('Collection not found');
    }
    if (existing.shareToken && existing.shareCode) {
      return {
        shareToken: existing.shareToken,
        shareCode: existing.shareCode,
      };
    }

    const shareToken = existing.shareToken ?? randomBytes(32).toString('hex');
    const shareCode =
      existing.shareCode ?? randomBytes(16).toString('base64url');
    const filter = {
      _id: collectionId,
      ownerId,
      shareCode: { $exists: false },
      ...(existing.shareToken
        ? { shareToken: existing.shareToken }
        : { shareToken: { $exists: false } }),
    };
    const updated = await this.collectionModel
      .findOneAndUpdate(
        filter,
        { $set: { shareToken, shareCode } },
        { returnDocument: 'after' },
      )
      .select('+shareToken +shareCode')
      .exec();
    if (updated?.shareToken && updated.shareCode) {
      return {
        shareToken: updated.shareToken,
        shareCode: updated.shareCode,
      };
    }

    const latest = await this.collectionModel
      .findOne({ _id: collectionId, ownerId })
      .select('+shareToken +shareCode')
      .exec();
    if (!latest) {
      throw new NotFoundException('Collection not found');
    }
    if (latest.shareToken && latest.shareCode) {
      return {
        shareToken: latest.shareToken,
        shareCode: latest.shareCode,
      };
    }

    throw new ConflictException('Could not enable sharing. Please try again.');
  }

  async disableSharing(ownerId: string, collectionId: string) {
    this.validateObjectId(ownerId, 'user');
    this.validateObjectId(collectionId, 'collection');
    const collection = await this.collectionModel
      .findOneAndUpdate(
        { _id: collectionId, ownerId },
        { $unset: { shareToken: 1, shareCode: 1 } },
        { returnDocument: 'after' },
      )
      .exec();

    if (!collection) {
      throw new NotFoundException('Collection not found');
    }

    return { sharingEnabled: false };
  }

  async getSharedCollection(shareToken: string) {
    const isLegacyToken = /^[\da-f]{64}$/i.test(shareToken);
    const isShareCode = /^[A-Za-z0-9_-]{22}$/.test(shareToken);
    if (!isLegacyToken && !isShareCode) {
      throw new NotFoundException('Collection not found');
    }

    const collection = await this.collectionModel
      .findOne(isLegacyToken ? { shareToken } : { shareCode: shareToken })
      .select('+shareToken')
      .lean()
      .exec();
    if (!collection) {
      throw new NotFoundException('Collection not found');
    }

    const owner = await this.userModel
      .findOne({ _id: collection.ownerId, isActive: { $ne: false } })
      .select('_id')
      .lean()
      .exec();
    if (!owner) {
      throw new NotFoundException('Collection not found');
    }

    return {
      name: collection.name,
      items: await this.getPosterEntries(collection.posterIds, true),
    };
  }

  async removeCollectionsForOwner(ownerId: string): Promise<void> {
    this.validateObjectId(ownerId, 'user');
    await this.collectionModel.deleteMany({ ownerId }).exec();
  }

  private async findOwnedCollection(ownerId: string, collectionId: string) {
    const collection = await this.collectionModel
      .findOne({ _id: collectionId, ownerId })
      .select('+shareToken')
      .lean()
      .exec();
    if (!collection) {
      throw new NotFoundException('Collection not found');
    }
    return collection;
  }

  private async getPosterEntries(posterIds: Types.ObjectId[], publicView: boolean) {
    const posters = posterIds.length
      ? await this.posterModel
          .find({ _id: { $in: posterIds } })
          .select(posterFields)
          .lean()
          .exec()
      : [];
    const postersById = new Map(
      posters.map((poster) => [String(poster._id), poster]),
    );

    return posterIds.map((id) => {
      const posterId = String(id);
      const foundPoster = postersById.get(posterId) ?? null;
      const hiddenPoster =
        publicView && foundPoster?.isPublished === false;
      const poster = hiddenPoster ? null : foundPoster;

      return {
        posterId,
        poster,
        status: this.getPosterStatus(poster, hiddenPoster),
      };
    });
  }

  private getPosterStatus(
    poster: Poster | null,
    hiddenPoster = false,
  ): CollectionPosterStatus {
    if (hiddenPoster) {
      return 'UNAVAILABLE';
    }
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

  private normalizeName(name: string): string {
    if (typeof name !== 'string') {
      throw new BadRequestException('Collection name is required');
    }

    const normalizedName = name.trim();
    if (!normalizedName || normalizedName.length > 60) {
      throw new BadRequestException(
        'Collection name must be between 1 and 60 characters',
      );
    }
    return normalizedName;
  }

  private validateObjectId(id: string, label: string): void {
    if (!/^[\da-f]{24}$/i.test(id)) {
      throw new BadRequestException(`Invalid ${label} id`);
    }
  }
}
