import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { CloudinaryService } from '@poster-parlor-api/inventory';
import {
  CreateReviewDto,
  Review,
  ReviewDocument,
  ReviewImage,
  UpdateReviewDto,
  UserRole
} from '@poster-parlor-api/models';
import { FileStructure } from '@poster-parlor-api/shared';
import { BadRequestException, NotFoundException, ValidationException } from '@poster-parlor-api/utils';
import { UploadApiErrorResponse, UploadApiResponse } from 'cloudinary';
import { Model } from 'mongoose';
@Injectable()
export class ReviewService {
  constructor(
    private readonly cloudinaryService: CloudinaryService,
    @InjectModel(Review.name)
    private readonly reviewModel: Model<ReviewDocument>,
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
    const existingReview = await this.reviewModel.findOne({
      userId: userId,
      posterId: posterId,
    });
    if (existingReview) {
      throw new ConflictException(
        'you have already reviewed this poster.you can submit one review per poster',
      );
    }
    let uploadResult:UploadApiResponse[]=[];
    try{
if(images && images.length>0){
    uploadResult= await this.cloudinaryService.uploadMultipleImages(images);
}
const imageUploadResults: ReviewImage[] = uploadResult.map((result) => ({
  url: result.secure_url,
  public_id: result.public_id,
  format: result.format,
  width: result.width,
  height: result.height,
}));
const newReview= new this.reviewModel({
      ...reviewDetails,
    userId, 
    posterId,
    images:imageUploadResults,

});
 return await newReview.save();
    }
    catch (error) {
     if(uploadResult.length>0){
        await this.cloudinaryService.deleteMultipleImages(
            uploadResult.map((res)=>res.public_id
        ));
     }
    }
  }
public async updateReview(reviewId:string, role:UserRole,
    reviewDetails:UpdateReviewDto, userId:string,images:FileStructure[]){
   if(!userId || !reviewId){
    throw new NotFoundException('userId and reviewId are required to create a review')
   }
    if(!this.isValidObjectId(userId) || !this.isValidObjectId(reviewId)){
    throw new NotFoundException('userId and reviewId format ')
   }
   const existingReview = await this.reviewModel.findById(reviewId);
   if(!existingReview){
throw new NotFoundException('Review Not Found');
   }
   if(role !== UserRole.ADMIN && existingReview.userId.toString()!==userId){
    throw new ForbiddenException('you can only update your own reviews');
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
            uploadResult = await this.cloudinaryService.uploadMultipleImages(images);

            finalImages = uploadResult.map((res) => ({
                url: res.secure_url,
                public_id: res.public_id,
                format: res.format,
                width: res.width,
                height: res.height
            }));
        }
        if(imagesToDeleteFromCloud.length>0){
            await this.cloudinaryService.deleteMultipleImages(imagesToDeleteFromCloud);
        }
    }
    else{
      finalImages= [...existingImage];
      if(reviewDetails.imagesToDelete && reviewDetails.imagesToDelete.length>0){
        const publicIdToDelete= reviewDetails.imagesToDelete;
        finalImages = finalImages.filter((img)=> !publicIdToDelete.includes(img.public_id));

      }
      if(images && images.length>0){
        uploadResult= await this.cloudinaryService.uploadMultipleImages(images);
        const newReviewImages:ReviewImage[]=uploadResult.map((res)=>(
            {
                url:res.secure_url,
                public_id:res.public_id,
                format:res.format,
                width:res.width,
                height:res.height,
            }
        ));
        finalImages = [...finalImages,...newReviewImages];
      }
      if(imagesToDeleteFromCloud.length>0){
await this.cloudinaryService.deleteMultipleImages(imagesToDeleteFromCloud);
      }

    }
          if(finalImages.length>5){
throw new ValidationException('max 5 images are allowed preview');
      }
      const {...reviewFields}= reviewDetails;
      const updateReview:Partial<Review>={
        ...reviewFields,
        images:finalImages,
      };
      const updateData= await this.reviewModel.findByIdAndUpdate(reviewId,
        updateReview,
        {new:true}
      );
      return updateData;
}
catch(error){
    if(uploadResult.length>0){
        const uploadPublicId= uploadResult.map((img)=>img.public_id);
        await this.cloudinaryService.deleteMultipleImages(uploadPublicId);
    }
}
  
}
private isValidObjectId(id: string): boolean {
    return /^[0-9a-fA-f]{24}$/.test(id);
  }
}

