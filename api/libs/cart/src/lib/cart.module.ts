import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  Cart,
  CartSchema,
  Order,
  OrderSchema,
  Poster,
  PosterSchema,
  User,
  UserSchema,
} from '@poster-parlor-api/models';
import { NotificationsModule } from '@poster-parlor-api/notifications';
import { CartController } from './cart.controller';
import { CartService } from './cart.service';
import { CartAbandonedReminderWorker } from './cart-abandoned-reminder.worker';

@Module({
  imports: [
    NotificationsModule,
    MongooseModule.forFeature([
      { name: Cart.name, schema: CartSchema },
      { name: User.name, schema: UserSchema },
      { name: Poster.name, schema: PosterSchema },
      { name: Order.name, schema: OrderSchema },
    ]),
  ],
  controllers: [CartController],
  providers: [CartService, CartAbandonedReminderWorker],
  exports: [CartService],
})
export class CartModule {}
