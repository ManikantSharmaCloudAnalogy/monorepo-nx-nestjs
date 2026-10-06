import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ConfigModule } from '@poster-parlor-api/config';
import { CloudinaryService } from './cloudinary.service';
import { InventoryService } from './inventory.service';
import {Poster,PosterSchema} from '@poster-parlor-api/models';

@Module({
  imports: [
    ConfigModule,
    MongooseModule.forFeature([{name:Poster.name,schema:PosterSchema}]),
  ],
  controllers: [],
  providers: [CloudinaryService, InventoryService],
  exports: [CloudinaryService, InventoryService],
})
export class PosterParlorApiInventoryModule {}
