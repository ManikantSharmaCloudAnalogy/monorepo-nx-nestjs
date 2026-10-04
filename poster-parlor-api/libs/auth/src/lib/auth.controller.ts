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
} from '@nestjs/common';
import { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { GoogleLoginDto } from '../../../models/src/dto/user.dto';

type RequestUser = {
  id: string;
  email: string;
  name: string;
  role?: string;
};

type RequestWithCookies = Request & {
  cookies?: Record<string, string>;
};

@Controller('auth/google')
export class GoogleAuthController {
  constructor(private readonly GoogleauthService: AuthService) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  async googleLogin(
    @Body('token') dto: GoogleLoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.GoogleauthService.loginWithGoogle(dto.idToken, res);
    return result;
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(@Req() req: RequestWithCookies) {
    const token = req.cookies?.refreshToken;

    if (!token) {
      throw new UnauthorizedException('No refresh token provided');
    }

    const result = await this.GoogleauthService.refreshAccessToken(token);
    return result;
  }

  @Get('me')
  async getCurrentUser(@Req() req: Request & { user: RequestUser }) {
    const result = req.user;
    return result;
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(@Res({ passthrough: true }) res: Response) {
    const result = await this.GoogleauthService.logout(res);
    return result;
  }
}