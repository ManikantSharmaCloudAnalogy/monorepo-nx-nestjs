jest.mock('@poster-parlor-api/auth', () => ({
  Public: () => () => undefined,
}));
jest.mock('@poster-parlor-api/config', () => ({
  AppConfigService: class AppConfigService {},
}));
jest.mock('@poster-parlor-api/utils', () => ({
  HttpResponse: {
    success: (data: unknown, message: string) => ({ data, message }),
  },
}));

import { UnauthorizedException } from '@nestjs/common';
import { GuestOrderTrackingController } from './guest-order-tracking.controller';

describe('GuestOrderTrackingController', () => {
  const otpService = {
    requestOtp: jest.fn(),
    verifyOtp: jest.fn(),
    getTracking: jest.fn(),
  };
  const rateLimitService = { consume: jest.fn() };
  const config = { isProduction: false };
  const controller = new GuestOrderTrackingController(
    otpService as never,
    rateLimitService as never,
    config as never,
  );
  const request = {
    ip: '192.0.2.10',
    socket: { remoteAddress: '192.0.2.10' },
    cookies: {},
  };

  beforeEach(() => {
    jest.clearAllMocks();
    rateLimitService.consume.mockResolvedValue(true);
  });

  it('uses a generic response after an OTP request, regardless of order match', async () => {
    otpService.requestOtp.mockResolvedValue(undefined);

    const response = await controller.requestOtp(request as never, {
      orderId: '507f1f77bcf86cd799439011',
      email: 'buyer@example.com',
    });

    expect(rateLimitService.consume).toHaveBeenCalledWith(
      '192.0.2.10',
      'request-otp',
      15,
      15 * 60_000,
    );
    expect(response).toEqual(
      expect.objectContaining({
        message: 'If the order details match, a verification code will be sent.',
        data: { accepted: true },
      }),
    );
  });

  it('sets an HTTP-only, order-tracking-scoped cookie after verification', async () => {
    otpService.verifyOtp.mockResolvedValue('random-grant-token');
    const response = { cookie: jest.fn() };

    await controller.verifyOtp(
      request as never,
      {
        orderId: '507f1f77bcf86cd799439011',
        email: 'buyer@example.com',
        code: '123456',
      },
      response as never,
    );

    expect(response.cookie).toHaveBeenCalledWith(
      'orderTrackingGrant',
      'random-grant-token',
      expect.objectContaining({
        httpOnly: true,
        secure: false,
        sameSite: 'lax',
        maxAge: 15 * 60_000,
        path: '/api/orders/guest-tracking',
      }),
    );
  });

  it('uses a secure cross-site grant cookie in production', async () => {
    otpService.verifyOtp.mockResolvedValue('random-grant-token');
    config.isProduction = true;
    const response = { cookie: jest.fn() };

    try {
      await controller.verifyOtp(
        request as never,
        {
          orderId: '507f1f77bcf86cd799439011',
          email: 'buyer@example.com',
          code: '123456',
        },
        response as never,
      );
    } finally {
      config.isProduction = false;
    }

    expect(response.cookie).toHaveBeenCalledWith(
      'orderTrackingGrant',
      'random-grant-token',
      expect.objectContaining({
        httpOnly: true,
        secure: true,
        sameSite: 'none',
        path: '/api/orders/guest-tracking',
      }),
    );
  });

  it('does not set a grant cookie for an invalid or expired OTP', async () => {
    otpService.verifyOtp.mockResolvedValue(null);
    const response = { cookie: jest.fn() };

    await expect(
      controller.verifyOtp(
        request as never,
        {
          orderId: '507f1f77bcf86cd799439011',
          email: 'buyer@example.com',
          code: '123456',
        },
        response as never,
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(response.cookie).not.toHaveBeenCalled();
  });

  it('returns only tracking data through the verified grant', async () => {
    const tracking = {
      status: 'PROCESSING',
      trackingEvents: [],
    };
    otpService.getTracking.mockResolvedValue(tracking);

    const response = await controller.getTracking(
      { ...request, cookies: { orderTrackingGrant: 'grant' } } as never,
      { clearCookie: jest.fn() } as never,
      '507f1f77bcf86cd799439011',
    );

    expect(otpService.getTracking).toHaveBeenCalledWith(
      '507f1f77bcf86cd799439011',
      'grant',
    );
    expect(response).toEqual(
      expect.objectContaining({ data: tracking }),
    );
  });

  it('clears an invalid grant cookie and rejects the tracking request', async () => {
    otpService.getTracking.mockResolvedValue(null);
    const response = { clearCookie: jest.fn() };

    await expect(
      controller.getTracking(
        { ...request, cookies: { orderTrackingGrant: 'expired-grant' } } as never,
        response as never,
        '507f1f77bcf86cd799439011',
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(response.clearCookie).toHaveBeenCalledWith(
      'orderTrackingGrant',
      expect.objectContaining({
        httpOnly: true,
        path: '/api/orders/guest-tracking',
      }),
    );
  });

  it('rejects rate-limited requests before contacting the OTP service', async () => {
    rateLimitService.consume.mockResolvedValue(false);

    await expect(
      controller.requestOtp(request as never, {
        orderId: '507f1f77bcf86cd799439011',
        email: 'buyer@example.com',
      }),
    ).rejects.toMatchObject({
      status: 429,
      message: 'Too many verification attempts. Please try again later.',
    });
    expect(otpService.requestOtp).not.toHaveBeenCalled();
  });
});
