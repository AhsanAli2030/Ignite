/**
 * Auth Provider
 * On mount, establishes the session from the httpOnly cookie via /auth/me
 * (the server is the source of truth). Refreshes the persisted user + roles and
 * clears `isLoading`. Mount ABOVE AuthGuard so it runs while the guard shows its
 * loader.
 *
 * Only the server saying "no session" (a 401) signs the person out. An API that
 * is restarting or unreachable is asked again with backoff (1 s, 2 s, 4 s … 30 s),
 * and the remembered user keeps working meanwhile.
 */

'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { authService } from '@/lib/services/auth.service';
import { useAuthStore } from '@/lib/stores';
import { arrived } from '@/lib/studio/person';

export function AuthProvider({ children }: { children: React.ReactNode }) {
    const setUser = useAuthStore((s) => s.setUser);
    const setLoading = useAuthStore((s) => s.setLoading);
    const qc = useQueryClient();

    useEffect(() => {
        let active = true;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const probe = (attempt: number) => {
            authService
                .getProfile()
                .then((user) => {
                    if (!active) return;
                    arrived(qc, user.id);   // the session the server knows is the person this tab belongs to (what another person left here goes)
                    setUser(user);
                    setLoading(false);
                })
                .catch((e: unknown) => {
                    if (!active) return;
                    if ((e as { status?: number } | null)?.status === 401) {
                        setUser(null);
                        setLoading(false);
                        return;
                    }
                    if (useAuthStore.getState().user) setLoading(false);
                    timer = setTimeout(() => probe(attempt + 1), Math.min(30_000, 1000 * 2 ** attempt));
                });
        };
        setLoading(true);
        probe(0);
        return () => {
            active = false;
            clearTimeout(timer);
        };
    }, [setUser, setLoading, qc]);

    return <>{children}</>;
}
