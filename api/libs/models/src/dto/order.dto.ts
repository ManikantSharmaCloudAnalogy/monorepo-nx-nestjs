import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsInt,
  IsIn,
  IsNumber,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  IsPhoneNumber,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { OrderStatus, ReturnRequestType } from '../schema/order.schema';

export class ShippingAddressDto {
  @IsString()
  @IsNotEmpty()
  addressLine1!: string;

  @IsString()
  @IsOptional()
  addressLine2?: string;

  @IsString()
  @IsNotEmpty()
  city!: string;

  @IsString()
  @IsNotEmpty()
  state!: string;

  @IsString()
  @IsNotEmpty()
  postalCode!: string;

  @IsString()
  @IsNotEmpty()
  country!: string;
}

export class PaymentDetailsDto {
  @IsString()
  @IsIn(['COD', 'ONLINE'])
  @IsNotEmpty()
  method!: string;

  @IsString()
  @IsOptional()
  transactionId?: string;

  @IsNumber()
  @IsNotEmpty()
  @Min(0)
  amount!: number;

  @IsString()
  @IsNotEmpty()
  currency!: string;
}

export class CustomerInfoDto {
  @IsMongoId()
  @IsOptional()
  userId?: string;

  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsEmail()
  @IsNotEmpty()
  email!: string;

  @IsPhoneNumber('IN')
  @IsOptional()
  phone?: string;
}

export class OrderItemDto {
  @IsMongoId()
  @IsNotEmpty()
  posterId!: string;

  @IsNumber()
  @IsNotEmpty()
  @Min(1)
  quantity!: number;

  @IsNumber()
  @IsNotEmpty()
  @Min(0)
  price!: number;
}

export class CreateOrderDto {
  @IsMongoId()
  @IsOptional()
  userId?: string;

  @ValidateNested()
  @Type(() => CustomerInfoDto)
  @IsNotEmpty()
  customer!: CustomerInfoDto;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OrderItemDto)
  @IsNotEmpty()
  items!: OrderItemDto[];

  @ValidateNested()
  @Type(() => ShippingAddressDto)
  @IsNotEmpty()
  shippingAddress!: ShippingAddressDto;

  @ValidateNested()
  @Type(() => PaymentDetailsDto)
  @IsNotEmpty()
  paymentDetails!: PaymentDetailsDto;

  @IsString()
  @IsOptional()
  notes?: string;

  @IsNumber()
  @IsOptional()
  @Min(0)
  shippingCost?: number;

  @IsNumber()
  @IsOptional()
  @Min(0)
  taxAmount?: number;

  @IsNumber()
  @IsOptional()
  @Min(0)
  totalPrice?: number;

  @IsString()
  @IsOptional()
  @MaxLength(32)
  couponCode?: string;

}

export class CreateReturnRequestDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  message!: string;

  @IsIn(Object.values(ReturnRequestType))
  @IsOptional()
  type?: ReturnRequestType;

  @IsMongoId()
  @IsOptional()
  sourcePosterId?: string;

  @IsNumber()
  @IsInt()
  @Min(1)
  @IsOptional()
  quantity?: number;

  @IsMongoId()
  @IsOptional()
  replacementPosterId?: string;
}

export class UpdateOrderTrackingDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(300)
  message!: string;

  @IsString()
  @IsOptional()
  @MaxLength(160)
  location?: string;

  @IsNumber()
  @IsOptional()
  @Min(-90)
  @Max(90)
  latitude?: number;

  @IsNumber()
  @IsOptional()
  @Min(-180)
  @Max(180)
  longitude?: number;
}

export class OrderMilestoneTrackingDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  location!: string;

  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude!: number;

  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude!: number;
}

export class MarkOrderDeliveredDto extends OrderMilestoneTrackingDto {
  @IsBoolean()
  @IsOptional()
  codPaymentReceived?: boolean;
}

export enum ReturnRequestDecision {
  ACCEPT = 'ACCEPT',
  REJECT = 'REJECT',
}

export class ResolveReturnRequestDto {
  @IsIn(Object.values(ReturnRequestDecision))
  decision!: ReturnRequestDecision;

  @IsString()
  @IsOptional()
  @MaxLength(500)
  reason?: string;
}

export class InitiatePaymentDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OrderItemDto)
  items!: OrderItemDto[];

  @IsNumber()
  @Min(1)
  totalPrice!: number;

  @ValidateNested()
  @Type(() => ShippingAddressDto)
  @IsNotEmpty()
  shippingAddress!: ShippingAddressDto;

  @ValidateNested()
  @Type(() => CustomerInfoDto)
  @IsNotEmpty()
  customer!: CustomerInfoDto;

  @IsString()
  @IsOptional()
  @MaxLength(500)
  notes?: string;

  @IsString()
  @IsOptional()
  @MaxLength(32)
  couponCode?: string;
}

export class VerifyPaymentAndCreateOrderDto {
  @IsString()
  @IsNotEmpty()
  razorpay_order_id!: string;

  @IsString()
  @IsNotEmpty()
  razorpay_payment_id!: string;

  @IsString()
  @IsNotEmpty()
  razorpay_signature!: string;

  @ValidateNested()
  @Type(() => CustomerInfoDto)
  @IsNotEmpty()
  customer!: CustomerInfoDto;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OrderItemDto)
  items!: OrderItemDto[];

  @ValidateNested()
  @Type(() => ShippingAddressDto)
  @IsNotEmpty()
  shippingAddress!: ShippingAddressDto;

  @IsNumber()
  @Min(1)
  totalPrice!: number;

  @IsNumber()
  @IsOptional()
  @Min(0)
  shippingCost?: number;

  @IsNumber()
  @IsOptional()
  @Min(0)
  taxAmount?: number;

  @IsString()
  @IsOptional()
  notes?: string;

  @IsString()
  @IsOptional()
  @MaxLength(32)
  couponCode?: string;
}

export class UpdateOrderDto {
  @ValidateNested()
  @Type(() => CustomerInfoDto)
  @IsOptional()
  customer?: CustomerInfoDto;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OrderItemDto)
  @IsOptional()
  items?: OrderItemDto[];

  @ValidateNested()
  @Type(() => ShippingAddressDto)
  @IsOptional()
  shippingAddress?: ShippingAddressDto;

  @ValidateNested()
  @Type(() => PaymentDetailsDto)
  @IsOptional()
  paymentDetails?: PaymentDetailsDto;

  @IsString()
  @IsOptional()
  notes?: string;

  @IsNumber()
  @IsOptional()
  @Min(0)
  shippingCost?: number;

  @IsNumber()
  @IsOptional()
  @Min(0)
  taxAmount?: number;

  @IsNumber()
  @IsOptional()
  @Min(0)
  totalPrice?: number;

  @IsIn([OrderStatus.PENDING, OrderStatus.PROCESSING, OrderStatus.SHIPPED, OrderStatus.DELIVERED, OrderStatus.CANCELLED])
  @IsOptional()
  status?: OrderStatus;
}

export class OrderFilterDto {
  @IsOptional()
  @IsMongoId()
  userId?: string;

  @IsOptional()
  @IsIn([OrderStatus.PENDING, OrderStatus.PROCESSING, OrderStatus.SHIPPED, OrderStatus.DELIVERED, OrderStatus.CANCELLED])
  status?: OrderStatus;

  @IsOptional()
  @IsNumber()
  page?: number;

  @IsOptional()
  @IsNumber()
  limit?: number;
}
