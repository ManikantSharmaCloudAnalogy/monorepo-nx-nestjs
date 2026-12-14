import {
  Body,
  Controller,
  Delete,
  Get,
  Patch,
  Put,
} from '@nestjs/common';
import {
  Auth,
  AuthenticatedUser,
  CurrentUser,
} from '@poster-parlor-api/auth';
import { HttpResponse } from '@poster-parlor-api/utils';
import {
  CartReminderPreferenceDto,
  SaveCartDto,
} from './cart.dto';
import { CartService } from './cart.service';

@Controller('cart')
@Auth()
export class CartController {
  constructor(private readonly cartService: CartService) {}

  @Get()
  async getCart(@CurrentUser() user: AuthenticatedUser) {
    const cart = await this.cartService.getCart(user.id);
    return HttpResponse.success(cart, 'Cart fetched');
  }

  @Put()
  async saveCart(
    @Body() dto: SaveCartDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const cart = await this.cartService.saveCart(user.id, dto.items);
    return HttpResponse.updated(cart, 'Cart saved');
  }

  @Delete()
  async clearCart(@CurrentUser() user: AuthenticatedUser) {
    const result = await this.cartService.clearCart(user.id);
    return HttpResponse.deleted(result, 'Cart cleared');
  }

  @Get('reminder-preference')
  async getReminderPreference(@CurrentUser() user: AuthenticatedUser) {
    const preference = await this.cartService.getReminderPreference(user.id);
    return HttpResponse.success(preference, 'Cart reminder preference fetched');
  }

  @Patch('reminder-preference')
  async setReminderPreference(
    @Body() dto: CartReminderPreferenceDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const preference = await this.cartService.setReminderPreference(
      user.id,
      dto.enabled,
    );
    return HttpResponse.updated(preference, 'Cart reminder preference updated');
  }
}
