import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {Review,ReviewSchema} from '@poster-parlor-api/models'
@Module({
  imports:[
    MongooseModule.forFeature([{
name:Review.name,schema:ReviewSchema
    }])
  ],
  controllers: [],
  providers: [],
  exports: [],
})
export class ReviewModule {}