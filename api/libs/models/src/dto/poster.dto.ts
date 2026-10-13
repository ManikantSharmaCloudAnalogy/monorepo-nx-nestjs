import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CreatePosterDto {
  @IsString()
  @IsNotEmpty()
  title!: string;

  @IsString()
  @IsNotEmpty()
  imageUrl!: string;

  @IsString()
  @IsOptional()
  description?: string;
}

export class AddPosterDto extends CreatePosterDto {
  stock!: number;
  length!: number;
  price!: number;
}

export class UpdatePosterDto {
  @IsString()
  @IsOptional()
  title?: string;

  @IsString()
  @IsOptional()
  imageUrl?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsOptional()
  stock?: number;

  @IsOptional()
  price?: number;

  @IsOptional()
  imagesToDelete?: string[];

  @IsOptional()
  imageToDelete?: string[];

  @IsOptional()
  imageAction?: string;
}
