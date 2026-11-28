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
import { toast } from 'sonner';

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

    // One browser keeps one session per app: signing in as someone else in another tab replaces this tab's session too.
    // Follow it, on focus and as soon as another tab signs in, so a page is never shown to one person while its requests
    // go out as another (an admin's edit page answered "Not permitted" because the session had become a student's).
    useEffect(() => {
        const recheck = () => {
            authService
                .getProfile()
                .then((user) => {
                    const was = useAuthStore.getState().user;
                    if (was?.id === user?.id && was?.roles?.join() === user?.roles?.join()) return;
                    setUser(user);
                    if (was && user) toast.info(`You're now signed in as ${user.fullName || user.email}`);
                })
                .catch(() => {});
        };
        const onVisible = () => {
            if (document.visibilityState === 'visible') recheck();
        };
        const onStorage = (e: StorageEvent) => {
            if (e.key === 'auth-storage') recheck();
        };
        window.addEventListener('focus', recheck);
        document.addEventListener('visibilitychange', onVisible);
        window.addEventListener('storage', onStorage);
        return () => {
            window.removeEventListener('focus', recheck);
            document.removeEventListener('visibilitychange', onVisible);
            window.removeEventListener('storage', onStorage);
        };
    }, [setUser]);

    return <>{children}</>;
}
