import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { ReviewService } from './review.service';
import {
  Auth,
  AuthenticatedUser,
  CurrentUser,
  Public,
} from '@poster-parlor-api/auth';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { CreateReviewDto, UpdateReviewDto, UserRole } from '@poster-parlor-api/models';
import { FileStructure } from '@poster-parlor-api/shared';
import { HttpResponse } from '@poster-parlor-api/utils';
@Controller('reviews')
export class ReviewController {
  constructor(private readonly reviewService: ReviewService) {}
  @Post(':id')
  @Auth()
  @UseInterceptors(FileFieldsInterceptor([{ name: 'images', maxCount: 5 }]))
  async createReview(
    @Param('id') id: string,
    @UploadedFiles() files: { images?: FileStructure[] },
    @Body() reviewDetails: CreateReviewDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const newImage = files?.images || [];
    const userId = user.id;
    const posterId = id;
    const review = await this.reviewService.CreateReview(
      reviewDetails,
      newImage,
      userId,
      posterId,
    );
    return review;
  }
  @Put(':id')
  @Auth()
  @UseInterceptors(FileFieldsInterceptor([{ name: 'images', maxCount: 5 }]))
  async updateReview(
    @Param('id') id: string,
    @UploadedFiles() files: { images?: FileStructure[] },
    @Body() reviewDetails: UpdateReviewDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const userId = user.id;
    const role = user.role;
    const newImages = files?.images || [];
    const updateReview = await this.reviewService.updateReview(
      id,
      role,
      reviewDetails,
      userId,
      newImages,
    );
    return updateReview;
  }
  @Get(':id/mine')
  @Auth()
  async getUserReview(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.reviewService.getUserReview(user.id, id);
  }

  @Get(':id')
  @Public()
  async getProductReview(
    @Param('id') id: string,
    @Query('page') page = 1,
    @Query('limit') limit = 10,
    @Query('sort') sort = 'newest',
    @Query('rating') rating: number,
    @Query('hasImage') hasImage?: string,
  ) {
    const review = await this.reviewService.getProductReview(
      id,
      page,
      limit,
      sort,
      rating,
      hasImage === 'true',
    );

    return review;
  }

  @Delete(':id')
  @Auth()
  async deleteReview(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    await this.reviewService.deleteReview(id, user.id, user.role);

    return HttpResponse.deleted(undefined, 'Review deleted Successfully');
  }
}
