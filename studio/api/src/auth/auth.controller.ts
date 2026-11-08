import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { clearAuthCookies, REFRESH_COOKIE, setAuthCookies } from './auth.cookies';
import { AuthService, TooManySignIns } from './auth.service';
import { LoginDto } from './dto/login.dto';

@ApiTags('auth')
@ApiBearerAuth()
@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService, private config: ConfigService) {}

  private secure() {
    return this.config.get<string>('COOKIE_SECURE') === 'true';
  }

  @Public()
  @Post('login')
  async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    let s;
    try {
      s = await this.auth.login(dto.email, dto.password, req.ip ?? '');
    } catch (e) {
      if (e instanceof TooManySignIns) res.setHeader('Retry-After', String(e.retryAfterSeconds));
      throw e;
    }
    setAuthCookies(res, { ...s, secure: this.secure() });
    return { user: s.user, expiresAt: s.accessExpiresAt };
  }

  @Public()
  @Post('refresh')
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const s = await this.auth.rotate(req.cookies?.[REFRESH_COOKIE]);
    setAuthCookies(res, { ...s, secure: this.secure() });
    return { user: s.user, expiresAt: s.accessExpiresAt };
  }

  @Get('me')
  me(@CurrentUser() u: AuthUser) {
    return this.auth.session(u.id);
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(req.cookies?.[REFRESH_COOKIE]);
    clearAuthCookies(res, this.secure());
  }
}
