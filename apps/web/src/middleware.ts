/**
 * Edge fast-gate for admin routes. Verifies the access-token cookie and, when
 * valid, blocks non-admins from /template/admin/* before the page renders.
 *
 * This is a UX/defense-in-depth layer only — the NestJS @Roles('ADMIN') guard
 * is the real boundary. When the cookie is absent/expired we let the request
 * through so the client (AuthProvider + api-client refresh) can recover instead
 * of hard-bouncing a still-refreshable session.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { jwtVerify } from 'jose';

const ACCESS_COOKIE = 'access_token';

export async function middleware(req: NextRequest) {
  const token = req.cookies.get(ACCESS_COOKIE)?.value;
  const secret = process.env.AUTH_JWT_SECRET;
  if (!token || !secret) return NextResponse.next();

  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret));
    if (payload.role !== 'ADMIN') {
      return NextResponse.redirect(new URL('/template/system/403', req.url));
    }
  } catch {
    // Invalid/expired access token — defer to the client layer to refresh or redirect.
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/template/admin/:path*'],
};
