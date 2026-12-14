import {
  CanActivate,
  ExecutionContext,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import { AppConfigService } from '@poster-parlor-api/config';

@Injectable()
export class CronSecretGuard implements CanActivate {
  constructor(private readonly config: AppConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const expectedSecret = this.config.cronSecret;
    if (
      !expectedSecret ||
      expectedSecret.length < 16 ||
      /[\r\n]/.test(expectedSecret)
    ) {
      throw new ServiceUnavailableException(
        'Scheduled tasks require a valid CRON_SECRET',
      );
    }

    const request = context.switchToHttp().getRequest<{
      headers?: { authorization?: string | string[] };
    }>();
    const authorization = request.headers?.authorization;
    if (
      typeof authorization !== 'string' ||
      !authorization.startsWith('Bearer ')
    ) {
      throw new UnauthorizedException('Invalid cron authorization');
    }

    const providedSecret = Buffer.from(authorization.slice('Bearer '.length));
    const expected = Buffer.from(expectedSecret);
    if (
      providedSecret.length !== expected.length ||
      !timingSafeEqual(providedSecret, expected)
    ) {
      throw new UnauthorizedException('Invalid cron authorization');
    }

    return true;
  }
}
