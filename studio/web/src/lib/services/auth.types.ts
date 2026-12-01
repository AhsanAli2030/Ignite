/**
 * Auth Types — the flat contract the NestJS API returns.
 * Access/refresh tokens live in httpOnly cookies, so no token appears here.
 */

import { User } from '@/lib/stores/auth.store';

/** Login request payload */
export interface LoginPayload {
    email: string;
    password: string;
}

/** Register request payload (no backend endpoint yet — reserved). */
export interface RegisterPayload {
    email: string;
    password: string;
    firstName: string;
    lastName: string;
}

/** User as returned by the API (already flattened; `roles` is the seam for future permissions). */
export interface BackendUser {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    fullName?: string;
    avatarUrl?: string | null;
    roles: string[];
}

/** /auth/login and /auth/refresh response body (token is set as a cookie, not returned). */
export interface BackendLoginResponse {
    user: BackendUser;
    expiresAt: number;
}

/** /auth/me response body. */
export interface BackendMeResponse {
    user: BackendUser;
}

/** Normalized login response for the frontend. */
export interface LoginResponse {
    user: User;
    expiresAt: number;
}

/** Map the API user onto the store's User (near-identity — kept as the single seam). */
export function transformUser(backendUser: BackendUser): User {
    return {
        id: backendUser.id,
        email: backendUser.email,
        firstName: backendUser.firstName,
        lastName: backendUser.lastName,
        fullName: backendUser.fullName || `${backendUser.firstName} ${backendUser.lastName}`.trim(),
        avatar: backendUser.avatarUrl ?? undefined,
        roles: backendUser.roles,
    };
}
