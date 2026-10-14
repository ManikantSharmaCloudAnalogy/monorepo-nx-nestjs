import { Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService, JwtSignOptions } from "@nestjs/jwt";
import { OAuth2Client } from "google-auth-library";
import { AppConfigService } from "@poster-parlor-api/config";
import { AuthConfig } from "@poster-parlor-api/shared";
import { User, UserDocument, UserRole } from "@poster-parlor-api/models";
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

export interface AuthUser {
    id: string;
    email: string;
    name: string;
    role: User['role'];
}

export interface AuthResponse {
    accessToken: string;
    user: AuthUser;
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

    private getCookieOptions() {
        return {
            httpOnly: true,
            secure: this.config.isProduction,
            sameSite: this.config.isProduction ? 'strict' as const : 'lax' as const,
            path: '/',
        };
    }

    private setAccessTokenCookie(res: Response, accessToken: string): void {
        res.cookie('accessToken', accessToken, {
            ...this.getCookieOptions(),
            maxAge: 15 * 60 * 1000,
        });
    }

    setCookies(res: Response, accessToken: string, refreshToken: string): void {
        res.cookie('refreshToken', refreshToken, {
            ...this.getCookieOptions(),
            maxAge: 15 * 60 * 60 * 1000,
        });
        this.setAccessTokenCookie(res, accessToken);
    }
async loginWithGoogle(idToken: string, res: Response): Promise<AuthResponse> {
        const googlePayload = await this.verifyGoogleToken(idToken);
        const { email, name, sub: googleId } = googlePayload;

        if (!email || !name) {
            throw new UnauthorizedException('Missing required user information');
        }

        const normalizedEmail = email.toLowerCase();
        const role = normalizedEmail.endsWith('@cloudanalogy.com')
            ? UserRole.ADMIN
            : UserRole.USER;
        let user = await this.userModel.findOne({ email: normalizedEmail }).exec();

        if (!user) {
            user = await this.userModel.create({
                name,
                email: normalizedEmail,
                googleId,
                role,
                lastLogin: new Date(),
                isActive: true,
            });
        } else {
            if (!user.isActive) {
                throw new UnauthorizedException('Account is temporarily disabled');
            }

            user.lastLogin = new Date();
            user.role = role;
            await user.save();
        }

        const tokens = await this.generateTokens(user);
        this.setCookies(res, tokens.accessToken, tokens.refreshToken);

        return {
            accessToken: tokens.accessToken,
            user: {
                id: String(user._id),
                email: user.email,
                name: user.name,
                role: user.role,
            },
        };
    }

    async logout(res: Response): Promise<{ message: string }> {
        const cookieOptions = this.getCookieOptions();
        res.clearCookie('refreshToken', cookieOptions);
        res.clearCookie('accessToken', cookieOptions);

        return { message: 'Logged out successfully' };
    }

    async refreshAccessToken(
        refreshToken: string,
        res: Response,
    ): Promise<{ accessToken: string }> {
        try {
            const refreshTokenSecret = this.authConfig.jwtRefreshTokenSecret;
            if (!refreshTokenSecret) {
                throw new Error('JWT refresh token secret is not configured');
            }

            const payload = await this.jwtService.verifyAsync<JwtTokenPayload>(refreshToken, {
                secret: refreshTokenSecret,
            });

            const user = await this.userModel.findById(payload.sub).exec();
            if (!user) {
                throw new UnauthorizedException('User not found');
            }
            if (!user.isActive) {
                throw new UnauthorizedException('Account is temporarily disabled');
            }

            const accessTokenSecret = this.authConfig.jwtAccessTokenSecret;
            if (!accessTokenSecret) {
                throw new Error('JWT access token secret is not configured');
            }

            const newPayload: JwtTokenPayload = {
                sub: String(user._id),
                email: user.email,
                role: user.role,
            };

            const accessToken = await this.jwtService.signAsync(newPayload, {
                secret: accessTokenSecret,
                expiresIn: this.authConfig.jwtAccessTokenExpiry as JwtSignOptions['expiresIn'],
            });

            this.setAccessTokenCookie(res, accessToken);
            return { accessToken };
        } catch (error) {
            throw new UnauthorizedException('Invalid Refresh Token');
        }
    }
}