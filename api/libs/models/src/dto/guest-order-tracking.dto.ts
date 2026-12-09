import { IsEmail, IsMongoId, Matches } from 'class-validator';

export class RequestGuestOrderTrackingOtpDto {
  @IsMongoId()
  orderId!: string;

  @IsEmail()
  email!: string;
}

export class VerifyGuestOrderTrackingOtpDto extends RequestGuestOrderTrackingOtpDto {
  @Matches(/^\d{6}$/)
  code!: string;
}
