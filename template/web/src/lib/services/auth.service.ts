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

class AuthService {
    /** A wrong password is a 401 too: it must come back as the server's message, not be taken for an expired session. */
    async login(payload: LoginPayload): Promise<LoginResponse> {
        const response = await apiClient.post<BackendLoginResponse>('/auth/login', payload, { skipAuth: true, noRedirect: true });
        return { user: transformUser(response.user), expiresAt: response.expiresAt };
    }

    /** Establish/refresh the session from the cookie. `noRedirect` so a probe on a
     *  logged-out visitor bounces via the client guard, not a hard reload. */
    async getProfile() {
        const response = await apiClient.get<BackendMeResponse>('/auth/me', { noRedirect: true });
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
