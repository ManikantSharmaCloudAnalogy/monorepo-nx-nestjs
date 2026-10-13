import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsMongoId,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export class ReviewImageDto {
  @IsString()
  @IsNotEmpty()
  url!: string;

  @IsString()
  @IsNotEmpty()
  public_id!: string;

  @IsString()
  @IsOptional()
  format?: string;

  @IsNumber()
  @IsOptional()
  width?: number;

  @IsNumber()
  @IsOptional()
  height?: number;
}

export class CreateReviewDto {
  @IsMongoId()
  @IsNotEmpty()
  userId!: string;

  @IsMongoId()
  @IsNotEmpty()
  posterId!: string;

  @IsNumber()
  @IsNotEmpty()
  @Min(1)
  @Max(5)
  rating!: number;

  @IsString()
  @IsOptional()
  comment?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReviewImageDto)
  @IsOptional()
  images?: ReviewImageDto[];

  @IsBoolean()
  @IsOptional()
  isApproved?: boolean;
}

export class UpdateReviewDto {
  @IsMongoId()
  @IsOptional()
  userId?: string;

  @IsMongoId()
  @IsOptional()
  posterId?: string;

  @IsNumber()
  @IsOptional()
  @Min(1)
  @Max(5)
  rating?: number;

  @IsString()
  @IsOptional()
  comment?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReviewImageDto)
  @IsOptional()
  images?: ReviewImageDto[];

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  imagesToDelete?: string[];

  @IsIn(['replace'])
  @IsOptional()
  imageAction?: 'replace';

  @IsBoolean()
  @IsOptional()
  isApproved?: boolean;
}
