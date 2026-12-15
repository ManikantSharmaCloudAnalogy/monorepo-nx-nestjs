import { ConflictException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';

jest.mock('@nestjs/mongoose', () => ({
  InjectModel: () => () => undefined,
}));
jest.mock('@poster-parlor-api/models', () => ({
  Poster: { name: 'Poster' },
  PosterCollection: { name: 'PosterCollection' },
  User: { name: 'User' },
}));

import { CollectionsService } from './collections.service';

const userId = '507f1f77bcf86cd799439012';
const collectionId = '507f1f77bcf86cd799439013';
const posterId = '507f1f77bcf86cd799439011';

const queryReturning = <T>(value: T) => ({
  select: jest.fn().mockReturnThis(),
  sort: jest.fn().mockReturnThis(),
  lean: jest.fn().mockReturnThis(),
  exec: jest.fn().mockResolvedValue(value),
});

const createService = () => {
  const collectionModel = {
    find: jest.fn(),
    findOne: jest.fn(),
    findOneAndUpdate: jest.fn(),
    findOneAndDelete: jest.fn(),
    create: jest.fn(),
    updateOne: jest.fn(),
    exists: jest.fn(),
    deleteMany: jest.fn(),
  };
  const posterModel = {
    find: jest.fn(),
    findById: jest.fn(),
  };
  const userModel = {
    findOne: jest.fn(),
  };

  return {
    service: new CollectionsService(
      collectionModel as never,
      posterModel as never,
      userModel as never,
    ),
    collectionModel,
    posterModel,
    userModel,
  };
};

describe('CollectionsService', () => {
  it('creates a trimmed collection name and never returns its share token', async () => {
    const { service, collectionModel } = createService();
    const createdAt = new Date(0);
    collectionModel.create.mockResolvedValue({
      _id: collectionId,
      name: 'Living room',
      posterIds: [],
      shareToken: 'secret-token',
      createdAt,
      updatedAt: createdAt,
    });

    await expect(
      service.createCollection(userId, '  Living room  '),
    ).resolves.toEqual({
      id: collectionId,
      name: 'Living room',
      itemCount: 0,
      sharingEnabled: false,
      createdAt,
      updatedAt: createdAt,
    });
    expect(collectionModel.create).toHaveBeenCalledWith({
      ownerId: userId,
      name: 'Living room',
      posterIds: [],
    });
  });

  it('scopes collection access to its owner', async () => {
    const { service, collectionModel } = createService();
    collectionModel.findOne.mockReturnValue(queryReturning(null));

    await expect(
      service.getCollection(userId, collectionId),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(collectionModel.findOne).toHaveBeenCalledWith({
      _id: collectionId,
      ownerId: userId,
    });
  });

  it('does not add unpublished posters and treats duplicate adds as idempotent', async () => {
    const { service, collectionModel, posterModel } = createService();
    posterModel.findById
      .mockReturnValueOnce(queryReturning({ isPublished: false }))
      .mockReturnValueOnce(queryReturning({ isPublished: true }));
    collectionModel.findOne.mockReturnValue(
      queryReturning({ posterIds: [new Types.ObjectId(posterId)] }),
    );

    await expect(
      service.addPoster(userId, collectionId, posterId),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.addPoster(userId, collectionId, posterId),
    ).resolves.toEqual({ posterId, added: false });
    expect(collectionModel.updateOne).not.toHaveBeenCalled();
  });

  it('enforces the collection item limit atomically', async () => {
    const { service, collectionModel, posterModel } = createService();
    const posterIds = Array.from({ length: 50 }, (_, index) =>
      new Types.ObjectId(
        (index + 1).toString(16).padStart(24, '0'),
      ),
    );
    posterModel.findById.mockReturnValue(
      queryReturning({ isPublished: true }),
    );
    collectionModel.findOne
      .mockReturnValueOnce(queryReturning({ posterIds }))
      .mockReturnValueOnce(queryReturning({ posterIds }));
    collectionModel.updateOne.mockReturnValue(
      queryReturning({ matchedCount: 0, modifiedCount: 0 }),
    );

    await expect(
      service.addPoster(userId, collectionId, posterId),
    ).rejects.toBeInstanceOf(ConflictException);
    const [filter] = collectionModel.updateOne.mock.calls[0];
    expect(filter.$expr).toEqual({
      $lt: [{ $size: { $ifNull: ['$posterIds', []] } }, 50],
    });
  });

  it('creates a compact share code alongside a new full-strength share token', async () => {
    const { service, collectionModel } = createService();
    collectionModel.findOne.mockReturnValue(queryReturning({}));
    collectionModel.findOneAndUpdate.mockImplementation((_filter, update) =>
      queryReturning({
        shareToken: update.$set.shareToken,
        shareCode: update.$set.shareCode,
      }),
    );

    const result = await service.enableSharing(userId, collectionId);

    expect(result.shareToken).toMatch(/^[\da-f]{64}$/);
    expect(result.shareCode).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(collectionModel.findOneAndUpdate).toHaveBeenCalledWith(
      {
        _id: collectionId,
        ownerId: userId,
        shareCode: { $exists: false },
        shareToken: { $exists: false },
      },
      {
        $set: {
          shareToken: result.shareToken,
          shareCode: result.shareCode,
        },
      },
      { returnDocument: 'after' },
    );
  });

  it('adds a compact share code to an existing legacy share link', async () => {
    const { service, collectionModel } = createService();
    const shareToken = 'a'.repeat(64);
    collectionModel.findOne.mockReturnValue(queryReturning({ shareToken }));
    collectionModel.findOneAndUpdate.mockImplementation((_filter, update) =>
      queryReturning({
        shareToken,
        shareCode: update.$set.shareCode,
      }),
    );

    const result = await service.enableSharing(userId, collectionId);

    expect(result.shareToken).toBe(shareToken);
    expect(result.shareCode).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(collectionModel.findOneAndUpdate).toHaveBeenCalledWith(
      {
        _id: collectionId,
        ownerId: userId,
        shareCode: { $exists: false },
        shareToken,
      },
      { $set: { shareToken, shareCode: result.shareCode } },
      { returnDocument: 'after' },
    );
  });

  it('hides revoked, malformed, or ownerless public links', async () => {
    const { service, collectionModel, userModel } = createService();
    await expect(service.getSharedCollection('not-a-token')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    collectionModel.findOne.mockReturnValue(queryReturning(null));
    await expect(
      service.getSharedCollection('a'.repeat(64)),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(userModel.findOne).not.toHaveBeenCalled();
  });

  it('resolves a compact share code to its public collection', async () => {
    const { service, collectionModel, userModel } = createService();
    const shareCode = 'a'.repeat(22);
    collectionModel.findOne.mockReturnValue(
      queryReturning({
        _id: collectionId,
        name: 'Ideas',
        ownerId: new Types.ObjectId(userId),
        posterIds: [],
      }),
    );
    userModel.findOne.mockReturnValue(queryReturning({ _id: userId }));

    await expect(service.getSharedCollection(shareCode)).resolves.toEqual({
      name: 'Ideas',
      items: [],
    });
    expect(collectionModel.findOne).toHaveBeenCalledWith({ shareCode });
  });

  it('does not expose unpublished posters on public collections', async () => {
    const { service, collectionModel, posterModel, userModel } = createService();
    const hiddenPosterId = new Types.ObjectId(posterId);
    const missingPosterId = new Types.ObjectId('507f1f77bcf86cd799439014');
    collectionModel.findOne.mockReturnValue(
      queryReturning({
        _id: collectionId,
        name: 'Ideas',
        ownerId: new Types.ObjectId(userId),
        posterIds: [hiddenPosterId, missingPosterId],
        shareToken: 'a'.repeat(64),
      }),
    );
    userModel.findOne.mockReturnValue(queryReturning({ _id: userId }));
    posterModel.find.mockReturnValue(
      queryReturning([
        {
          _id: hiddenPosterId,
          title: 'Unpublished poster',
          isPublished: false,
          stock: 5,
        },
      ]),
    );

    await expect(
      service.getSharedCollection('a'.repeat(64)),
    ).resolves.toEqual({
      name: 'Ideas',
      items: [
        {
          posterId,
          poster: null,
          status: 'UNAVAILABLE',
        },
        {
          posterId: String(missingPosterId),
          poster: null,
          status: 'DELETED',
        },
      ],
    });
  });

  it('refuses public access when the collection owner is inactive', async () => {
    const { service, collectionModel, userModel } = createService();
    collectionModel.findOne.mockReturnValue(
      queryReturning({
        _id: collectionId,
        ownerId: new Types.ObjectId(userId),
        posterIds: [],
        shareToken: 'a'.repeat(64),
      }),
    );
    userModel.findOne.mockReturnValue(queryReturning(null));

    await expect(
      service.getSharedCollection('a'.repeat(64)),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('provides owner-scoped collection cleanup for an account deletion flow', async () => {
    const { service, collectionModel } = createService();
    collectionModel.deleteMany.mockReturnValue(
      queryReturning({ deletedCount: 2 }),
    );

    await expect(
      service.removeCollectionsForOwner(userId),
    ).resolves.toBeUndefined();
    expect(collectionModel.deleteMany).toHaveBeenCalledWith({ ownerId: userId });
  });

  it('revokes a share token when the owner disables sharing', async () => {
    const { service, collectionModel } = createService();
    collectionModel.findOneAndUpdate.mockReturnValue(
      queryReturning({ _id: collectionId }),
    );

    await expect(
      service.disableSharing(userId, collectionId),
    ).resolves.toEqual({ sharingEnabled: false });
    expect(collectionModel.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: collectionId, ownerId: userId },
      { $unset: { shareToken: 1, shareCode: 1 } },
      { returnDocument: 'after' },
    );
  });
});
