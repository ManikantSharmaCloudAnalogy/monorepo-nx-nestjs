import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  AppConfig,
  AuthConfig,
  CloudinaryConfig,
  PaymentConfig,
} from "@poster-parlor-api/shared";

@Injectable()
export class AppConfigService {
  constructor(private readonly configService: ConfigService) {}

  get appConfig(): AppConfig {
    return {
      nodeEnv: this.configService.getOrThrow<'development' | 'production'>('NODE_ENV'),
      port: this.configService.getOrThrow<number>('PORT'),
    };
  }

  get dbConfig() {
    return {
      dbname: this.configService.getOrThrow<string>('DB_NAME'),
      dburl: this.configService.getOrThrow<string>('DB_URL'),
      poolsize: this.configService.getOrThrow<number>('POOL_SIZE'),
    };
  }

  get authConfig(): AuthConfig {
    return {
      clientId: this.configService.getOrThrow<string>('GOOGLE_CLIENT_ID'),
      clientSecret: this.configService.getOrThrow<string>('GOOGLE_CLIENT_SECRET'),
      callbackUrl: this.configService.getOrThrow<string>('GOOGLE_CALLBACK_URL'),
      jwtAccessTokenSecret: this.configService.getOrThrow<string>(
        'JWT_ACCESS_TOKEN_SECRET',
      ),
      jwtAccessTokenExpiry: this.configService.getOrThrow<string>(
        'JWT_ACCESS_TOKEN_EXPIRES_IN',
      ),
      jwtRefreshTokenSecret: this.configService.getOrThrow<string>(
        'JWT_REFRESH_TOKEN_SECRET',
      ),
      jwtRefreshTokenExpiry: this.configService.getOrThrow<string>(
        'JWT_REFRESH_TOKEN_EXPIRES_IN',
      ),
    };
  }

  get cloudinaryConfig(): CloudinaryConfig {
    return {
      cloudinaryName: this.configService.getOrThrow<string>('CLOUDINARY_CLOUD_NAME'),
      cloudinaryApiKey: this.configService.getOrThrow<string>('CLOUDINARY_API_KEY'),
      cloudinaryApiSecret: this.configService.getOrThrow<string>('CLOUDINARY_API_SECRET'),
    };
  }

  get paymentConfig(): PaymentConfig {
    return {
      razorpayKeyId: this.configService.getOrThrow<string>('RAZORPAY_API_KEY'),
      razorpayKeySecret: this.configService.getOrThrow<string>('RAZORPAY_API_SECRET'),
      razorpayWebhookSecret: this.configService.getOrThrow<string>('RAZORPAY_WEBHOOK_SECRET'),
    };
  }

  get smtpConfig() {
    return {
      enabled: this.configService.get<boolean>('SMTP_ENABLED', false),
      host: this.configService.get<string>('SMTP_HOST'),
      port: this.configService.get<number>('SMTP_PORT'),
      user: this.configService.get<string>('SMTP_USER'),
      password: this.configService.get<string>('SMTP_PASS'),
      from: this.configService.get<string>('SMTP_FROM'),
    };
  }

  get cronSecret(): string | undefined {
    return this.configService.get<string>('CRON_SECRET')?.trim() || undefined;
  }

  get isDevelopment(): boolean {
    return this.appConfig.nodeEnv === 'development';
  }

  get isProduction(): boolean {
    return this.appConfig.nodeEnv === 'production';
  }
}