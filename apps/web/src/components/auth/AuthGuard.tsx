/**
 * Auth Guard
 * Protects routes that require authentication
 */

'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/lib/stores';
import { Loader2 } from 'lucide-react';

interface AuthGuardProps {
    children: React.ReactNode;
    requiredRoles?: string[];
}

export function AuthGuard({ children, requiredRoles }: AuthGuardProps) {
    const router = useRouter();
    const { isAuthenticated, isLoading, hasHydrated, hasAnyRole, isTokenExpired, logout } = useAuthStore();
    const sessionExpired = hasHydrated && isAuthenticated && isTokenExpired();

    useEffect(() => {
        if (sessionExpired) {
            logout();
        }
    }, [logout, sessionExpired]);

    useEffect(() => {
        if (!hasHydrated || isLoading) {
            return;
        }
        if (!isAuthenticated || sessionExpired) {
            router.replace('/login');
        }
    }, [hasHydrated, isAuthenticated, isLoading, router, sessionExpired]);

    useEffect(() => {
        if (!hasHydrated || isLoading || sessionExpired) {
            return;
        }
        if (isAuthenticated && requiredRoles && requiredRoles.length > 0) {
            if (!hasAnyRole(requiredRoles)) {
                router.replace('/template/dashboard');
            }
        }
    }, [hasAnyRole, hasHydrated, isAuthenticated, isLoading, requiredRoles, router, sessionExpired]);

    if (!hasHydrated || isLoading) {
        return (
            <div className="flex h-screen items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
        );
    }

    if (!isAuthenticated || sessionExpired) {
        return null;
    }

    if (requiredRoles && requiredRoles.length > 0 && !hasAnyRole(requiredRoles)) {
        return null;
    }

    return <>{children}</>;
}
