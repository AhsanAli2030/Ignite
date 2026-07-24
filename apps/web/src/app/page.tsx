/**
 * Root Page
 * Redirects to dashboard or login based on auth state
 */

'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/lib/stores';
import { Loader2 } from 'lucide-react';

export default function RootPage() {
  const router = useRouter();
  const { isAuthenticated, hasHydrated } = useAuthStore();

  useEffect(() => {
    if (!hasHydrated) return;
    // Persisted state may be stale; if authenticated we land on the template,
    // where AuthProvider revalidates against the cookie via /auth/me.
    router.replace(isAuthenticated ? '/template/dashboard' : '/login');
  }, [hasHydrated, isAuthenticated, router]);

  return (
    <div className="flex h-screen items-center justify-center">
      <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
    </div>
  );
}
