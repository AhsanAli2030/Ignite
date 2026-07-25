/**
 * Auth Provider
 * On mount, establishes the session from the httpOnly cookie via /auth/me
 * (the server is the source of truth). Refreshes the persisted user + roles and
 * clears `isLoading`. Mount ABOVE AuthGuard so it runs while the guard shows its
 * loader.
 */

'use client';

import { useEffect } from 'react';
import { authService } from '@/lib/services/auth.service';
import { useAuthStore } from '@/lib/stores';

export function AuthProvider({ children }: { children: React.ReactNode }) {
    const setUser = useAuthStore((s) => s.setUser);
    const setLoading = useAuthStore((s) => s.setLoading);

    useEffect(() => {
        let active = true;
        setLoading(true);
        authService
            .getProfile()
            .then((user) => {
                if (active) setUser(user);
            })
            .catch(() => {
                if (active) setUser(null);
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [setUser, setLoading]);

    return <>{children}</>;
}
