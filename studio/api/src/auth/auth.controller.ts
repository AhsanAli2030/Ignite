import { Body, Controller, Get, HttpCode, Logger, Post, Query, Req, Res, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AuthUser, CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { clearAuthCookies, REFRESH_COOKIE, setAuthCookies } from './auth.cookies';
import { AuthService, TooManySignIns } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { GoogleService, GoogleSignInError } from './google.service';

/** The Google sign-in attempt between leaving for Google and coming back: state, PKCE verifier, where to return. */
const OAUTH_COOKIE = 'studio_oauth';
const OAUTH_PATH = '/apis/v1/auth/google';
const OAUTH_MAX_AGE = 10 * 60_000;

/** Only a path on Studio's own site may be returned to after sign-in (never `//evil.com` or a full URL). */
function safeNext(next: unknown): string {
  return typeof next === 'string' && /^\/(?![/\\])/.test(next) ? next : '/';
}

@ApiTags('auth')
@ApiBearerAuth()
@Controller('auth')
export class AuthController {
  private log = new Logger('GoogleSignIn');

  constructor(private auth: AuthService, private config: ConfigService, private google: GoogleService) {}

  private webUrl() {
    return (this.config.get<string>('STUDIO_WEB_URL') ?? 'http://localhost:3200').replace(/\/$/, '');
  }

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

  /** Which ways to sign in this Studio offers (the sign-in page shows "Continue with Google" only when it is set up). */
  @Public()
  @Get('providers')
  providers() {
    return { google: this.google.enabled() };
  }

  /** Leaves for Google's account chooser; `next` is the Studio path to come back to. */
  @Public()
  @Get('google')
  googleStart(@Query('next') next: string | undefined, @Res() res: Response) {
    if (!this.google.enabled()) return res.redirect(`${this.webUrl()}/login?error=google_off`);
    const { state, verifier } = this.google.newAttempt();
    res.cookie(OAUTH_COOKIE, JSON.stringify({ state, verifier, next: safeNext(next) }), {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.secure(),
      path: OAUTH_PATH,
      maxAge: OAUTH_MAX_AGE,
    });
    return res.redirect(this.google.authUrl(state, verifier));
  }

  /** Google sends the person back here: the attempt is checked, the account found or made, Studio's session set. */
  @Public()
  @Get('google/callback')
  async googleCallback(
    @Query('code') code: string | undefined,
    @Query('state') state: string | undefined,
    @Query('error') error: string | undefined,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    let attempt: { state?: string; verifier?: string; next?: string } = {};
    try {
      attempt = JSON.parse(req.cookies?.[OAUTH_COOKIE] ?? '{}');
    } catch {
      /* a mangled cookie is no attempt */
    }
    res.clearCookie(OAUTH_COOKIE, { httpOnly: true, sameSite: 'lax', secure: this.secure(), path: OAUTH_PATH });
    const fail = (why: string) => res.redirect(`${this.webUrl()}/login?error=${why}`);
    if (error) return fail(error === 'access_denied' ? 'google_denied' : 'google');
    if (!code || !state || !attempt.state || !attempt.verifier || state !== attempt.state) return fail('google');
    try {
      const profile = await this.google.exchange(code, attempt.verifier);
      const s = await this.auth.signInWithGoogle(profile);
      setAuthCookies(res, { ...s, secure: this.secure() });
      return res.redirect(`${this.webUrl()}${safeNext(attempt.next)}`);
    } catch (e) {
      if (e instanceof UnauthorizedException) return fail('suspended');
      this.log.warn(e instanceof GoogleSignInError || e instanceof Error ? e.message : String(e));
      return fail('google');
    }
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
