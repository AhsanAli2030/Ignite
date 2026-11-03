/**
 * (workspace) — the signed-in frame without Studio's top bar or a project's header: the Preview's workspace takes
 * the whole window (it has its own slim bar, with the way back to the project).
 */

'use client';

import { AuthGuard, AuthProvider } from '@/components/auth';
import { ErrorBoundary } from '@/components/common';

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <AuthGuard>
        <main id="main" className="h-dvh overflow-hidden bg-background">
          <ErrorBoundary>{children}</ErrorBoundary>
        </main>
      </AuthGuard>
    </AuthProvider>
  );
}
