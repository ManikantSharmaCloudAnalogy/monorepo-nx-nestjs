import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  Order,
  OrderSchema,
  Cart,
  CartSchema,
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
  OrderTrackingOtpChallenge,
  OrderTrackingOtpChallengeSchema,
  OrderTrackingRateLimit,
  OrderTrackingRateLimitSchema,
} from '@poster-parlor-api/models';
import { OrderController } from './order.controller';
import { GuestOrderTrackingController } from './guest-order-tracking.controller';
import { OrderService } from './order.service';
import { PaymentService } from './payment.service';
import { CouponService } from './coupon.service';
import { NotificationsModule } from '@poster-parlor-api/notifications';
import { OrderTrackingOtpService } from './order-tracking-otp.service';
import { OrderTrackingRateLimitService } from './order-tracking-rate-limit.service';
@Module({
  imports:[
    NotificationsModule,
    MongooseModule.forFeature([
      { name: Order.name, schema: OrderSchema },
      { name: Cart.name, schema: CartSchema },
      { name: Coupon.name, schema: CouponSchema },
      { name: CouponRedemption.name, schema: CouponRedemptionSchema },
      { name: PaymentCheckout.name, schema: PaymentCheckoutSchema },
      { name: Poster.name, schema: PosterSchema },
      { name: User.name, schema: UserSchema },
      {
        name: OrderTrackingOtpChallenge.name,
        schema: OrderTrackingOtpChallengeSchema,
      },
      {
        name: OrderTrackingRateLimit.name,
        schema: OrderTrackingRateLimitSchema,
      },
    ])
  ],
  controllers: [OrderController, GuestOrderTrackingController],
  providers: [
    OrderService,
    PaymentService,
    CouponService,
    OrderTrackingOtpService,
    OrderTrackingRateLimitService,
  ],
  exports: [],
})
export class OrderModule {}
