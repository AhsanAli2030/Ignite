import type { Response } from 'express';

// Studio's own names. Cookies are shared by every port on a host, and the apps Studio generates (previewed
// on other localhost ports) use `access_token` / `refresh_token`: signing in to one must not replace this.
export const ACCESS_COOKIE = 'studio_access';
export const REFRESH_COOKIE = 'studio_refresh';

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
