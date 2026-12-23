import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { LoggerModule } from '@poster-parlor-api/logger';
import { ConfigModule } from '@poster-parlor-api/config';
import { DatabaseModule } from '@poster-parlor-api/database';
import { AuthModule, JwtAuthGuard } from '@poster-parlor-api/auth';
import { InventoryModule } from '@poster-parlor-api/inventory';
import { ReviewModule } from '@poster-parlor-api/review';
import { OrderModule } from '@poster-parlor-api/order';
import { WishlistModule } from '@poster-parlor-api/wishlist';
import { UserAddressesModule } from '@poster-parlor-api/user-addresses';
import { CollectionsModule } from '@poster-parlor-api/collections';
import { CartModule } from '@poster-parlor-api/cart';
import { PosterQuestionModule } from '@poster-parlor-api/poster-questions';

@Module({
  imports: [LoggerModule, ConfigModule, DatabaseModule, AuthModule, InventoryModule, ReviewModule, OrderModule, WishlistModule, UserAddressesModule, CollectionsModule, CartModule, PosterQuestionModule],
  controllers: [AppController],
  providers: [AppService, { provide: APP_GUARD, useClass: JwtAuthGuard }],
})
export class AppModule {}
