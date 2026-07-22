/**
 * Auth Store
 * Zustand store for authentication state management
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface User {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    fullName: string;
    avatar?: string;
    roles: string[];
}

interface AuthState {
    user: User | null;
    token: string | null;
    expiresAt: number | null;
    isAuthenticated: boolean;
    isLoading: boolean;
    hasHydrated: boolean;
}

interface AuthActions {
    setUser: (user: User | null) => void;
    setToken: (token: string | null, expiresAt?: number | null) => void;
    login: (user: User, token: string, expiresAt: number) => void;
    logout: () => void;
    setLoading: (loading: boolean) => void;
    setHasHydrated: (state: boolean) => void;
    hasRole: (role: string) => boolean;
    hasAnyRole: (roles: string[]) => boolean;
    isTokenExpired: () => boolean;
}

type AuthStore = AuthState & AuthActions;

export const useAuthStore = create<AuthStore>()(
    persist(
        (set, get) => ({
            user: null,
            token: null,
            expiresAt: null,
            isAuthenticated: false,
            isLoading: true,
            hasHydrated: false,

            setUser: (user) => set({ user, isAuthenticated: !!user }),

            setToken: (token, expiresAt = null) => {
                set({ token, expiresAt });
                if (typeof window !== 'undefined') {
                    if (token) {
                        localStorage.setItem('authToken', token);
                    } else {
                        localStorage.removeItem('authToken');
                    }
                }
            },

            login: (user, token, expiresAt) => {
                set({ user, token, expiresAt, isAuthenticated: true, isLoading: false });
                if (typeof window !== 'undefined') {
                    localStorage.setItem('authToken', token);
                }
            },

            logout: () => {
                set({ user: null, token: null, expiresAt: null, isAuthenticated: false });
                if (typeof window !== 'undefined') {
                    localStorage.removeItem('authToken');
                }
            },

            setLoading: (isLoading) => set({ isLoading }),

            setHasHydrated: (hasHydrated) => set({ hasHydrated, isLoading: false }),

            hasRole: (role) => {
                const { user } = get();
                return user?.roles?.includes(role) ?? false;
            },

            hasAnyRole: (roles) => {
                const { user } = get();
                return roles.some((role) => user?.roles?.includes(role)) ?? false;
            },

            isTokenExpired: () => {
                const { expiresAt } = get();
                if (!expiresAt) return true;
                return Date.now() >= expiresAt;
            },
        }),
        {
            name: 'auth-storage',
            partialize: (state) => ({
                user: state.user,
                token: state.token,
                expiresAt: state.expiresAt,
                isAuthenticated: state.isAuthenticated,
            }),
            onRehydrateStorage: () => (state) => {
                state?.setHasHydrated(true);
            },
        }
    )
);
