import { Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService, JwtSignOptions } from "@nestjs/jwt";
import { OAuth2Client } from "google-auth-library";
import { AppConfigService } from "@poster-parlor-api/config";
import { AuthConfig } from "@poster-parlor-api/shared";
import { User, UserDocument } from "@poster-parlor-api/models";
import { Model } from "mongoose";
import { InjectModel } from "@nestjs/mongoose";
import { Response } from "express";

export interface JwtTokenPayload {
    sub: string;
    email: string;
    role: User['role'];
}

export interface Token {
    accessToken: string;
    refreshToken: string;
}

@Injectable()
export class AuthService {
    private readonly client: OAuth2Client;
    private readonly authConfig: AuthConfig;

    constructor(
        @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
        private readonly jwtService: JwtService,
        private readonly config: AppConfigService,
    ){
        this.authConfig = this.config.authConfig;
        this.client = new OAuth2Client(this.authConfig.clientId);
    }

    async verifyGoogleToken(token: string): Promise<any> {
        try {
            const ticket = await this.client.verifyIdToken({
                idToken: token,
                audience: this.authConfig.clientId,
            });
            const payload = ticket.getPayload();

            if (!payload?.email || !payload.email_verified) {
                throw new UnauthorizedException('Invalid token or email not verified');
            }

            return payload;
        } catch {
            throw new UnauthorizedException('Invalid Google token');
        }
    }

    async generateTokens(user: UserDocument): Promise<Token> {
        const payload: JwtTokenPayload = {
            sub: String(user._id),
            email: user.email,
            role: user.role,
        };
        const accessTokenSecret = this.authConfig.jwtAccessTokenSecret;
        const refreshTokenSecret = this.authConfig.jwtRefreshTokenSecret;

        if (!accessTokenSecret || !refreshTokenSecret) {
            throw new Error('JWT secrets are not configured');
        }

        const [accessToken, refreshToken] = await Promise.all([
            this.jwtService.signAsync(payload, {
                secret: accessTokenSecret,
                expiresIn: this.authConfig.jwtAccessTokenExpiry as JwtSignOptions['expiresIn'],
            }),
            this.jwtService.signAsync(payload, {
                secret: refreshTokenSecret,
                expiresIn: this.authConfig.jwtRefreshTokenExpiry as JwtSignOptions['expiresIn'],
            }),
        ]);

        return { accessToken, refreshToken };
    }

    setCookies(res: Response, refreshToken: string): void {
        res.cookie('refreshToken', refreshToken, {
            httpOnly: true,
            secure: this.config.isProduction,
            sameSite: this.config.isProduction ? 'strict' : 'lax',
            maxAge: 15 * 60 * 60 * 1000,
            path: '/',
        });
    }
}