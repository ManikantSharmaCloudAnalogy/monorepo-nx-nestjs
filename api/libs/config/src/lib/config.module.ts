import { Global, Module } from '@nestjs/common';
import { ConfigModule as NestConfigModule } from '@nestjs/config';
import * as path from 'path';
import { AppConfigService } from './config.service';
import { validateEnv } from './config.validation';

process.env['NODE_ENV'] = process.env['NODE_ENV'] || 'development';
const env = process.env['NODE_ENV'];
const envFilePath = path.resolve(process.cwd(), 'libs/config/src/env', `${env}.env`);

@Global()
@Module({
  controllers: [],
  imports: [
    NestConfigModule.forRoot({
      isGlobal: true,
      envFilePath,
      cache: true,
      expandVariables: true,
      validate: validateEnv,
    }),
  ],
  providers: [AppConfigService],
  exports: [AppConfigService],
})
export class ConfigModule {}
