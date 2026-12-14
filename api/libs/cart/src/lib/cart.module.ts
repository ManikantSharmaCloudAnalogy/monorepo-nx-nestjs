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
import { CartCronController } from './cart-cron.controller';
import { CartService } from './cart.service';
import { CartAbandonedReminderWorker } from './cart-abandoned-reminder.worker';
import { CronSecretGuard } from './cron-secret.guard';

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
  controllers: [CartController, CartCronController],
  providers: [CartService, CartAbandonedReminderWorker, CronSecretGuard],
  exports: [CartService],
})
export class CartModule {}
