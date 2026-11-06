import { BadRequestException, NotFoundException } from '@nestjs/common';

jest.mock('@nestjs/mongoose', () => ({
  InjectModel: () => () => undefined,
}));
jest.mock('@poster-parlor-api/models', () => ({
  Poster: { name: 'Poster' },
  Wishlist: { name: 'Wishlist' },
}));

import { WishlistService } from './wishlist.service';

const userId = '507f1f77bcf86cd799439012';
const posterId = '507f1f77bcf86cd799439011';

const createService = () => {
  const wishlistModel = {
    find: jest.fn(),
    findOneAndUpdate: jest.fn(),
    findOne: jest.fn(),
    findOneAndDelete: jest.fn(),
  };
  const posterModel = {
    find: jest.fn(),
    findById: jest.fn(),
  };

  return {
    service: new WishlistService(
      wishlistModel as never,
      posterModel as never,
    ),
    wishlistModel,
    posterModel,
  };
};

const queryReturning = <T>(value: T) => ({
  select: jest.fn().mockReturnThis(),
  sort: jest.fn().mockReturnThis(),
  populate: jest.fn().mockReturnThis(),
  lean: jest.fn().mockReturnThis(),
  exec: jest.fn().mockResolvedValue(value),
});

describe('WishlistService', () => {
  it('rejects invalid user or poster ids before querying the database', async () => {
    const { service, posterModel } = createService();

    await expect(service.addPoster('invalid', posterId)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.addPoster(userId, 'invalid')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(posterModel.findById).not.toHaveBeenCalled();
  });

  it('does not save missing or unpublished posters', async () => {
    const { service, posterModel, wishlistModel } = createService();
    posterModel.findById
      .mockReturnValueOnce(queryReturning(null))
      .mockReturnValueOnce(queryReturning({ isPublished: false }));

    await expect(service.addPoster(userId, posterId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.addPoster(userId, posterId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(wishlistModel.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('upserts an item without storing poster details', async () => {
    const { service, posterModel, wishlistModel } = createService();
    posterModel.findById.mockReturnValue(
      queryReturning({ isPublished: true }),
    );
    wishlistModel.findOneAndUpdate.mockReturnValue(
      queryReturning({ _id: 'entry-id', posterId, createdAt: new Date(0) }),
    );

    await expect(service.addPoster(userId, posterId)).resolves.toEqual({
      id: 'entry-id',
      posterId,
      savedAt: new Date(0),
    });
    expect(wishlistModel.findOneAndUpdate).toHaveBeenCalledWith(
      { userId, posterId },
      { $setOnInsert: { userId, posterId } },
      {
        upsert: true,
        returnDocument: 'after',
        setDefaultsOnInsert: true,
      },
    );
  });

  it('returns the current poster data and explicit states for stale entries', async () => {
    const { service, wishlistModel, posterModel } = createService();
    wishlistModel.find.mockReturnValue(
      queryReturning([
        {
          _id: 'entry-available',
          posterId,
          createdAt: new Date(0),
        },
        {
          _id: 'entry-sold-out',
          posterId: '507f1f77bcf86cd799439013',
          createdAt: new Date(0),
        },
        {
          _id: 'entry-unavailable',
          posterId: '507f1f77bcf86cd799439014',
          createdAt: new Date(0),
        },
        {
          _id: 'entry-deleted',
          posterId: '507f1f77bcf86cd799439015',
          createdAt: new Date(0),
        },
      ]),
    );
    posterModel.find.mockReturnValue(
      queryReturning([
        {
          _id: posterId,
          title: 'Updated title',
          stock: 3,
          isAvailable: true,
          isPublished: true,
        },
        { _id: '507f1f77bcf86cd799439013', stock: 0 },
        {
          _id: '507f1f77bcf86cd799439014',
          stock: 4,
          isAvailable: false,
        },
      ]),
    );

    const result = await service.getWishlist(userId);

    expect(result.items.map((item) => item.status)).toEqual([
      'AVAILABLE',
      'OUT_OF_STOCK',
      'UNAVAILABLE',
      'DELETED',
    ]);
    expect(result.items[0].poster?.title).toBe('Updated title');
    expect(result.items[3].posterId).toBe('507f1f77bcf86cd799439015');
  });

  it('scopes removal to the authenticated user and safely handles missing items', async () => {
    const { service, wishlistModel } = createService();
    wishlistModel.findOneAndDelete.mockReturnValue(queryReturning(null));

    await expect(service.removePoster(userId, posterId)).resolves.toEqual({
      posterId,
      removed: false,
    });
    expect(wishlistModel.findOneAndDelete).toHaveBeenCalledWith({
      userId,
      posterId,
    });
  });

  it('uses the owner id when querying a wishlist', async () => {
    const { service, wishlistModel } = createService();
    wishlistModel.find.mockReturnValue(queryReturning([]));

    await expect(service.getWishlist(userId)).resolves.toEqual({ items: [] });
    expect(wishlistModel.find).toHaveBeenCalledWith({ userId });
  });

  it('recovers an idempotent result when concurrent saves hit the unique index', async () => {
    const { service, posterModel, wishlistModel } = createService();
    const savedAt = new Date(0);
    posterModel.findById.mockReturnValue(queryReturning({ isPublished: true }));
    wishlistModel.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockRejectedValue({ code: 11000 }),
    });
    wishlistModel.findOne.mockReturnValue(
      queryReturning({ _id: 'existing-entry', posterId, createdAt: savedAt }),
    );

    await expect(service.addPoster(userId, posterId)).resolves.toEqual({
      id: 'existing-entry',
      posterId,
      savedAt,
    });
    expect(wishlistModel.findOne).toHaveBeenCalledWith({ userId, posterId });
  });

  it('preserves the duplicate-key error when race recovery finds no entry', async () => {
    const { service, posterModel, wishlistModel } = createService();
    const duplicateError = { code: 11000 };
    posterModel.findById.mockReturnValue(queryReturning({ isPublished: true }));
    wishlistModel.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockRejectedValue(duplicateError),
    });
    wishlistModel.findOne.mockReturnValue(queryReturning(null));

    await expect(service.addPoster(userId, posterId)).rejects.toBe(duplicateError);
  });

  it('propagates database failures without treating them as duplicate saves', async () => {
    const { service, posterModel, wishlistModel } = createService();
    const databaseError = new Error('database unavailable');
    posterModel.findById.mockReturnValue(queryReturning({ isPublished: true }));
    wishlistModel.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockRejectedValue(databaseError),
    });

    await expect(service.addPoster(userId, posterId)).rejects.toBe(databaseError);
    expect(wishlistModel.findOne).not.toHaveBeenCalled();
  });
});
