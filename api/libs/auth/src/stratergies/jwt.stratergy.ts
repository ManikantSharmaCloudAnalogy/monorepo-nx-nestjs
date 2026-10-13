import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import {ExtractJwt, Strategy, StrategyOptions} from 'passport-jwt'
import { User, UserDocument } from '@poster-parlor-api/models';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AppConfigService } from '@poster-parlor-api/config';
import { JwtTokenPayload } from '../lib/auth.service';
import { Request } from 'express';
import { ConflictException, CustomHttpException, ForbiddenException, NotFoundException } from '@poster-parlor-api/utils';
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(@InjectModel(User.name) private readonly userModel: Model<UserDocument>,config:AppConfigService){
    const secret= config.authConfig.jwtAccessTokenSecret;
    const options:StrategyOptions={
        jwtFromRequest:ExtractJwt.fromExtractors([
            ExtractJwt.fromAuthHeaderAsBearerToken(),
            JwtStrategy.extractJwtFromCookie,
        ]),
        ignoreExpiration:false,
        secretOrKey:secret,
        passReqToCallback:false,
       };
       super(options);
}
private static extractJwtFromCookie(req:Request):string|null{
try{
if(req.cookies && typeof req.cookies==='object' && 'accessToken' in req.cookies && typeof req.cookies.accessToken==='string' && req.cookies.accessToken.trim().length>0){
return req.cookies.accessToken;
}
return null;
}
catch{
return null;
}
}
async validate(payload: unknown) {
    try{
        if(!this.isValidPayload(payload)){
            throw new UnauthorizedException('Invalid token payload');
    }
    if(!payload.sub || typeof payload.sub !== 'string'){
        throw new UnauthorizedException('Invalid token:missing user Id');
    }
    if(!payload.email || typeof payload.email !== 'string'){
        throw new UnauthorizedException('Invalid token:missing user email');
    }
    if(!payload.role || typeof payload.role !== 'string'){
        throw new UnauthorizedException('Invalid token:missing user role');
    } 
    if(!Types.ObjectId.isValid(payload.sub)){
        throw new UnauthorizedException('Invalid token:malformed user Id');
    }
    const user = await this.userModel.findById(payload.sub).select('_id email name role isActive').lean().exec();
    if(!user ){
        throw new NotFoundException('User not found');
    }
    if(!user.isActive){
        throw new ForbiddenException('User account is temporarily deactivated');
    }
    if(user.email!== payload.email){
        throw new ConflictException(' token Invalid : user information has changed');
    }
    return {
id:(user._id as Types.ObjectId).toString(),
email:user.email,
name:user.name || 'User',
role:user.role,
    }
}
    catch(error){
        if(error instanceof UnauthorizedException || error instanceof NotFoundException || error instanceof ForbiddenException || error instanceof ConflictException){
            throw error;
        }
        throw new CustomHttpException('Token Validation Failed');
        
    }

}

private isValidPayload(payload:unknown):payload is JwtTokenPayload{
    return (typeof payload === 'object' && payload !== null &&
        'sub' in payload && typeof payload.sub === 'string' &&
        'email' in payload && typeof payload.email === 'string' &&
        'role' in payload && typeof payload.role === 'string'
) 
}
}

