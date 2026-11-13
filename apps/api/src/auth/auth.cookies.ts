import type { Response } from 'express';

// A host's cookies are shared by all its ports. When several apps are served from
// one host (a preview beside the tool that made it, two apps on one dev machine),
// AUTH_COOKIE_PREFIX, from the process environment, gives this app's session
// cookies a name of their own, so signing in to one does not replace another's.
const PREFIX = process.env.AUTH_COOKIE_PREFIX ?? '';
export const ACCESS_COOKIE = `${PREFIX}access_token`;
export const REFRESH_COOKIE = `${PREFIX}refresh_token`;

// The refresh cookie is scoped to the auth routes only, so it isn't sent on
// every API call. Path includes the global `/apis/v1` prefix.
const REFRESH_PATH = '/apis/v1/auth';

function cookieOpts(secure: boolean, maxAge: number, path: string) {
  return { httpOnly: true, sameSite: 'lax' as const, secure, path, maxAge };
}

export function setAuthCookies(
  res: Response,
  opts: { accessToken: string; refreshToken: string; accessMaxAge: number; refreshMaxAge: number; secure: boolean },
): void {
  res.cookie(ACCESS_COOKIE, opts.accessToken, cookieOpts(opts.secure, opts.accessMaxAge, '/'));
  res.cookie(REFRESH_COOKIE, opts.refreshToken, cookieOpts(opts.secure, opts.refreshMaxAge, REFRESH_PATH));
}

export function clearAuthCookies(res: Response, secure: boolean): void {
  res.clearCookie(ACCESS_COOKIE, { httpOnly: true, sameSite: 'lax', secure, path: '/' });
  res.clearCookie(REFRESH_COOKIE, { httpOnly: true, sameSite: 'lax', secure, path: REFRESH_PATH });
}
