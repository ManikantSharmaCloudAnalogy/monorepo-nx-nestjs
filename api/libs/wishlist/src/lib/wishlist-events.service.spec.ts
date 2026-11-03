import { Logger } from '@nestjs/common';
import { WishlistEventsService } from './wishlist-events.service';

jest.mock('@nestjs/mongoose', () => ({
  InjectModel: () => () => undefined,
}));
jest.mock('@poster-parlor-api/models', () => ({
  Poster: { name: 'Poster' },
}));

const createQuery = (exec: jest.Mock) => {
  const query = {
    select: jest.fn(),
    sort: jest.fn(),
    lean: jest.fn(),
    exec,
  };
  query.select.mockReturnValue(query);
  query.sort.mockReturnValue(query);
  query.lean.mockReturnValue(query);
  return query;
};

describe('WishlistEventsService', () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('emits a catalog update when tracked poster data changes', async () => {
    jest.useFakeTimers();
    const firstQuery = createQuery(
      jest.fn().mockResolvedValue([{ _id: 'p1', stock: 3, price: 100 }]),
    );
    const changedQuery = createQuery(
      jest.fn().mockResolvedValue([{ _id: 'p1', stock: 2, price: 100 }]),
    );
    const posterModel = {
      find: jest.fn().mockReturnValueOnce(firstQuery).mockReturnValue(changedQuery),
    };
    const service = new WishlistEventsService(posterModel as never);
    const events: unknown[] = [];
    const subscription = service.stream().subscribe((event) => events.push(event));

    await jest.advanceTimersByTimeAsync(0);
    await jest.advanceTimersByTimeAsync(3_000);

    expect(events).toEqual([{ data: { type: 'catalog-updated' } }]);
    expect(posterModel.find).toHaveBeenCalledWith({});
    expect(firstQuery.select).toHaveBeenCalledWith(
      '_id title imageUrl images description category material dimensions tags isAvailable isPublished stock price createdAt updatedAt',
    );

    subscription.unsubscribe();
    service.onModuleDestroy();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('shares polling across subscribers and stops it after the last disconnects', async () => {
    jest.useFakeTimers();
    const posterModel = {
      find: jest.fn().mockReturnValue(
        createQuery(jest.fn().mockResolvedValue([{ _id: 'p1', stock: 3 }])),
      ),
    };
    const service = new WishlistEventsService(posterModel as never);
    const first = service.stream().subscribe();
    const second = service.stream().subscribe();

    await jest.advanceTimersByTimeAsync(0);
    await jest.advanceTimersByTimeAsync(3_000);
    expect(posterModel.find).toHaveBeenCalledTimes(2);

    first.unsubscribe();
    await jest.advanceTimersByTimeAsync(3_000);
    expect(posterModel.find).toHaveBeenCalledTimes(3);

    second.unsubscribe();
    await jest.advanceTimersByTimeAsync(6_000);
    expect(posterModel.find).toHaveBeenCalledTimes(3);
    expect(jest.getTimerCount()).toBe(0);
    service.onModuleDestroy();
  });

  it('recovers after a catalog query failure without closing the stream', async () => {
    jest.useFakeTimers();
    const loggerError = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    const posterModel = {
      find: jest
        .fn()
        .mockReturnValueOnce(
          createQuery(jest.fn().mockRejectedValue(new Error('database offline'))),
        )
        .mockReturnValue(
          createQuery(jest.fn().mockResolvedValue([{ _id: 'p1', stock: 3 }])),
        ),
    };
    const service = new WishlistEventsService(posterModel as never);
    const events: unknown[] = [];
    const subscription = service.stream().subscribe((event) => events.push(event));

    await jest.advanceTimersByTimeAsync(0);
    await jest.advanceTimersByTimeAsync(3_000);

    expect(posterModel.find).toHaveBeenCalledTimes(2);
    expect(loggerError).toHaveBeenCalledTimes(1);
    expect(events).toEqual([]);

    subscription.unsubscribe();
    service.onModuleDestroy();
  });
});
