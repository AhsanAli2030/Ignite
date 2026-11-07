/**
 * Auth Store
 * Zustand store for the authenticated user. The session itself lives in httpOnly
 * cookies (not readable here) — the server is the source of truth via /auth/me
 * (see AuthProvider). `user` is persisted only for instant menu/role UX on load.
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
    isAuthenticated: boolean;
    isLoading: boolean;
    hasHydrated: boolean;
    /** The person chose Sign out (not persisted): signing in again needs no return address. */
    leftOnPurpose: boolean;
}

interface AuthActions {
    setUser: (user: User | null) => void;
    login: (user: User) => void;
    logout: () => void;
    setLoading: (loading: boolean) => void;
    setHasHydrated: (state: boolean) => void;
    hasRole: (role: string) => boolean;
    hasAnyRole: (roles: string[]) => boolean;
}

type AuthStore = AuthState & AuthActions;

export const useAuthStore = create<AuthStore>()(
    persist(
        (set, get) => ({
            user: null,
            isAuthenticated: false,
            isLoading: true,
            hasHydrated: false,
            leftOnPurpose: false,

            setUser: (user) => set({ user, isAuthenticated: !!user, ...(user ? { leftOnPurpose: false } : {}) }),

            login: (user) => set({ user, isAuthenticated: true, isLoading: false, leftOnPurpose: false }),

            logout: () => set({ user: null, isAuthenticated: false, leftOnPurpose: true }),

            setLoading: (isLoading) => set({ isLoading }),

            // Persist finished — does NOT clear isLoading; AuthProvider owns that
            // after it confirms the session with /auth/me.
            setHasHydrated: (hasHydrated) => set({ hasHydrated }),

            hasRole: (role) => get().user?.roles?.includes(role) ?? false,

            hasAnyRole: (roles) => {
                const user = get().user;
                return roles.some((role) => user?.roles?.includes(role) ?? false);
            },
        }),
        {
            name: 'auth-storage',
            partialize: (state) => ({ user: state.user, isAuthenticated: state.isAuthenticated }),
            onRehydrateStorage: () => (state) => {
                state?.setHasHydrated(true);
            },
        }
    )
);
