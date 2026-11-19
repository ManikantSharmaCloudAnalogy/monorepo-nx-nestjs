import { BadRequestException, Injectable } from '@nestjs/common';
import { CloudinaryService } from './cloudinary.service';
import { InjectModel } from '@nestjs/mongoose';
import { AddPosterDto, Poster, PosterDocument, UpdatePosterDto } from '@poster-parlor-api/models';
import { Model } from 'mongoose';
import type { isValidObjectId, QueryFilter } from 'mongoose';
import { FileStructure, FilterResponse, PosterFilter, PosterImage } from '@poster-parlor-api/shared';
import { UploadApiResponse } from 'cloudinary';
import { CustomHttpException, NotFoundException, ValidationException } from '@poster-parlor-api/utils';

@Injectable()
export class InventoryService {
  constructor(
    private readonly cloudinaryService: CloudinaryService,
    @InjectModel(Poster.name)
    private readonly posterModel: Model<PosterDocument>,
  ) {}

  async addInventoryItem(images: FileStructure[], itemDetails: AddPosterDto) {
    if (itemDetails.stock < 0) {
      throw new BadRequestException('Stock cannot be negative');
    }

    if (!images || images.length === 0) {
      throw new BadRequestException('At least one image is required');
    }

    if (!itemDetails.title || itemDetails.title.trim().length === 0) {
      throw new BadRequestException('Title cannot be empty');
    }

    if (itemDetails.price < 0) {
      throw new BadRequestException('Price cannot be negative');
    }

    let uploadResults: UploadApiResponse[] = [];

    try {
      uploadResults = await this.cloudinaryService.uploadMultipleImages(images);

      const imageResult: PosterImage[] = uploadResults.map((res, index) => ({
        url: res.secure_url,
        public_id: res.public_id,
        originalFilename: images[index].originalname,
        format: res.format,
        width: res.width,
        height: res.height,
      }));

      const newInventoryItem = {
        ...itemDetails,
        imageUrl: imageResult[0]?.url ?? '',
        images: imageResult,
      };

      const createInventoryItem = new this.posterModel(newInventoryItem);
      return await createInventoryItem.save();
    } catch (error) {
      if (uploadResults.length > 0) {
        const publicIds = uploadResults.map((res) => res.public_id);
        await this.cloudinaryService.deleteMultipleImages(publicIds);
      }

      throw new CustomHttpException(
        'Error in adding inventory item',
        500,
        'INVENTORY_ERROR',
        error,
      );
    }
  }

  async getAllInventoryItem(
    page = 1,
    limit = 10,
    filter: PosterFilter = {},
  ) {
    if (page < 1 || limit < 1) {
      throw new BadRequestException('Page and limit must be positive numbers');
    }

    if (limit > 100) {
      throw new BadRequestException('Limit cannot exceed 100');
    }

    if (
      filter.minPrice !== undefined &&
      filter.maxPrice !== undefined &&
      filter.minPrice > filter.maxPrice
    ) {
      throw new BadRequestException(
        'Minimum price cannot be greater than maximum price',
      );
    }

    if (
      filter.minStock !== undefined &&
      filter.maxStock !== undefined &&
      filter.minStock > filter.maxStock
    ) {
      throw new BadRequestException(
        'Minimum stock cannot be greater than maximum stock',
      );
    }
    const skip = (page - 1) * limit;
    const query = this.buildQuery(filter);
    const sort = this.buildSort(filter);

    const [poster, total] = await Promise.all([
      this.posterModel
        .find(query)
        .skip(skip)
        .limit(limit)
        .sort(sort)
        .exec(),
      this.posterModel.countDocuments(query),
    ]);

    return {
      poster,
     pagination:{
      page,limit,total,
      pages:Math.ceil(total/limit),
      hasNext:page<Math.ceil(total/limit),
      hasPrev:page>1,
     }
     ,
     filter:filter
    };
  }
  async getInventoryItemById(id:string){
    if(!id || !this.isValidObjectId(id)) {
      throw new BadRequestException('invalid posteer id format ');
    }
    const poster = await this.posterModel.findById(id).lean().exec();
    if(!poster){
      throw new NotFoundException('inventory item not found',{itemId:id});
    }
    return poster;
  }
  async searchInventoryItems(searchTerm:string, limit=20){
    const term = searchTerm?.trim();
    if (!term) {
      return [];
    }

    const safeSearchTerm = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const query: QueryFilter<PosterDocument> = {
      $or: [
        { title: new RegExp(safeSearchTerm, 'i') },
        { description: new RegExp(safeSearchTerm, 'i') },
        { tags: new RegExp(safeSearchTerm, 'i') },
      ],
    };

    const items = await this.posterModel.find(query).limit(limit).lean().exec();
    return items;
  }
  async updateInventoryItem(id:string,newImages:FileStructure[],updatedDetails:UpdatePosterDto){
     const existingPoster = (await this.posterModel.findById(id)) as (PosterDocument & { images?: PosterImage[] }) | null;

    if (!existingPoster) {
      throw new NotFoundException('inventory item not found', { itemId: id });
    }

    if (updatedDetails.stock !== undefined && updatedDetails.stock < 0) {
      throw new BadRequestException('Stock cannot be negative');
    }
    if (updatedDetails.title!== undefined && updatedDetails.title.trim().length===0) {
      throw new BadRequestException('titile cannot be empty');
    }
    if (updatedDetails.price !== undefined && updatedDetails.price < 0) {
      throw new BadRequestException('Price cannot be negative');
    }

    let uploadedImages: UploadApiResponse[] = [];
    let updateSaved = false;

    try {
      const existingImages = existingPoster.images ?? [];
      let finalImages = [...existingImages];
      const removedImageIds: string[] = [];

      const hasImageUpdates =
        newImages.length > 0 ||
        (updatedDetails.imagesToDelete &&
          updatedDetails.imagesToDelete.length > 0) ||
        updatedDetails.imageAction === 'replace';

      if (hasImageUpdates) {
        if (
          updatedDetails.imagesToDelete &&
          updatedDetails.imagesToDelete.length > 0
        ) {
       const    imagesToDelete = updatedDetails.imagesToDelete;
          removedImageIds.push(
            ...finalImages
              .filter((image) => imagesToDelete.includes(image.public_id))
              .map((image) => image.public_id),
          );
      finalImages = finalImages.filter(
        (img) => !imagesToDelete.includes(img.public_id),
      );
    }
      //hgandle new image upload 
      if(newImages.length>0){
      uploadedImages = await this.cloudinaryService.uploadMultipleImages(newImages);
       const newImageObject:PosterImage[]=uploadedImages.map((res, index)=>({
          url:res.secure_url,
          public_id:res.public_id,
          originalFilename:newImages[index].originalname,
          format:res.format,
          width:res.width,
          height:res.height,
        }));
        if(updatedDetails.imageAction==='replace'){
          removedImageIds.push(...finalImages.map((img)=>img.public_id));
          finalImages = newImageObject;
        }
        else{
          finalImages=[...finalImages,...newImageObject]
        }
       
        if(finalImages.length===0){
          throw new ValidationException('at least one image is required');
        }

      }
    }
    const {...posterField} = updatedDetails;
    delete posterField.imageAction;
    delete posterField.imagesToDelete;
    const updatedData:Partial<Poster>={...posterField};
    if(hasImageUpdates){
      if(finalImages.length===0){
        throw new ValidationException('At least one image is required');
      }
      updatedData.images= finalImages;
      updatedData.imageUrl=finalImages[0].url;
    }
    const updatePoster = await this.posterModel.findByIdAndUpdate(id,updatedData, { returnDocument: 'after', runValidators: true });
    if(!updatePoster){
      throw new NotFoundException('inventory item not found', { itemId: id });
    }
    updateSaved = true;
    const uniqueRemovedIds=[...new Set(removedImageIds.filter(Boolean))];
    if(uniqueRemovedIds.length>0){
      await Promise.allSettled([this.cloudinaryService.deleteMultipleImages(uniqueRemovedIds)]);
    }
    return updatePoster;
   } catch (error) {
      if(!updateSaved && uploadedImages.length>0){
        await this.cloudinaryService.deleteMultipleImages(uploadedImages.map((img)=>img.public_id));
      }
      throw new CustomHttpException('failed to update poster details',500,'INVENTORY_ERROR',error);
    }
  }


//Get All Category
async getFilters():Promise<FilterResponse>{
  const [categories,materials,dimensions]= await Promise.all([
    this.posterModel.distinct('category').exec(),
    this.posterModel.distinct('material').exec(),
    this.posterModel.distinct('dimensions').exec(),
  ]) as [string[], string[], string[]];
  return {
    categories,
    materials,
    dimensions,
  };
}

async getFeaturedPosters(limit=8):Promise<Poster[]>{
  const featuredPosters= await this.posterModel.find({isAvailable:true}).sort({createdAt:1}).limit(limit).lean().exec();
  return featuredPosters;
}
async deleteInventoryItem(id:string):Promise<void>{
  if(!id || !this.isValidObjectId(id)){
throw new BadRequestException('invalid poster id ');
}
const itemToDelete= await this.posterModel.findById(id).exec();
if(!itemToDelete){
  throw new NotFoundException('poster not found', {itemId:id});
}
const itemImages=itemToDelete.images.map((img)=>img.public_id);
if(itemImages.length>0){
await this.cloudinaryService.deleteMultipleImages(itemImages);
}

await this.posterModel.findByIdAndDelete(id).exec();
}




  private buildQuery(filter: PosterFilter): Record<string, any> {
    const query: Record<string, any> = {};

    if (filter.isAvailable !== undefined) {
      query['isAvailable'] = filter.isAvailable ? { $ne: false } : false;
    }

    if (filter.category) {
      query['category'] = new RegExp(filter.category, 'i');
    }

    if (filter.tags) {
      if (Array.isArray(filter.tags)) {
        query['tags'] = {
          $in: filter.tags.map((tag) => new RegExp(tag, 'i')),
        };
      } else {
        query['tags'] = new RegExp(filter.tags, 'i');
      }
    }

    if (filter.title) {
      query['title'] = new RegExp(filter.title, 'i');
    }

    if (filter.dimensions) {
      query['dimensions'] = new RegExp(filter.dimensions, 'i');
    }

    if (filter.material) {
      query['material'] = new RegExp(filter.material, 'i');
    }

    if (filter.minPrice !== undefined || filter.maxPrice !== undefined) {
      query['price'] = {};

      if (filter.minPrice !== undefined) {
        query['price'].$gte = filter.minPrice;
      }

      if (filter.maxPrice !== undefined) {
        query['price'].$lte = filter.maxPrice;
      }
    }

    if (filter.minStock !== undefined || filter.maxStock !== undefined) {
      query['stock'] = {};

      if (filter.minStock !== undefined) {
        query['stock'].$gte = filter.minStock;
      }

      if (filter.maxStock !== undefined) {
        query['stock'].$lte = filter.maxStock;
      }
    }
    if (filter.search) {
      query['$or'] = [
        { title: new RegExp(filter.search, 'i') },
        { description: new RegExp(filter.search, 'i') },
        { tags: new RegExp(filter.search, 'i') },
      ];
    }
    return query;
  }

  private buildSort(filter: PosterFilter): QueryFilter<PosterDocument> {
    const sortOrder = filter.sortOrder === 'asc' ? 1 : -1;

    switch (filter.sortBy) {
      case 'price':
        return { price: sortOrder } as QueryFilter<PosterDocument>;
      case 'stock':
        return { stock: sortOrder } as QueryFilter<PosterDocument>;
      case 'createdAt':
        return { createdAt: sortOrder } as QueryFilter<PosterDocument>;
      default:
        return { createdAt: -1 } as QueryFilter<PosterDocument>;
    }
  }
  private isValidObjectId(id:string):boolean{
    return /^[0-9a-fA-f]{24}$/.test(id);
  }
}