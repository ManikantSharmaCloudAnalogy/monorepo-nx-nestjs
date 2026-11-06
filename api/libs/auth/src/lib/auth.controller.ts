import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { AuthService } from './auth.service';
import {
  EmailLoginDto,
  EmailRegisterDto,
  GoogleLoginDto,
} from '@poster-parlor-api/models';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import {
  Auth,
  AuthenticatedUser,
  CurrentUser,
  Public,
} from '../decorators/auth.decorator';

type RequestWithCookies = Request & {
  cookies?: Record<string, string>;
};

@Controller('auth/google')
@UseGuards(JwtAuthGuard)
export class GoogleAuthController {
  constructor(private readonly GoogleauthService: AuthService) {}

  @Post('login')
  @Public()
  @HttpCode(HttpStatus.OK)
  async googleLogin(
    @Body() dto: GoogleLoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.GoogleauthService.loginWithGoogle(dto.idToken, res);
  }

  @Post('refresh')
  @Public()
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Req() req: RequestWithCookies,
    @Res({ passthrough: true }) res: Response,
  ) {
    const token = req.cookies?.refreshToken;

    if (!token) {
      throw new UnauthorizedException('No refresh token provided');
    }

    const result = await this.GoogleauthService.refreshAccessToken(token, res);
    return result;
  }
  @Auth()
  @Get('me')
  async getCurrentUser(@CurrentUser() user: AuthenticatedUser) {
    return user;
  }
  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(@Res({ passthrough: true }) res: Response) {
    const result = await this.GoogleauthService.logout(res);
    return result;
  }
}

@Controller('auth/email')
@UseGuards(JwtAuthGuard)
export class EmailAuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('register')
  @Public()
  async register(
    @Body() dto: EmailRegisterDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.authService.registerWithEmail(dto, res);
  }

  @Post('login')
  @Public()
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: EmailLoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.authService.loginWithEmail(dto, res);
  }
}
