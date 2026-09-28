import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { AppConfig } from "@poster-parlor-api/shared";
@Injectable()
export class AppConfigService {
    constructor(private readonly configService:ConfigService ) {}
    get appConfig(): AppConfig {
        return {
            nodeEnv: this.configService.getOrThrow<'development' | 'production'>('NODE_ENV'),
            port: this.configService.getOrThrow<number>('PORT'),
        };
     }
     get isDevelopment(): boolean {
       return this.appConfig.nodeEnv === 'development';
     }
     get isProduction(): boolean {
       return this.appConfig.nodeEnv === 'production';
     }
}