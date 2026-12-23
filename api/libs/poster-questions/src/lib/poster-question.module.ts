import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  Poster,
  PosterQuestion,
  PosterQuestionSchema,
  PosterSchema,
} from '@poster-parlor-api/models';
import { PosterQuestionController } from './poster-question.controller';
import { PosterQuestionService } from './poster-question.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: PosterQuestion.name, schema: PosterQuestionSchema },
      { name: Poster.name, schema: PosterSchema },
    ]),
  ],
  controllers: [PosterQuestionController],
  providers: [PosterQuestionService],
  exports: [PosterQuestionService],
})
export class PosterQuestionModule {}
