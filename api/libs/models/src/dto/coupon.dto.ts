import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { CouponDiscountType } from '../schema/coupon.schema';

export class CreateCouponDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  code!: string;

  @IsEnum(CouponDiscountType)
  discountType!: CouponDiscountType;

  @IsNumber()
  @Min(0.01)
  discountValue!: number;

  @IsNumber()
  @IsOptional()
  @Min(0)
  minimumOrderAmount?: number;

  @IsNumber()
  @IsOptional()
  @Min(0.01)
  maximumDiscount?: number;

  @IsInt()
  @IsOptional()
  @Min(1)
  usageLimit?: number;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @IsDateString()
  @IsOptional()
  startsAt?: string;

  @IsDateString()
  @IsOptional()
  expiresAt?: string;
}

export class UpdateCouponDto {
  @IsString()
  @IsOptional()
  @IsNotEmpty()
  @MaxLength(32)
  code?: string;

  @IsEnum(CouponDiscountType)
  @IsOptional()
  discountType?: CouponDiscountType;

  @IsNumber()
  @IsOptional()
  @Min(0.01)
  discountValue?: number;

  @IsNumber()
  @IsOptional()
  @Min(0)
  minimumOrderAmount?: number;

  @IsNumber()
  @IsOptional()
  @Min(0.01)
  maximumDiscount?: number;

  @IsInt()
  @IsOptional()
  @Min(1)
  usageLimit?: number | null;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;

  @IsDateString()
  @IsOptional()
  startsAt?: string;

  @IsDateString()
  @IsOptional()
  expiresAt?: string | null;
}

export class ValidateCouponDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  code!: string;

  @IsNumber()
  @Min(0.01)
  subtotal!: number;

  @IsString()
  @IsOptional()
  state?: string;
}
