import { Global, Module } from '@nestjs/common';
import { ConfigModule as NestConfigModule } from '@nestjs/config';
import * as path from 'path';
import { AppConfigService } from './config.service';

const env = process.env['NODE_ENV'] || 'development';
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
    }),
  ],
  providers: [AppConfigService],
  exports: [AppConfigService],
})
export class ConfigModule {}
