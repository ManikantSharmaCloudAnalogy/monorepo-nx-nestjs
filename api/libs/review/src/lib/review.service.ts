import {
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { CloudinaryService } from '@poster-parlor-api/inventory';
import {
  CreateReviewDto,
  Order,
  OrderDocument,
  OrderStatus,
  Review,
  ReviewDocument,
  ReviewImage,
  UpdateReviewDto,
  UserRole,
} from '@poster-parlor-api/models';
import { FileStructure } from '@poster-parlor-api/shared';
import {
  BadRequestException,
  CustomHttpException,
  NotFoundException,
  ValidationException,
} from '@poster-parlor-api/utils';
import { UploadApiErrorResponse, UploadApiResponse } from 'cloudinary';
import mongoose, { Model, QueryFilter } from 'mongoose';
@Injectable()
export class ReviewService {
  constructor(
    private readonly cloudinaryService: CloudinaryService,
    @InjectModel(Review.name)
    private readonly reviewModel: Model<ReviewDocument>,
    @InjectModel(Order.name)
    private readonly orderModel: Model<OrderDocument>,
  ) {}
  //Create Review
  public async CreateReview(
    reviewDetails: CreateReviewDto,
    images: FileStructure[],
    userId: string,
    posterId: string,
  ) {
    if (!userId || !posterId) {
      throw new BadRequestException(
        'userid and posterid is required to create a review',
      );
    }

    if (!this.isValidObjectId(userId) || !this.isValidObjectId(posterId)) {
      throw new BadRequestException('Invalid userId and posterId format');
    }

    const deliveredOrder = await this.orderModel.findOne({
      'customer.userId': userId,
      'items.posterId': posterId,
      status: OrderStatus.DELIVERED,
    }).exec();
    if (!deliveredOrder) {
      throw new ForbiddenException('You can only review posters from delivered orders');
    }

    const existingReview = await this.reviewModel.findOne({
      userId,
      posterId,
    });

    if (existingReview) {
      throw new ConflictException(
        'you have already reviewed this poster.you can submit one review per poster',
      );
    }

    let uploadResult: UploadApiResponse[] = [];

    try {
      if (images && images.length > 0) {
        uploadResult =
          await this.cloudinaryService.uploadMultipleImages(images);
      }

      const imageUploadResults: ReviewImage[] = uploadResult.map((result) => ({
        url: result.secure_url,
        public_id: result.public_id,
        format: result.format,
        width: result.width,
        height: result.height,
      }));

      const newReview = new this.reviewModel({
        ...reviewDetails,
        userId,
        posterId,
        images: imageUploadResults,
      });

      return await newReview.save();
    } catch (error) {
      if (uploadResult.length > 0) {
        await this.cloudinaryService.deleteMultipleImages(
          uploadResult.map((res) => res.public_id),
        );
      }

      throw new CustomHttpException(
        'create Review Failed',
        500,
        'REVIEW_ERROR',
        error,
      );
    }
  }

  public async getUserReview(userId: string, posterId: string) {
    if (!this.isValidObjectId(userId) || !this.isValidObjectId(posterId)) {
      throw new BadRequestException('Invalid userId and posterId format');
    }
    return this.reviewModel.findOne({ userId, posterId }).exec();
  }

  public async updateReview(
    reviewId: string,
    role: UserRole,
    reviewDetails: UpdateReviewDto,
    userId: string,
    images: FileStructure[],
  ) {
    if (!userId || !reviewId) {
      throw new NotFoundException(
        'userId and reviewId are required to create a review',
      );
    }
    if (!this.isValidObjectId(userId) || !this.isValidObjectId(reviewId)) {
      throw new NotFoundException('userId and reviewId format ');
    }
    const existingReview = await this.reviewModel.findById(reviewId);
    if (!existingReview) {
      throw new NotFoundException('Review Not Found');
    }
    if (
      role !== UserRole.ADMIN &&
      existingReview.userId.toString() !== userId
    ) {
      throw new ForbiddenException('you can only update your own reviews');
    }
    if (role !== UserRole.ADMIN) {
      const deliveredOrder = await this.orderModel.findOne({
        'customer.userId': userId,
        'items.posterId': existingReview.posterId,
        status: OrderStatus.DELIVERED,
      }).exec();
      if (!deliveredOrder) {
        throw new ForbiddenException(
          'You can only update reviews for posters from delivered orders',
        );
      }
    }
    let uploadResult: UploadApiResponse[] = [];

    let imagesToDeleteFromCloud: string[] = [];

    try {
      const existingImage = existingReview.images || [];

      let finalImages: ReviewImage[] = [];

      if (reviewDetails.imageAction === 'replace') {
        if (existingImage.length > 0) {
          imagesToDeleteFromCloud = existingImage.map((img) => img.public_id);
        }

        if (images && images.length > 0) {
          uploadResult =
            await this.cloudinaryService.uploadMultipleImages(images);

          finalImages = uploadResult.map((res) => ({
            url: res.secure_url,
            public_id: res.public_id,
            format: res.format,
            width: res.width,
            height: res.height,
          }));
        }
        if (imagesToDeleteFromCloud.length > 0) {
          await this.cloudinaryService.deleteMultipleImages(
            imagesToDeleteFromCloud,
          );
        }
      } else {
        finalImages = [...existingImage];
        if (
          reviewDetails.imagesToDelete &&
          reviewDetails.imagesToDelete.length > 0
        ) {
          const publicIdToDelete = reviewDetails.imagesToDelete;
          finalImages = finalImages.filter(
            (img) => !publicIdToDelete.includes(img.public_id),
          );
        }
        if (images && images.length > 0) {
          uploadResult =
            await this.cloudinaryService.uploadMultipleImages(images);
          const newReviewImages: ReviewImage[] = uploadResult.map((res) => ({
            url: res.secure_url,
            public_id: res.public_id,
            format: res.format,
            width: res.width,
            height: res.height,
          }));
          finalImages = [...finalImages, ...newReviewImages];
        }
        if (imagesToDeleteFromCloud.length > 0) {
          await this.cloudinaryService.deleteMultipleImages(
            imagesToDeleteFromCloud,
          );
        }
      }
      if (finalImages.length > 5) {
        throw new ValidationException('max 5 images are allowed preview');
      }
      const { rating, comment, isApproved } = reviewDetails;
      const updateReview: Partial<Review> = {
        ...(rating !== undefined ? { rating } : {}),
        ...(comment !== undefined ? { comment } : {}),
        ...(role === UserRole.ADMIN && isApproved !== undefined
          ? { isApproved }
          : {}),
        images: finalImages,
      };
      const updateData = await this.reviewModel.findByIdAndUpdate(
        reviewId,
        updateReview,
        { returnDocument: 'after' },
      );
      return updateData;
    } catch (error) {
      if (uploadResult.length > 0) {
        const uploadPublicId = uploadResult.map((img) => img.public_id);
        await this.cloudinaryService.deleteMultipleImages(uploadPublicId);
      }
      throw new CustomHttpException(
        'update Review Failed',
        500,
        'REVIEW_ERROR',
        error,
      );
    }
  }
  async getProductReview(
    posterId: string,
    page = 1,
    limit = 10,
    sort = 'newest',
    rating?: number,
    hasImages?: boolean,
  ) {
    if (!this.isValidObjectId(posterId)) {
      throw new BadRequestException('invalid userId and ReviewId format ');
    }

    if (page < 1) page = 1;
    if (limit < 1 || limit > 100) limit = 10;

    const skip = (page - 1) * limit;
    const filter: QueryFilter<ReviewDocument> = { posterId };

    if (rating && rating >= 1 && rating <= 5) {
      filter.rating = rating;
    }

    if (hasImages) {
      filter['images.0'] = { $exists: true };
    }

    let sortOption: Record<string, 1 | -1> = { createdAt: -1 };

    switch (sort) {
      case 'newest':
      default:
        sortOption = { createdAt: -1 };
        break;
      case 'oldest':
        sortOption = { createdAt: 1 };
        break;
      case 'highest':
        sortOption = { rating: -1, createdAt: -1 };
        break;
      case 'lowest':
        sortOption = { rating: 1, createdAt: -1 };
        break;
    }

      const posterIdMatches = [posterId, new mongoose.Types.ObjectId(posterId)];

    const [reviews, totalReviews, ratingStats] = await Promise.all([
      this.reviewModel
        .find(filter)
        .sort(sortOption)
        .skip(skip)
        .limit(limit)
        .populate('userId', 'name email')
        .lean()
        .exec(),
        this.reviewModel.countDocuments(filter),
        this.reviewModel.aggregate([{
          $match: { posterId: { $in: posterIdMatches } },
          
        },
        {
          $group:{
            _id:null,
            averageRating:{$avg:'$rating'},
            totalReviews:{$sum:1},
            
          }
        }
      
      ])
    ]);
const ratingDistribution= await this.reviewModel.aggregate([
  { $match: { posterId: { $in: posterIdMatches } } },
  {
    $group:{
     _id:'$rating',
     count:{$sum:1}
    },
  },
])

    const distribution:{[key:number]:number}= {};
    for(let index=1;index<=5;index++){
      distribution[index]=0;
    }
    ratingDistribution.forEach((item)=>{
      distribution[item._id]= item.count;
    });
    const totalPages = Math.ceil(totalReviews/limit);
    return {
      reviews,
      pagination:{
        CurrentPage:page,
        totalPages,
        totalReviews,
        limit ,
        hasNextPage:page<totalPages,
        hasPrevPage:page>1
      },
      stats:{
        averagerating:ratingStats[0]?.averageRating || 0,
        totalReviews:ratingStats[0]?.totalReviews || 0,
        ratingDistribution:distribution,
      },
    }
  }
public async deleteReview(
  reviewId: string,
  userId: string,
  role: UserRole,
) {
  if (!this.isValidObjectId(reviewId)) {
    throw new BadRequestException('Invalid ReviewId format');
  }

  const existingReview = await this.reviewModel.findById(reviewId);

  if (!existingReview) {
    throw new NotFoundException('No Review found to delete');
  }

  if (
    role !== UserRole.ADMIN &&
    existingReview.userId.toString() !== userId
  ) {
    throw new ForbiddenException(
      'You can only delete your own reviews',
    );
  }

  await this.reviewModel.findByIdAndDelete(reviewId);

  const imagePublicIds = (existingReview.images || [])
    .map((image) => image.public_id)
    .filter((publicId): publicId is string => Boolean(publicId));

  if (imagePublicIds.length > 0) {
    await this.cloudinaryService.deleteMultipleImages(imagePublicIds);
  }
}



  private isValidObjectId(id: string): boolean {
    return /^[0-9a-fA-f]{24}$/.test(id);
  }
}
