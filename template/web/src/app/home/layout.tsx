/**
 * Home Layout — the real, authenticated app. AuthProvider establishes the
 * session from the cookie; AuthGuard requires a signed-in user (→ /login).
 */

'use client';

import { AuthGuard, AuthProvider } from '@/components/auth';
import { HomeShell } from '@/components/home/home-shell';

export default function HomeLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <AuthGuard>
        <HomeShell>{children}</HomeShell>
      </AuthGuard>
    </AuthProvider>
  );
}
