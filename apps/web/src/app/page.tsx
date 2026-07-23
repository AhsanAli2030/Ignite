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
  const { isAuthenticated, isLoading, isTokenExpired, logout } = useAuthStore();

  useEffect(() => {
    if (!isLoading) {
      if (isAuthenticated && isTokenExpired()) {
        logout();
        router.replace('/login');
        return;
      }
      if (isAuthenticated) {
        router.replace('/template/dashboard');
      } else {
        router.replace('/login');
      }
    }
  }, [isAuthenticated, isLoading, isTokenExpired, logout, router]);

  return (
    <div className="flex h-screen items-center justify-center">
      <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
    </div>
  );
}
