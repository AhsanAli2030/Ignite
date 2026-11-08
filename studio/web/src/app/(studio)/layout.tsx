/**
 * (studio): the signed-in app. The session gate only; each page brings its own head (the workspace its top bar, Home and
 * Settings the page head).
 */

'use client';

import { AuthGuard, AuthProvider } from '@/components/auth';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';

export default function StudioLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <AuthGuard>
        <main id="main">
          <ErrorBoundary>{children}</ErrorBoundary>
        </main>
      </AuthGuard>
    </AuthProvider>
  );
}
