import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService, JwtSignOptions } from '@nestjs/jwt';
import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import { AppConfigService } from '@poster-parlor-api/config';
import { AuthConfig } from '@poster-parlor-api/shared';
import {
  EmailLoginDto,
  EmailRegisterDto,
  User,
  UserDocument,
  UserRole,
} from '@poster-parlor-api/models';
import { Model } from 'mongoose';
import { InjectModel } from '@nestjs/mongoose';
import { Response } from 'express';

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

const PASSWORD_HASH_BYTES = 64;
const DUMMY_PASSWORD_HASH = `scrypt$${'0'.repeat(32)}$${'0'.repeat(
  PASSWORD_HASH_BYTES * 2,
)}`;

@Injectable()
export class AuthService {
  private readonly client: OAuth2Client;
  private readonly authConfig: AuthConfig;

  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly jwtService: JwtService,
    private readonly config: AppConfigService,
  ) {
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
        expiresIn: this.authConfig
          .jwtAccessTokenExpiry as JwtSignOptions['expiresIn'],
      }),
      this.jwtService.signAsync(payload, {
        secret: refreshTokenSecret,
        expiresIn: this.authConfig
          .jwtRefreshTokenExpiry as JwtSignOptions['expiresIn'],
      }),
    ]);

    return { accessToken, refreshToken };
  }

  private async derivePasswordHash(
    password: string,
    salt: string,
  ): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      scryptCallback(password, salt, PASSWORD_HASH_BYTES, (error, key) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(key);
      });
    });
  }

  private async hashPassword(password: string): Promise<string> {
    const salt = randomBytes(16).toString('hex');
    const hash = await this.derivePasswordHash(password, salt);
    return `scrypt$${salt}$${hash.toString('hex')}`;
  }

  private isCloudAnalogyEmail(email: string): boolean {
    return email.trim().toLowerCase().endsWith('@cloudanalogy.com');
  }

  private async verifyPassword(
    password: string,
    storedHash: string,
  ): Promise<boolean> {
    if (typeof storedHash !== 'string') {
      return false;
    }

    const [algorithm, salt, hash, extra] = storedHash.split('$');
    if (
      algorithm !== 'scrypt' ||
      !salt ||
      !hash ||
      extra !== undefined ||
      !/^[\da-f]{32}$/i.test(salt) ||
      !/^[\da-f]{128}$/i.test(hash)
    ) {
      return false;
    }

    const expectedHash = Buffer.from(hash, 'hex');
    const actualHash = await this.derivePasswordHash(password, salt);
    return timingSafeEqual(actualHash, expectedHash);
  }

  private async createAuthResponse(
    user: UserDocument,
    res: Response,
  ): Promise<AuthResponse> {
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

  async registerWithEmail(
    dto: EmailRegisterDto,
  ): Promise<{ message: string }> {
    const email = dto.email.trim().toLowerCase();
    const name = dto.name.trim();

    if (!name) {
      throw new BadRequestException('Name is required');
    }

    const existingUser = await this.userModel.findOne({ email }).exec();
    if (existingUser) {
      throw new ConflictException('An account with this email already exists');
    }

    try {
      await this.userModel.create({
        name,
        email,
        passwordHash: await this.hashPassword(dto.password),
        role: UserRole.USER,
        isActive: true,
      });
    } catch (error) {
      if (
        error &&
        typeof error === 'object' &&
        'code' in error &&
        error.code === 11000
      ) {
        throw new ConflictException(
          'An account with this email already exists',
        );
      }
      throw error;
    }

    return { message: 'Account created successfully. Please sign in.' };
  }

  async loginWithEmail(
    dto: EmailLoginDto,
    res: Response,
  ): Promise<AuthResponse> {
    const user = await this.userModel
      .findOne({ email: dto.email.trim().toLowerCase() })
      .select('+passwordHash')
      .exec();

    const passwordMatches = await this.verifyPassword(
      dto.password,
      user?.passwordHash ?? DUMMY_PASSWORD_HASH,
    );
    if (!user || !passwordMatches) {
      throw new UnauthorizedException(
        'Invalid email or password. If you signed up with Google, choose Continue with Google.',
      );
    }
    if (!user.isActive) {
      throw new UnauthorizedException('Account is temporarily disabled');
    }

    if (this.isCloudAnalogyEmail(user.email)) {
      user.role = UserRole.ADMIN;
    }
    user.lastLogin = new Date();
    await user.save();
    return this.createAuthResponse(user, res);
  }

  private getCookieOptions() {
    return {
      httpOnly: true,
      secure: this.config.isProduction,
      sameSite: this.config.isProduction
        ? ('strict' as const)
        : ('lax' as const),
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
    const refreshTokenPayload = this.jwtService.decode(refreshToken);
    if (
      !refreshTokenPayload ||
      typeof refreshTokenPayload !== 'object' ||
      !('exp' in refreshTokenPayload) ||
      typeof refreshTokenPayload.exp !== 'number'
    ) {
      throw new Error('Refresh token is missing an expiration');
    }

    res.cookie('refreshToken', refreshToken, {
      ...this.getCookieOptions(),
      expires: new Date(refreshTokenPayload.exp * 1000),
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
    const role = this.isCloudAnalogyEmail(normalizedEmail)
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

    return this.createAuthResponse(user, res);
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

      const payload = await this.jwtService.verifyAsync<JwtTokenPayload>(
        refreshToken,
        {
          secret: refreshTokenSecret,
        },
      );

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
        expiresIn: this.authConfig
          .jwtAccessTokenExpiry as JwtSignOptions['expiresIn'],
      });

      this.setAccessTokenCookie(res, accessToken);
      return { accessToken };
    } catch (error) {
      throw new UnauthorizedException('Invalid Refresh Token');
    }
  }
}
