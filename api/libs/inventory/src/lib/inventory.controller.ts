import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Query,
  UploadedFiles,
  UseInterceptors,
  Param,
  ParseIntPipe,
  Put,
  Delete
} from '@nestjs/common';
import { InventoryService } from './inventory.service';
import { Auth, Public } from '@poster-parlor-api/auth';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { AddPosterDto, UpdatePosterDto, UserRole } from '@poster-parlor-api/models';
import { FileStructure, PosterFilter } from '@poster-parlor-api/shared';
import { HttpResponse } from '@poster-parlor-api/utils';
function parseOptionalNumber(value?: string): number | undefined {
  if (value === undefined) {
    return undefined;
  }

  const parsedValue = Number(value);
  if (!Number.isFinite(parsedValue)) {
    throw new BadRequestException(`Invalid numeric query value: ${value}`);
  }

  return parsedValue;
}

@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}
  @Post()
  @Auth(UserRole.ADMIN)
  @UseInterceptors(FileFieldsInterceptor([{ name: 'images', maxCount: 5 }]))
  async createInventoryItem(
    @UploadedFiles() files: { images?: FileStructure[] },
    @Body() itemDetails: AddPosterDto,
  ) {
    const images = files.images || [];
    const poster = await this.inventoryService.addInventoryItem(
      images,
      itemDetails,
    );
    return poster;
  }
  @Get('featured')
  @Public()
  async featuredPosters() {
    const posters = await this.inventoryService.getFeaturedPosters(8);
    return posters;
  }
  @Get()
  @Public()
  async getAllInventory(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('isAvailable') isAvailable?: string,
    @Query('category') category?: string,
    @Query('tags') tags?: string | string[],
    @Query('title') title?: string,
    @Query('search') search?: string,
    @Query('dimensions') dimensions?: string,
    @Query('material') material?: string,
    @Query('minPrice') minPrice?: string,
    @Query('maxPrice') maxPrice?: string,
    @Query('minStock') minStock?: string,
    @Query('maxStock') maxStock?: string,
    @Query('sortBy') sortBy?: string,
    @Query('sortOrder') sortOrder?: string,
  ) {
    const filters: PosterFilter = {};
    if (isAvailable !== undefined) {
      if (isAvailable !== 'true' && isAvailable !== 'false') {
        throw new BadRequestException('isAvailable must be true or false');
      }
      filters.isAvailable = isAvailable === 'true';
    }

    if (category) filters.category = category;
    if (title) filters.title = title;
    if (dimensions) filters.dimensions = dimensions;
    if (material) filters.material = material;
    if (search) filters.search = search;

    if (tags) {
      filters.tags =
        typeof tags === 'string' && tags.includes(',')
          ? tags.split(',').map((t) => t.trim())
          : tags;
    }

    if (minPrice !== undefined) filters.minPrice = parseOptionalNumber(minPrice);
    if (maxPrice !== undefined) filters.maxPrice = parseOptionalNumber(maxPrice);
    if (minStock !== undefined) filters.minStock = parseOptionalNumber(minStock);
    if (maxStock !== undefined) filters.maxStock = parseOptionalNumber(maxStock);

    if (sortBy) filters.sortBy = sortBy as PosterFilter['sortBy'];
    if (sortOrder) filters.sortOrder = sortOrder as PosterFilter['sortOrder'];
    const result = await this.inventoryService.getAllInventoryItem(
        page ? parseInt(page,10):1,
        limit ? parseInt(limit,10) :10,
        filters
    );
    return result;
  }
  @Get('search')
  @Public()
  async searchInventory(@Query('q') query:string,@Query('limit',ParseIntPipe) limit=20){
    const items= await this.inventoryService.searchInventoryItems(query,limit);
    return items;
  }

  @Get(':id')
  @Public()
  async getInventoryItemById(@Param('id') id:string){
    const Poster= await this.inventoryService.getInventoryItemById(id);
    return Poster;
  }

  @Put(':id')
  @Auth(UserRole.ADMIN)
  @UseInterceptors(FileFieldsInterceptor([{ name: 'images', maxCount: 10 }]))
  async updateInventory(@Param('id') id:string,@UploadedFiles() files:{images?:FileStructure[]},
@Body() updateDetails:UpdatePosterDto
){
    const newImages = files.images || [];
    const updatedPoster= await this.inventoryService.updateInventoryItem(
        id,
        newImages,
        updateDetails
    );
    return updatedPoster;
}
  @Delete(':id/hard')
    @Auth(UserRole.ADMIN)
    async deleteInventoryItem(@Param('id') id:string){
await  this.inventoryService.deleteInventoryItem(id);
return HttpResponse.deleted(undefined, 'Inventory Item Deleted Successfully');
    }
 
    @Get('/category/list')
    @Public()
    async getAllFilter(){
        const filters= await this.inventoryService.getFilters();
        return filters;
    }
}
