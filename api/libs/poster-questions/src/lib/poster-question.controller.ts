import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  Auth,
  AuthenticatedUser,
  CurrentUser,
  Public,
} from '@poster-parlor-api/auth';
import {
  CreatePosterQuestionAnswerDto,
  CreatePosterQuestionDto,
  UpdatePosterQuestionDto,
  UpdatePosterQuestionVisibilityDto,
  UserRole,
} from '@poster-parlor-api/models';
import { PosterQuestionService } from './poster-question.service';

@Controller('poster-questions')
export class PosterQuestionController {
  constructor(private readonly posterQuestionService: PosterQuestionService) {}

  @Auth(UserRole.ADMIN)
  @Get('admin')
  getAdminQuestions(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.posterQuestionService.getAdminQuestions(page, limit);
  }

  @Public()
  @Get('poster/:posterId')
  getPosterQuestions(
    @Param('posterId') posterId: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.posterQuestionService.getPosterQuestions(
      posterId,
      page,
      limit,
    );
  }

  @Auth()
  @Post('poster/:posterId')
  createQuestion(
    @Param('posterId') posterId: string,
    @Body() dto: CreatePosterQuestionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.posterQuestionService.createQuestion(
      posterId,
      user.id,
      dto.question,
    );
  }

  @Auth()
  @Patch(':questionId')
  updateQuestion(
    @Param('questionId') questionId: string,
    @Body() dto: UpdatePosterQuestionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.posterQuestionService.updateQuestion(
      questionId,
      user.id,
      dto.question,
    );
  }

  @Auth()
  @Delete(':questionId')
  deleteQuestion(
    @Param('questionId') questionId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.posterQuestionService.deleteQuestion(questionId, user.id);
  }

  @Auth(UserRole.ADMIN)
  @Post(':questionId/answer')
  createAnswer(
    @Param('questionId') questionId: string,
    @Body() dto: CreatePosterQuestionAnswerDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.posterQuestionService.upsertAnswer(
      questionId,
      user.id,
      dto.text,
    );
  }

  @Auth(UserRole.ADMIN)
  @Patch(':questionId/answer')
  updateAnswer(
    @Param('questionId') questionId: string,
    @Body() dto: CreatePosterQuestionAnswerDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.posterQuestionService.upsertAnswer(
      questionId,
      user.id,
      dto.text,
    );
  }

  @Auth(UserRole.ADMIN)
  @Delete(':questionId/answer')
  deleteAnswer(@Param('questionId') questionId: string) {
    return this.posterQuestionService.deleteAnswer(questionId);
  }

  @Auth(UserRole.ADMIN)
  @Patch(':questionId/visibility')
  updateVisibility(
    @Param('questionId') questionId: string,
    @Body() dto: UpdatePosterQuestionVisibilityDto,
  ) {
    return this.posterQuestionService.updateVisibility(
      questionId,
      dto.isVisible,
    );
  }
}
