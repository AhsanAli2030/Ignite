/**
 * Auth Guard
 * Client-side UX gate (the backend is the real boundary). Waits for the session
 * probe to settle, then redirects: unauthenticated → /login, wrong role → 403.
 */

'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { useAuthStore } from '@/lib/stores';

interface AuthGuardProps {
    children: React.ReactNode;
    requiredRoles?: string[];
}

export function AuthGuard({ children, requiredRoles }: AuthGuardProps) {
    const router = useRouter();
    const { isAuthenticated, isLoading, hasHydrated, hasAnyRole } = useAuthStore();

    const ready = hasHydrated && !isLoading;
    const roleOk = !requiredRoles || requiredRoles.length === 0 || hasAnyRole(requiredRoles);

    useEffect(() => {
        if (!ready) return;
        if (!isAuthenticated) {
            router.replace('/login');
        } else if (!roleOk) {
            router.replace('/template/system/403');
        }
    }, [ready, isAuthenticated, roleOk, router]);

    if (!ready) {
        return (
            <div className="flex h-screen items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
        );
    }

    if (!isAuthenticated || !roleOk) {
        return null;
    }

    return <>{children}</>;
}
