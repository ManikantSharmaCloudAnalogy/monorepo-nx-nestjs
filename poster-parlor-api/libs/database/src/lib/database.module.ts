import { Logger, Module, OnModuleInit } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { AppConfigService } from '@poster-parlor-api/config';
import { buildMongoConfig } from './database.config';
import { Connection } from 'mongoose';
import { setUpMongoDbConnection } from './database.connection';
import { DatabaseController } from './database.controller';
import { DatabseHealthService } from './database.service';
@Module({
  imports: [
    ConfigModule,
    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      inject: [AppConfigService],
      useFactory: async (appConfig: AppConfigService) => ({
        ...buildMongoConfig(appConfig),
        connectionFactory: (connection: Connection) =>
          setUpMongoDbConnection(connection, appConfig.dbConfig.dbname, appConfig.isProduction),
      }),
    }),
  ],
  controllers: [DatabaseController],
  providers: [DatabseHealthService],
  exports: [MongooseModule],
})
export class DatabaseModule implements OnModuleInit {
  private readonly logger = new Logger(DatabaseModule.name);
  onModuleInit() {
    this.logger.log('Database module initialized');
  }

}
