import { BadRequestException, Injectable } from '@nestjs/common';
import { CloudinaryService } from './cloudinary.service';
import { InjectModel } from '@nestjs/mongoose';
import { AddPosterDto, Poster, PosterDocument } from '@poster-parlor-api/models';
import { Model } from 'mongoose';
import { FileStructure, PosterFilter, PosterImage } from '@poster-parlor-api/shared';
import { UploadApiResponse } from 'cloudinary';
import { CustomHttpException } from '@poster-parlor-api/utils';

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

      const imageResult: PosterImage[] = uploadResults.map((res) => ({
        url: res.secure_url,
        public_id: res.public_id,
        format: res.format,
        width: res.width,
        height: res.height,
      }));

      const newInventoryItem = {
        ...itemDetails,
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

    const [items, total] = await Promise.all([
      this.posterModel
        .find(query)
        .skip(skip)
        .limit(limit)
        .sort({ createdAt: -1 })
        .exec(),
      this.posterModel.countDocuments(query),
    ]);

    return {
      data: items,
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    };
  }

  private buildQuery(filter: PosterFilter): Record<string, any> {
    const query: Record<string, any> = {};

    if (filter.isAvailable !== undefined) {
      query['isAvailable'] = filter.isAvailable;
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
}