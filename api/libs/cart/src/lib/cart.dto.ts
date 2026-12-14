import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsBoolean,
  IsArray,
  IsInt,
  IsMongoId,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { MAX_CART_ITEMS } from './cart.constants';

export class CartItemDto {
  @IsMongoId()
  posterId!: string;

  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  quantity!: number;
}

export class SaveCartDto {
  @IsArray()
  @ArrayMaxSize(MAX_CART_ITEMS)
  @ValidateNested({ each: true })
  @Type(() => CartItemDto)
  items!: CartItemDto[];
}

export class CartReminderPreferenceDto {
  @IsBoolean()
  enabled!: boolean;
}
