import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

const trimString = () =>
  Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

export class SavedDeliveryAddressDto {
  @trimString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  label!: string;

  @trimString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  recipientName!: string;

  @trimString()
  @IsString()
  @Matches(/^\d{10}$/)
  phone!: string;

  @trimString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  addressLine1!: string;

  @trimString()
  @IsString()
  @IsOptional()
  @MaxLength(200)
  addressLine2?: string;

  @trimString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  city!: string;

  @trimString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  state!: string;

  @trimString()
  @IsString()
  @Matches(/^\d{6}$/)
  postalCode!: string;

  @trimString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  country!: string;

  @IsBoolean()
  @IsOptional()
  makeDefault?: boolean;
}
