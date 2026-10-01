import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { MongooseModule} from '@nestjs/mongoose';
import { ConfigModule } from '@poster-parlor-api/config';
import { User, UserSchema } from '@poster-parlor-api/models';
import { AuthService } from './auth.service';
@Module({
  imports:[
    ConfigModule,
    JwtModule.register({}),
    MongooseModule.forFeature([{name:User.name,schema:UserSchema}]),
  ],
  controllers: [],
  providers: [AuthService],
  exports: [AuthService],
})
export class AuthModule {}
