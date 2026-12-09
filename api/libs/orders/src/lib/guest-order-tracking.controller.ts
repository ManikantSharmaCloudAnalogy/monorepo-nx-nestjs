import {
  Body,
  Controller,
  Get,
  HttpException,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  Public,
} from '@poster-parlor-api/auth';
import {
  RequestGuestOrderTrackingOtpDto,
  VerifyGuestOrderTrackingOtpDto,
} from '@poster-parlor-api/models';
import { HttpResponse } from '@poster-parlor-api/utils';
import { OrderTrackingOtpService } from './order-tracking-otp.service';
import { OrderTrackingRateLimitService } from './order-tracking-rate-limit.service';
import { AppConfigService } from '@poster-parlor-api/config';

const TRACKING_COOKIE = 'orderTrackingGrant';
const TRACKING_COOKIE_PATH = '/api/orders/guest-tracking';
const RATE_LIMIT_WINDOW_MS = 15 * 60_000;
const REQUEST_LIMIT = 15;
const VERIFY_LIMIT = 30;

type RequestWithCookies = Request & {
  cookies?: Record<string, string>;
};

@Controller('orders/guest-tracking')
export class GuestOrderTrackingController {
  constructor(
    private readonly otpService: OrderTrackingOtpService,
    private readonly rateLimitService: OrderTrackingRateLimitService,
    private readonly config: AppConfigService,
  ) {}

  @Public()
  @Post('request-otp')
  @HttpCode(HttpStatus.OK)
  async requestOtp(
    @Req() request: Request,
    @Body() dto: RequestGuestOrderTrackingOtpDto,
  ) {
    await this.enforceRateLimit(request, 'request-otp', REQUEST_LIMIT);
    await this.otpService.requestOtp(dto.orderId, dto.email);
    return HttpResponse.success(
      { accepted: true },
      'If the order details match, a verification code will be sent.',
    );
  }

  @Public()
  @Post('verify-otp')
  @HttpCode(HttpStatus.OK)
  async verifyOtp(
    @Req() request: Request,
    @Body() dto: VerifyGuestOrderTrackingOtpDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    await this.enforceRateLimit(request, 'verify-otp', VERIFY_LIMIT);
    const grant = await this.otpService.verifyOtp(
      dto.orderId,
      dto.email,
      dto.code,
    );
    if (!grant) {
      throw new UnauthorizedException('Invalid or expired verification code');
    }

    response.cookie(TRACKING_COOKIE, grant, {
      httpOnly: true,
      secure: this.config.isProduction,
      sameSite: this.config.isProduction ? 'none' : 'lax',
      maxAge: 15 * 60_000,
      path: TRACKING_COOKIE_PATH,
    });

    return HttpResponse.success({ verified: true }, 'Verification successful');
  }

  @Public()
  @Get(':orderId')
  async getTracking(
    @Req() request: RequestWithCookies,
    @Res({ passthrough: true }) response: Response,
    @Param('orderId') orderId: string,
  ) {
    const grant = request.cookies?.[TRACKING_COOKIE];
    if (!grant) {
      throw new UnauthorizedException('Order verification is required');
    }

    const tracking = await this.otpService.getTracking(orderId, grant);
    if (!tracking) {
      response.clearCookie(TRACKING_COOKIE, {
        httpOnly: true,
        secure: this.config.isProduction,
        sameSite: this.config.isProduction ? 'none' : 'lax',
        path: TRACKING_COOKIE_PATH,
      });
      throw new UnauthorizedException('Order verification is required');
    }

    return HttpResponse.success(tracking, 'Order tracking fetched successfully');
  }

  private async enforceRateLimit(
    request: Request,
    action: 'request-otp' | 'verify-otp',
    limit: number,
  ): Promise<void> {
    const ipAddress = request.ip || request.socket.remoteAddress || 'unknown';
    const allowed = await this.rateLimitService.consume(
      ipAddress,
      action,
      limit,
      RATE_LIMIT_WINDOW_MS,
    );
    if (!allowed) {
      throw new HttpException(
        'Too many verification attempts. Please try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }
}
