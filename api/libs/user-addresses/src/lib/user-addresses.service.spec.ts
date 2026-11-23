import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import type {
  SavedDeliveryAddress,
  SavedDeliveryAddressDto,
  UserDocument,
} from '@poster-parlor-api/models';

jest.mock('@nestjs/mongoose', () => ({
  InjectModel: () => () => undefined,
}));
jest.mock('@poster-parlor-api/models', () => ({
  User: { name: 'User' },
}));

import { UserAddressesService } from './user-addresses.service';

const userId = '507f1f77bcf86cd799439012';

const makeAddress = (
  _id = new Types.ObjectId(),
  overrides: Partial<SavedDeliveryAddress> = {},
): SavedDeliveryAddress =>
  ({
    _id,
    label: 'Home',
    recipientName: 'Test User',
    phone: '9876543210',
    addressLine1: '12 Main Road',
    city: 'Pune',
    state: 'Maharashtra',
    postalCode: '411001',
    country: 'India',
    ...overrides,
  }) as SavedDeliveryAddress;

const makeDto = (
  overrides: Partial<SavedDeliveryAddressDto> = {},
): SavedDeliveryAddressDto =>
  ({
    label: 'Home',
    recipientName: 'Test User',
    phone: '9876543210',
    addressLine1: '12 Main Road',
    city: 'Pune',
    state: 'Maharashtra',
    postalCode: '411001',
    country: 'India',
    ...overrides,
  }) as SavedDeliveryAddressDto;

const queryReturning = <T>(value: T) => ({
  select: jest.fn().mockReturnThis(),
  exec: jest.fn().mockResolvedValue(value),
});

const createService = (
  user: Partial<UserDocument> | null = null,
) => {
  const userModel = {
    findById: jest.fn().mockReturnValue(queryReturning(user)),
  };

  return {
    service: new UserAddressesService(userModel as never),
    userModel,
    user,
  };
};

describe('UserAddressesService', () => {
  it('rejects invalid IDs before querying the user model', async () => {
    const { service, userModel } = createService();

    await expect(service.getAddresses('invalid')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(
      service.removeAddress(userId, 'invalid'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(userModel.findById).not.toHaveBeenCalled();
  });

  it('returns an empty address book for a user with no saved addresses', async () => {
    const user = {
      savedAddresses: [],
      defaultAddressId: null,
      save: jest.fn(),
    };
    const { service } = createService(user);

    await expect(service.getAddresses(userId)).resolves.toEqual({
      addresses: [],
      defaultAddressId: null,
    });
  });

  it('makes the first saved address the default', async () => {
    const user = {
      savedAddresses: [],
      defaultAddressId: null,
      save: jest.fn().mockResolvedValue(undefined),
    };
    const { service } = createService(user);

    const result = await service.addAddress(userId, makeDto());

    expect(result.address.isDefault).toBe(true);
    expect(result.defaultAddressId).toBe(result.address.id);
    expect(user.savedAddresses).toHaveLength(1);
    expect(user.save).toHaveBeenCalledTimes(1);
  });

  it('changes the default when requested and leaves existing defaults unchanged otherwise', async () => {
    const currentAddress = makeAddress();
    const user = {
      savedAddresses: [currentAddress],
      defaultAddressId: String(currentAddress._id),
      save: jest.fn().mockResolvedValue(undefined),
    };
    const { service } = createService(user);

    const added = await service.addAddress(
      userId,
      makeDto({ label: 'Work', makeDefault: true }),
    );

    expect(added.defaultAddressId).toBe(added.address.id);
    expect(added.address.isDefault).toBe(true);

    const addedWithoutDefault = await service.addAddress(
      userId,
      makeDto({ label: 'Other' }),
    );
    expect(addedWithoutDefault.defaultAddressId).toBe(added.defaultAddressId);
    expect(addedWithoutDefault.address.isDefault).toBe(false);
  });

  it('rejects additions after the address limit is reached', async () => {
    const user = {
      savedAddresses: Array.from({ length: 10 }, () => makeAddress()),
      defaultAddressId: null,
      save: jest.fn(),
    };
    const { service } = createService(user);

    await expect(service.addAddress(userId, makeDto())).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(user.save).not.toHaveBeenCalled();
  });

  it('does not expose or update an address that is not in the current user document', async () => {
    const user = {
      savedAddresses: [makeAddress()],
      defaultAddressId: null,
      save: jest.fn(),
    };
    const { service } = createService(user);
    const otherUsersAddressId = new Types.ObjectId().toHexString();

    await expect(
      service.setDefaultAddress(userId, otherUsersAddressId),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.removeAddress(userId, otherUsersAddressId),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(user.save).not.toHaveBeenCalled();
  });

  it('selects a remaining address when deleting the default and clears it when deleting the last address', async () => {
    const defaultAddress = makeAddress();
    const remainingAddress = makeAddress();
    const user = {
      savedAddresses: [defaultAddress, remainingAddress],
      defaultAddressId: String(defaultAddress._id),
      save: jest.fn().mockResolvedValue(undefined),
    };
    const { service } = createService(user);

    const removedDefault = await service.removeAddress(
      userId,
      String(defaultAddress._id),
    );
    expect(removedDefault.defaultAddressId).toBe(String(remainingAddress._id));

    const removedLast = await service.removeAddress(
      userId,
      String(remainingAddress._id),
    );
    expect(removedLast.defaultAddressId).toBeNull();
    expect(user.savedAddresses).toHaveLength(0);
  });

  it('returns not found for a missing user', async () => {
    const { service } = createService(null);

    await expect(service.getAddresses(userId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('reports concurrent address-book edits as a conflict', async () => {
    const user = {
      savedAddresses: [],
      defaultAddressId: null,
      save: jest.fn().mockRejectedValue({ name: 'VersionError' }),
    };
    const { service } = createService(user);

    await expect(service.addAddress(userId, makeDto())).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});
