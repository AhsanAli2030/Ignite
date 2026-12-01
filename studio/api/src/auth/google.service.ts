import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomBytes } from 'crypto';

/** What Studio keeps of a Google identity. */
export interface GoogleProfile {
  sub: string;
  email: string;
  firstName: string;
  lastName: string;
  picture: string | null;
}

/** A Google sign-in that cannot finish; `denied` when the person cancelled at Google. */
export class GoogleSignInError extends Error {
  constructor(readonly reason: 'denied' | 'failed', message: string) {
    super(message);
  }
}

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);

const b64url = (b: Buffer) => b.toString('base64url');

/**
 * Google sign-in (OpenID Connect authorization-code flow with PKCE), with plain fetch: no client library.
 * The ID token comes straight from Google's token endpoint over TLS in exchange for the client secret, so
 * (per Google's OpenID Connect guide) its claims are trusted without checking the signature; its audience,
 * issuer and expiry are still checked.
 */
@Injectable()
export class GoogleService {
  constructor(private config: ConfigService) {}

  private clientId() {
    return this.config.get<string>('GOOGLE_CLIENT_ID') ?? '';
  }
  private clientSecret() {
    return this.config.get<string>('GOOGLE_CLIENT_SECRET') ?? '';
  }
  redirectUri() {
    return this.config.get<string>('GOOGLE_REDIRECT_URI') ?? 'http://localhost:3201/apis/v1/auth/google/callback';
  }

  /** True when the client id and secret are set; the sign-in page hides the button otherwise. */
  enabled(): boolean {
    return !!this.clientId() && !!this.clientSecret();
  }

  /** A fresh `state` (against forged callbacks) and PKCE verifier, kept in a cookie until the callback. */
  newAttempt(): { state: string; verifier: string } {
    return { state: b64url(randomBytes(24)), verifier: b64url(randomBytes(48)) };
  }

  authUrl(state: string, verifier: string): string {
    const q = new URLSearchParams({
      client_id: this.clientId(),
      redirect_uri: this.redirectUri(),
      response_type: 'code',
      scope: 'openid email profile',
      state,
      code_challenge: b64url(createHash('sha256').update(verifier).digest()),
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });
    return `${AUTH_URL}?${q}`;
  }

  /** Trades the callback's code for the person's verified Google identity. */
  async exchange(code: string, verifier: string): Promise<GoogleProfile> {
    const res = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: this.clientId(),
        client_secret: this.clientSecret(),
        redirect_uri: this.redirectUri(),
        grant_type: 'authorization_code',
        code_verifier: verifier,
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await res.json().catch(() => ({}))) as { id_token?: string; error?: string };
    if (!res.ok || !body.id_token) throw new GoogleSignInError('failed', `Google token exchange failed: ${body.error ?? res.status}`);

    const part = body.id_token.split('.')[1];
    let claims: Record<string, unknown>;
    try {
      claims = JSON.parse(Buffer.from(part ?? '', 'base64url').toString('utf8'));
    } catch {
      throw new GoogleSignInError('failed', 'Google sent an unreadable ID token');
    }
    if (claims.aud !== this.clientId()) throw new GoogleSignInError('failed', 'ID token is for another client');
    if (!ISSUERS.has(String(claims.iss))) throw new GoogleSignInError('failed', 'ID token has the wrong issuer');
    if (typeof claims.exp !== 'number' || claims.exp * 1000 < Date.now()) throw new GoogleSignInError('failed', 'ID token has expired');
    if (claims.email_verified !== true || typeof claims.email !== 'string') {
      throw new GoogleSignInError('failed', 'Google account has no verified email');
    }

    const email = claims.email.trim().toLowerCase();
    const given = typeof claims.given_name === 'string' ? claims.given_name : '';
    const family = typeof claims.family_name === 'string' ? claims.family_name : '';
    const full = typeof claims.name === 'string' ? claims.name : '';
    return {
      sub: String(claims.sub),
      email,
      firstName: given || full.split(' ')[0] || email.split('@')[0],
      lastName: family || full.split(' ').slice(1).join(' '),
      picture: typeof claims.picture === 'string' ? claims.picture : null,
    };
  }
}
