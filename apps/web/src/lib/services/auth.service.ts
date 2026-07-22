/**
 * Auth Service
 * Handles authentication API calls
 */

import { apiClient } from './api-client';
import {
    LoginPayload,
    RegisterPayload,
    BackendLoginResponse,
    BackendUser,
    LoginResponse,
    transformUser,
} from './auth.types';

class AuthService {
    async login(payload: LoginPayload): Promise<LoginResponse> {
        const response = await apiClient.post<BackendLoginResponse>('/auth/login', payload);
        return {
            user: transformUser(response.user),
            accessToken: response.accessToken,
            expiresAt: response.expiresAt,
        };
    }

    async register(payload: RegisterPayload): Promise<LoginResponse> {
        const response = await apiClient.post<BackendLoginResponse>('/auth/register', payload);
        return {
            user: transformUser(response.user),
            accessToken: response.accessToken,
            expiresAt: response.expiresAt,
        };
    }

    async getProfile() {
        const backendUser = await apiClient.get<BackendUser>('/auth/me');
        return transformUser(backendUser);
    }

    async logout(): Promise<void> {
        try {
            await apiClient.post('/auth/logout');
        } catch {
            // Ignore logout errors
        }
    }
}

export const authService = new AuthService();
