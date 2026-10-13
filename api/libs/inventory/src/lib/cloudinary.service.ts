import { Injectable } from '@nestjs/common';
import { AppConfigService } from '@poster-parlor-api/config';
import { FileStructure } from '@poster-parlor-api/shared';
import {
  DeleteApiResponse,
  UploadApiResponse,
  v2 as Cloudinary,
} from 'cloudinary';
import { CustomHttpException } from '@poster-parlor-api/utils';
import { Readable } from 'node:stream';

@Injectable()
export class CloudinaryService {
  constructor(private readonly cloudConfig: AppConfigService) {
    Cloudinary.config({
      cloud_name: this.cloudConfig.cloudinaryConfig.cloudinaryName,
      api_key: this.cloudConfig.cloudinaryConfig.cloudinaryApiKey,
      api_secret: this.cloudConfig.cloudinaryConfig.cloudinaryApiSecret,
    });
  }

  async uploadImage(file: FileStructure): Promise<UploadApiResponse> {
    try {
      const result = await new Promise<UploadApiResponse>((resolve, reject) => {
        const uploadStream = Cloudinary.uploader.upload_stream(
          { folder: 'posters', resource_type: 'image' },
          (error, res) => {
            if (error) {
              return reject(error);
            }
            resolve(res as UploadApiResponse);
          },
        );

        const readable = this.bufferToReadable(file.buffer);
        readable.pipe(uploadStream);
      });

      if (!result || !result.secure_url || !result.public_id) {
        throw new CustomHttpException('Cloudinary upload failed: no URL returned');
      }

      return result;
    } catch (error) {
      throw new CustomHttpException(
        'Failed to upload image to Cloudinary',
        500,
        'CLOUDINARY_UPLOAD_ERROR',
        error,
      );
    }
  }
//helper function 
   bufferToReadable(buffer: Buffer): Readable {
    const stream = new Readable();
    stream.push(buffer);
    stream.push(null);
    return stream;
  }

  async deleteImage(publicId: string): Promise<DeleteApiResponse> {
    try {
      const result = await Cloudinary.uploader.destroy(publicId, {
        resource_type: 'image',
      });

      if (result.result !== 'ok' && result.result !== 'notfound') {
        throw new CustomHttpException(
          `Cloudinary delete image service failed: ${result.result}`,
        );
      }

      return result;
    } catch (err) {
      throw new CustomHttpException(
        'Failed to delete image from Cloudinary',
        500,
        'CLOUDINARY_ERROR',
        err,
      );
    }
  }
  async uploadMultipleImages(files: FileStructure[]): Promise<UploadApiResponse[]> {
    if (!files || files.length === 0) {
      throw new CustomHttpException('No files provided for upload', 400);
    }

    try {
      const uploadPromises = files.map((file: FileStructure) =>
        this.uploadImage(file),
      );
      return await Promise.all(uploadPromises);
    } catch (error) {
      throw new CustomHttpException(
        'Failed to upload multiple images',
        500,
        'CLOUDINARY_ERROR',
        error,
      );
    }
  }

  async deleteMultipleImages(publicIds: string[]): Promise<void> {
    try {
      const deletePromises = publicIds.map((id) => this.deleteImage(id));
      await Promise.all(deletePromises);
    } catch (err) {
      throw new CustomHttpException(
        'Failed to delete multiple images from Cloudinary',
        500,
        'CLOUDINARY_ERROR',
        err,
      );
    }
  }
}