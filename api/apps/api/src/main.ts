import { NestFactory } from '@nestjs/core';
import { setServers } from 'node:dns';
import { AppModule } from './app/app.module';
import { AppLogger } from '@poster-parlor-api/logger';
import { AppConfigService } from '@poster-parlor-api/config';
import { GlobalExceptionFilter, ResponseInterceptor } from '@poster-parlor-api/utils';
import { ValidationPipe } from '@nestjs/common/pipes/validation.pipe';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import cookieParser from 'cookie-parser';

async function createApp(): Promise<NestExpressApplication> {
  setServers(['8.8.8.8']);

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
    rawBody: true,
  });
  const logger = app.get(AppLogger);
  logger.setContext('Bootstrap');
  app.useLogger(logger);

  const globalPrefix = 'api';
  app.setGlobalPrefix(globalPrefix);

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.useGlobalFilters(new GlobalExceptionFilter(logger));
  app.useGlobalInterceptors(new ResponseInterceptor(logger));
  const config = app.get(AppConfigService);
  app.use(cookieParser());
  app.enableCors({
    origin: process.env.CORS_ORIGIN ?? false,
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE',
    credentials: true,
  });
  return app;
}

let appPromise: Promise<NestExpressApplication> | undefined;

export default async function handler(req: Request, res: Response) {
  appPromise ??= createApp().then(async (app) => {
    await app.init();
    return app;
  });
  const app = await appPromise;
  app.getHttpAdapter().getInstance()(req, res);
}

async function bootstrap() {
  const app = await createApp();
  const logger = app.get(AppLogger);
  const config = app.get(AppConfigService);
  const port = config.appConfig.port;

  await app.listen(port);
  logger.log(`Application is running on: http://localhost:${port}/api`);
}

if (!process.env.VERCEL) {
  void bootstrap();
}
