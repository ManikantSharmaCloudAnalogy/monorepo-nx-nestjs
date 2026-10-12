import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Order, Poster, PosterSchema, User, UserSchema } from '@poster-parlor-api/models';
import { OrderSchema } from '@poster-parlor-api/models';
import { OrderController } from './order.controller';
import { OrderService } from './order.service';
import { PaymentService } from './payment.service';
@Module({
  imports:[
    MongooseModule.forFeature([
      {name:Order.name,schema:OrderSchema},{name:Poster.name,schema:PosterSchema},{name:User.name,schema:UserSchema}
    ])
  ],
  controllers: [OrderController],
  providers: [OrderService, PaymentService],
  exports: [],
})
export class OrderModule {}
