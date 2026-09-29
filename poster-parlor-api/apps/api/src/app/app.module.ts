import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { LoggerModule } from '@poster-parlor-api/logger';
import { ConfigModule } from '@poster-parlor-api/config';
import { DatabaseModule } from '@poster-parlor-api/database';
@Module({
  imports: [LoggerModule, ConfigModule,DatabaseModule,],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
