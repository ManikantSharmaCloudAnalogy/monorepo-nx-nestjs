import { Logger } from '@nestjs/common';
// The validator is tested directly to avoid loading Nest's ESM config package.
// eslint-disable-next-line @nx/enforce-module-boundaries
import { validateEnv } from '../../../config/src/lib/config.validation';

const validEnvironment = {
  NODE_ENV: 'development',
  PORT: '3009',
  DB_URL: 'mongodb://localhost:27017',
  DB_NAME: 'poster_parlor',
  POOL_SIZE: '10',
  GOOGLE_CLIENT_ID: 'client-id',
  GOOGLE_CLIENT_SECRET: 'client-secret',
  GOOGLE_CALLBACK_URL: 'http://localhost:3009/api/auth/google/callback',
  JWT_ACCESS_TOKEN_SECRET: 'access-secret',
  JWT_ACCESS_TOKEN_EXPIRES_IN: '15m',
  JWT_REFRESH_TOKEN_SECRET: 'refresh-secret',
  JWT_REFRESH_TOKEN_EXPIRES_IN: '7d',
  CLOUDINARY_CLOUD_NAME: 'cloud',
  CLOUDINARY_API_KEY: 'key',
  CLOUDINARY_API_SECRET: 'secret',
  RAZORPAY_API_KEY: 'rzp_test_fixture',
  RAZORPAY_API_SECRET: 'razorpay-api-secret',
  RAZORPAY_WEBHOOK_SECRET: 'razorpay-webhook-secret',
};

describe('SMTP environment validation', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('accepts a valid enabled configuration and converts the port to a number', () => {
    const config = validateEnv({
      ...validEnvironment,
      SMTP_ENABLED: ' true ',
      SMTP_HOST: ' smtp.example.com ',
      SMTP_PORT: '465',
      SMTP_FROM: ' shop@example.com ',
      SMTP_USER: ' user@example.com ',
      SMTP_PASS: 'secret',
    });

    expect(config.SMTP_ENABLED).toBe(true);
    expect(config.SMTP_PORT).toBe(465);
    expect(config.SMTP_HOST).toBe('smtp.example.com');
    expect(config.SMTP_FROM).toBe('shop@example.com');
    expect(config.SMTP_USER).toBe('user@example.com');
  });

  it.each(['0', '-1', '65536', '465abc'])(
    'disables email delivery for invalid SMTP port %s without failing API config',
    (port) => {
      const config = validateEnv({
        ...validEnvironment,
        SMTP_ENABLED: 'true',
        SMTP_HOST: 'smtp.example.com',
        SMTP_PORT: port,
        SMTP_FROM: 'shop@example.com',
      });

      expect(config.SMTP_ENABLED).toBe(false);
    },
  );

  it('disables SMTP for unsafe sender/host values or incomplete authentication', () => {
    const unsafeHost = validateEnv({
      ...validEnvironment,
      SMTP_ENABLED: 'true',
      SMTP_HOST: 'smtp.example.com\r\nX-Injected: yes',
      SMTP_PORT: '465',
      SMTP_FROM: 'shop@example.com',
    });
    const partialAuthentication = validateEnv({
      ...validEnvironment,
      SMTP_ENABLED: 'true',
      SMTP_HOST: 'smtp.example.com',
      SMTP_PORT: '465',
      SMTP_FROM: 'shop@example.com',
      SMTP_USER: 'user@example.com',
    });

    expect(unsafeHost.SMTP_ENABLED).toBe(false);
    expect(partialAuthentication.SMTP_ENABLED).toBe(false);
  });

  it('treats an invalid feature flag as disabled', () => {
    const config = validateEnv({
      ...validEnvironment,
      SMTP_ENABLED: 'sometimes',
    });

    expect(config.SMTP_ENABLED).toBe(false);
  });

  it('keeps SMTP disabled when the feature flag is absent', () => {
    const config = validateEnv(validEnvironment);

    expect(config.SMTP_ENABLED).toBe(false);
  });
});
