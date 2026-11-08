/**
 * Auth Service — cookie-based auth API calls.
 * Tokens are set/cleared by the server as httpOnly cookies; these methods only
 * exchange the user payload.
 */

import { apiClient } from './api-client';
import {
    BackendLoginResponse,
    BackendMeResponse,
    LoginPayload,
    LoginResponse,
    transformUser,
} from './auth.types';

/** Sign in answers fast: silence this long is "not answering", and the form is free again with what was typed. */
const LOGIN_WAIT_MS = 15_000;
/** The session probe on load answers fast too. A server that holds the connection and never replies would keep the loader up for ever, and the remembered person out of the app: after this the probe fails as "not answering" and AuthProvider asks again with backoff, the remembered user working meanwhile. */
const PROBE_WAIT_MS = 15_000;

class AuthService {
    async login(payload: LoginPayload): Promise<LoginResponse> {
        const response = await apiClient.post<BackendLoginResponse>('/auth/login', payload, { skipAuth: true, timeoutMs: LOGIN_WAIT_MS });
        return { user: transformUser(response.user), expiresAt: response.expiresAt };
    }

    /** Establish/refresh the session from the cookie. `noRedirect` so a probe on a
     *  logged-out visitor bounces via the client guard, not a hard reload. */
    async getProfile() {
        const response = await apiClient.get<BackendMeResponse>('/auth/me', { noRedirect: true, timeoutMs: PROBE_WAIT_MS });
        return transformUser(response.user);
    }

    async logout(): Promise<void> {
        try {
            await apiClient.post('/auth/logout', undefined, { skipAuth: true });
        } catch {
            // Ignore — cookies are cleared server-side regardless.
        }
    }
}

export const authService = new AuthService();
