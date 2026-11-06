import { Module } from '@nestjs/common';
import { JwtModule, JwtSignOptions } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { MongooseModule } from '@nestjs/mongoose';
import { AppConfigService, ConfigModule } from '@poster-parlor-api/config';
import { User, UserSchema } from '@poster-parlor-api/models';
import { AuthService } from './auth.service';
import { EmailAuthController, GoogleAuthController } from './auth.controller';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { JwtStrategy } from '../stratergies/jwt.stratergy';
import { RoleGuard } from '../guards/role.guard';

@Module({
  imports: [
    ConfigModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: async (config: AppConfigService) => {
        const secret = config.authConfig.jwtAccessTokenSecret;
        const expiry = config.authConfig.jwtAccessTokenExpiry;

        return {
          secret,
          signOptions: { expiresIn: expiry as JwtSignOptions['expiresIn'] },
        };
      },
      inject: [AppConfigService],
    }),
    PassportModule.register({ defaultStrategy: 'jwt' }),
    MongooseModule.forFeature([{ name: User.name, schema: UserSchema }]),
  ],
  controllers: [GoogleAuthController, EmailAuthController],
  providers: [AuthService, JwtStrategy, JwtAuthGuard, RoleGuard],
  exports: [AuthService, JwtAuthGuard],
})
export class AuthModule {}
