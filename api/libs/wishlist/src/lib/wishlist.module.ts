import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Poster, PosterSchema, Wishlist, WishlistSchema } from '@poster-parlor-api/models';
import { WishlistController } from './wishlist.controller';
import { WishlistEventsService } from './wishlist-events.service';
import { WishlistService } from './wishlist.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Wishlist.name, schema: WishlistSchema },
      { name: Poster.name, schema: PosterSchema },
    ]),
  ],
  controllers: [WishlistController],
  providers: [WishlistService, WishlistEventsService],
  exports: [WishlistService, WishlistEventsService],
})
export class WishlistModule {}
