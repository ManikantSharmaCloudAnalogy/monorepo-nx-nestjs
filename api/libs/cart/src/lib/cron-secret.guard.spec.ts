import {
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { AppConfigService } from '@poster-parlor-api/config';

jest.mock('@poster-parlor-api/config', () => ({
  AppConfigService: class AppConfigService {},
}));

import { CronSecretGuard } from './cron-secret.guard';
const createContext = (authorization?: string) =>
  ({
    switchToHttp: () => ({
      getRequest: () => ({ headers: { authorization } }),
    }),
  }) as never;

describe('CronSecretGuard', () => {
  const secret = 'a'.repeat(32);

  it('allows a request with the configured bearer secret', () => {
    const guard = new CronSecretGuard({
      cronSecret: secret,
    } as AppConfigService);

    expect(
      guard.canActivate(createContext(`Bearer ${secret}`)),
    ).toBe(true);
  });

  it('rejects missing and incorrect authorization', () => {
    const guard = new CronSecretGuard({
      cronSecret: secret,
    } as AppConfigService);

    expect(() => guard.canActivate(createContext())).toThrow(
      UnauthorizedException,
    );
    expect(() =>
      guard.canActivate(createContext(`Bearer ${'b'.repeat(32)}`)),
    ).toThrow(UnauthorizedException);
  });

  it('fails closed when the cron secret is not configured', () => {
    const guard = new CronSecretGuard({
      cronSecret: undefined,
    } as AppConfigService);

    expect(() =>
      guard.canActivate(createContext(`Bearer ${secret}`)),
    ).toThrow(ServiceUnavailableException);
  });

  it('rejects a weak configured secret before accepting any request', () => {
    const guard = new CronSecretGuard({
      cronSecret: 'short',
    } as AppConfigService);

    expect(() =>
      guard.canActivate(createContext('Bearer short')),
    ).toThrow(ServiceUnavailableException);
  });
});
