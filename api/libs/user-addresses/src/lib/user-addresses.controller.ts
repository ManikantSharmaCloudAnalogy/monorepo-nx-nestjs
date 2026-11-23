import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import {
  Auth,
  AuthenticatedUser,
  CurrentUser,
} from '@poster-parlor-api/auth';
import { SavedDeliveryAddressDto } from '@poster-parlor-api/models';
import { UserAddressesService } from './user-addresses.service';

@Controller('users/me/addresses')
@Auth()
export class UserAddressesController {
  constructor(private readonly userAddressesService: UserAddressesService) {}

  @Get()
  getAddresses(@CurrentUser() user: AuthenticatedUser) {
    return this.userAddressesService.getAddresses(user.id);
  }

  @Post()
  addAddress(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SavedDeliveryAddressDto,
  ) {
    return this.userAddressesService.addAddress(user.id, dto);
  }

  @Put(':addressId')
  updateAddress(
    @CurrentUser() user: AuthenticatedUser,
    @Param('addressId') addressId: string,
    @Body() dto: SavedDeliveryAddressDto,
  ) {
    return this.userAddressesService.updateAddress(
      user.id,
      addressId,
      dto,
    );
  }

  @Patch(':addressId/default')
  setDefaultAddress(
    @CurrentUser() user: AuthenticatedUser,
    @Param('addressId') addressId: string,
  ) {
    return this.userAddressesService.setDefaultAddress(user.id, addressId);
  }

  @Delete(':addressId')
  removeAddress(
    @CurrentUser() user: AuthenticatedUser,
    @Param('addressId') addressId: string,
  ) {
    return this.userAddressesService.removeAddress(user.id, addressId);
  }
}
