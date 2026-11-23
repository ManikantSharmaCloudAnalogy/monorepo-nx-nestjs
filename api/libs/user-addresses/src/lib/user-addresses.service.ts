import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { User } from '@poster-parlor-api/models';
import type {
  SavedDeliveryAddress,
  SavedDeliveryAddressDto,
  UserDocument,
} from '@poster-parlor-api/models';
import { Model, Types } from 'mongoose';

const MAX_SAVED_ADDRESSES = 10;

type SavedDeliveryAddressFields = Omit<SavedDeliveryAddress, '_id'>;

@Injectable()
export class UserAddressesService {
  constructor(
    @InjectModel(User.name)
    private readonly userModel: Model<UserDocument>,
  ) {}

  async getAddresses(userId: string) {
    const user = await this.findUser(userId);
    const addresses = this.getSavedAddresses(user);
    const defaultAddressId = this.getEffectiveDefaultAddressId(user);

    return {
      addresses: addresses.map((address) =>
        this.toResponse(address, defaultAddressId),
      ),
      defaultAddressId,
    };
  }

  async addAddress(userId: string, dto: SavedDeliveryAddressDto) {
    const user = await this.findUser(userId);
    const addresses = this.getSavedAddresses(user);

    if (addresses.length >= MAX_SAVED_ADDRESSES) {
      throw new BadRequestException(
        `You can save up to ${MAX_SAVED_ADDRESSES} delivery addresses`,
      );
    }

    const address = {
      _id: new Types.ObjectId(),
      ...this.toAddressFields(dto),
    } as SavedDeliveryAddress;
    addresses.push(address);

    const currentDefaultAddressId =
      this.getEffectiveDefaultAddressId(user);
    if (dto.makeDefault || !currentDefaultAddressId) {
      user.defaultAddressId = String(address._id);
    } else {
      user.defaultAddressId = currentDefaultAddressId;
    }

    await this.saveUser(user);
    return {
      address: this.toResponse(address, user.defaultAddressId),
      defaultAddressId: user.defaultAddressId,
    };
  }

  async updateAddress(
    userId: string,
    addressId: string,
    dto: SavedDeliveryAddressDto,
  ) {
    this.validateObjectId(addressId, 'address');
    const user = await this.findUser(userId);
    const address = this.findAddress(user, addressId);

    Object.assign(address, this.toAddressFields(dto));
    if (dto.makeDefault) {
      user.defaultAddressId = addressId;
    } else {
      user.defaultAddressId = this.getEffectiveDefaultAddressId(user);
    }

    await this.saveUser(user);
    return {
      address: this.toResponse(address, user.defaultAddressId),
      defaultAddressId: user.defaultAddressId,
    };
  }

  async setDefaultAddress(userId: string, addressId: string) {
    this.validateObjectId(addressId, 'address');
    const user = await this.findUser(userId);
    const address = this.findAddress(user, addressId);

    user.defaultAddressId = String(address._id);
    await this.saveUser(user);

    return {
      address: this.toResponse(address, user.defaultAddressId),
      defaultAddressId: user.defaultAddressId,
    };
  }

  async removeAddress(userId: string, addressId: string) {
    this.validateObjectId(addressId, 'address');
    const user = await this.findUser(userId);
    const addresses = this.getSavedAddresses(user);
    const addressIndex = addresses.findIndex(
      (address) => String(address._id) === addressId,
    );

    if (addressIndex === -1) {
      throw new NotFoundException('Saved delivery address not found');
    }

    const currentDefaultAddressId =
      this.getEffectiveDefaultAddressId(user);
    addresses.splice(addressIndex, 1);

    if (currentDefaultAddressId === addressId) {
      user.defaultAddressId = addresses[0]?._id
        ? String(addresses[0]._id)
        : null;
    } else {
      user.defaultAddressId = currentDefaultAddressId;
    }

    await this.saveUser(user);
    return {
      removedAddressId: addressId,
      defaultAddressId: user.defaultAddressId,
    };
  }

  private async findUser(userId: string): Promise<UserDocument> {
    this.validateObjectId(userId, 'user');

    const user = await this.userModel
      .findById(userId)
      .select('savedAddresses defaultAddressId')
      .exec();
    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (!user.savedAddresses) {
      user.savedAddresses = [];
    }

    return user;
  }

  private getSavedAddresses(user: UserDocument): SavedDeliveryAddress[] {
    if (!user.savedAddresses) {
      user.savedAddresses = [];
    }
    return user.savedAddresses;
  }

  private findAddress(
    user: UserDocument,
    addressId: string,
  ): SavedDeliveryAddress {
    const address = this.getSavedAddresses(user).find(
      (entry) => String(entry._id) === addressId,
    );
    if (!address) {
      throw new NotFoundException('Saved delivery address not found');
    }
    return address;
  }

  private getEffectiveDefaultAddressId(user: UserDocument): string | null {
    const addresses = this.getSavedAddresses(user);
    if (
      user.defaultAddressId &&
      addresses.some(
        (address) => String(address._id) === user.defaultAddressId,
      )
    ) {
      return user.defaultAddressId;
    }

    return addresses[0]?._id ? String(addresses[0]._id) : null;
  }

  private toAddressFields(
    dto: SavedDeliveryAddressDto,
  ): SavedDeliveryAddressFields {
    return {
      label: dto.label,
      recipientName: dto.recipientName,
      phone: dto.phone,
      addressLine1: dto.addressLine1,
      addressLine2: dto.addressLine2 || undefined,
      city: dto.city,
      state: dto.state,
      postalCode: dto.postalCode,
      country: dto.country,
    };
  }

  private toResponse(
    address: SavedDeliveryAddress,
    defaultAddressId: string | null,
  ) {
    return {
      id: String(address._id),
      label: address.label,
      recipientName: address.recipientName,
      phone: address.phone,
      addressLine1: address.addressLine1,
      addressLine2: address.addressLine2,
      city: address.city,
      state: address.state,
      postalCode: address.postalCode,
      country: address.country,
      isDefault: String(address._id) === defaultAddressId,
    };
  }

  private validateObjectId(id: string, label: string): void {
    if (!/^[\da-f]{24}$/i.test(id)) {
      throw new BadRequestException(`Invalid ${label} id`);
    }
  }

  private async saveUser(user: UserDocument): Promise<void> {
    try {
      await user.save();
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'name' in error &&
        error.name === 'VersionError'
      ) {
        throw new ConflictException(
          'The address book changed. Reload it and try again.',
        );
      }
      throw error;
    }
  }
}
