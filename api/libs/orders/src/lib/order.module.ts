import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  Order,
  OrderSchema,
  Coupon,
  CouponSchema,
  CouponRedemption,
  CouponRedemptionSchema,
  PaymentCheckout,
  PaymentCheckoutSchema,
  Poster,
  PosterSchema,
  User,
  UserSchema,
} from '@poster-parlor-api/models';
import { OrderController } from './order.controller';
import { OrderService } from './order.service';
import { PaymentService } from './payment.service';
import { CouponService } from './coupon.service';
import { NotificationsModule } from '@poster-parlor-api/notifications';
@Module({
  imports:[
    NotificationsModule,
    MongooseModule.forFeature([
      { name: Order.name, schema: OrderSchema },
      { name: Coupon.name, schema: CouponSchema },
      { name: CouponRedemption.name, schema: CouponRedemptionSchema },
      { name: PaymentCheckout.name, schema: PaymentCheckoutSchema },
      { name: Poster.name, schema: PosterSchema },
      { name: User.name, schema: UserSchema },
    ])
  ],
  controllers: [OrderController],
  providers: [OrderService, PaymentService, CouponService],
  exports: [],
})
export class OrderModule {}
