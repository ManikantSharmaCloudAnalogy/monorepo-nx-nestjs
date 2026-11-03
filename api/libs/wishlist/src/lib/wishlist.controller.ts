import {
  Controller,
  Delete,
  Get,
  Logger,
  Param,
  Post,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import {
  Auth,
  AuthenticatedUser,
  CurrentUser,
} from '@poster-parlor-api/auth';
import { WishlistEventsService } from './wishlist-events.service';
import { WishlistService } from './wishlist.service';

@Controller('wishlist')
@Auth()
export class WishlistController {
  private readonly logger = new Logger(WishlistController.name);

  constructor(
    private readonly wishlistService: WishlistService,
    private readonly wishlistEventsService: WishlistEventsService,
  ) {}

  @Get('events')
  streamCatalogUpdates(@Res() response: Response): void {
    response.status(200);
    response.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    response.setHeader('Cache-Control', 'no-cache, no-transform');
    response.setHeader('Connection', 'keep-alive');
    response.setHeader('X-Accel-Buffering', 'no');
    response.flushHeaders();
    response.write(': connected\n\n');

    const subscription = this.wishlistEventsService.stream().subscribe({
      next: (event) => {
        response.write(`data: ${JSON.stringify(event.data)}\n\n`);
      },
      error: (error: unknown) => {
        response.end();
        this.logger.error(
          'Wishlist live update stream failed',
          error instanceof Error ? error.stack : String(error),
        );
      },
    });

    response.on('close', () => {
      subscription.unsubscribe();
    });
  }

  @Get()
  getWishlist(@CurrentUser() user: AuthenticatedUser) {
    return this.wishlistService.getWishlist(user.id);
  }

  @Post(':posterId')
  addPoster(
    @Param('posterId') posterId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.wishlistService.addPoster(user.id, posterId);
  }

  @Delete(':posterId')
  removePoster(
    @Param('posterId') posterId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.wishlistService.removePoster(user.id, posterId);
  }
}
