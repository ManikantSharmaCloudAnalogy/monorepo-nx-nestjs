import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import {
  AddPosterToCollectionDto,
  SavePosterCollectionDto,
} from '@poster-parlor-api/models';
import {
  Auth,
  AuthenticatedUser,
  CurrentUser,
  Public,
} from '@poster-parlor-api/auth';
import { CollectionsService } from './collections.service';

@Controller('collections')
@Auth()
export class CollectionsController {
  constructor(private readonly collectionsService: CollectionsService) {}

  @Get('shared/:token')
  @Public()
  getSharedCollection(@Param('token') token: string) {
    return this.collectionsService.getSharedCollection(token);
  }

  @Get()
  getCollections(@CurrentUser() user: AuthenticatedUser) {
    return this.collectionsService.getCollections(user.id);
  }

  @Post()
  createCollection(
    @Body() dto: SavePosterCollectionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.collectionsService.createCollection(user.id, dto.name);
  }

  @Get(':id')
  getCollection(
    @Param('id') collectionId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.collectionsService.getCollection(user.id, collectionId);
  }

  @Patch(':id')
  renameCollection(
    @Param('id') collectionId: string,
    @Body() dto: SavePosterCollectionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.collectionsService.renameCollection(
      user.id,
      collectionId,
      dto.name,
    );
  }

  @Delete(':id')
  deleteCollection(
    @Param('id') collectionId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.collectionsService.deleteCollection(user.id, collectionId);
  }

  @Post(':id/items')
  addPoster(
    @Param('id') collectionId: string,
    @Body() dto: AddPosterToCollectionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.collectionsService.addPoster(
      user.id,
      collectionId,
      dto.posterId,
    );
  }

  @Delete(':id/items/:posterId')
  removePoster(
    @Param('id') collectionId: string,
    @Param('posterId') posterId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.collectionsService.removePoster(
      user.id,
      collectionId,
      posterId,
    );
  }

  @Post(':id/share')
  enableSharing(
    @Param('id') collectionId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.collectionsService.enableSharing(user.id, collectionId);
  }

  @Delete(':id/share')
  disableSharing(
    @Param('id') collectionId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.collectionsService.disableSharing(user.id, collectionId);
  }
}
