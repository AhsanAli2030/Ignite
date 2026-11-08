/**
 * Auth Guard
 * Client-side UX gate (the backend is the real boundary). Waits for the session
 * probe to settle, then redirects: unauthenticated → /login (keeping the page for after), wrong role → 403.
 */

'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { signInHref } from '@/lib/services/session';
import { useAuthStore } from '@/lib/stores';
import './auth-wait.css';

interface AuthGuardProps {
    children: React.ReactNode;
    requiredRoles?: string[];
}

export function AuthGuard({ children, requiredRoles }: AuthGuardProps) {
    const router = useRouter();
    const { isAuthenticated, isLoading, hasHydrated, hasAnyRole, leftOnPurpose } = useAuthStore();

    const ready = hasHydrated && !isLoading;
    const roleOk = !requiredRoles || requiredRoles.length === 0 || hasAnyRole(requiredRoles);

    useEffect(() => {
        if (!ready) return;
        if (!isAuthenticated) {
            router.replace(leftOnPurpose ? '/login' : signInHref());   // a session that ended brings them back to the page; Sign out does not
        } else if (!roleOk) {
            router.replace('/');
        }
    }, [ready, isAuthenticated, roleOk, leftOnPurpose, router]);

    if (!ready) {
        return (
            <div className="s-auth-wait" role="status">
                <span className="s-auth-wait__in"><span className="k-spinner" aria-hidden="true" /></span>
                <span className="k-sr">Loading</span>
            </div>
        );
    }

    if (!isAuthenticated || !roleOk) {
        return null;
    }

    return <>{children}</>;
}
