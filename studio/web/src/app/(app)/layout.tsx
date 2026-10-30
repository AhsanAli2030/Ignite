/**
 * (app) — the signed-in frame: the session gate, then STUDIO's top bar over the page.
 */

'use client';

import { AuthGuard, AuthProvider } from '@/components/auth';
import { ErrorBoundary } from '@/components/common';
import { TopBar } from '@/components/studio/shell/top-bar';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <AuthGuard>
        <div className="min-h-dvh bg-background">
          <TopBar />
          <main id="main">
            <ErrorBoundary>{children}</ErrorBoundary>
          </main>
        </div>
      </AuthGuard>
    </AuthProvider>
  );
}
