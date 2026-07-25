/**
 * (app) — the assembled product frame. Gated (AuthProvider + AuthGuard) and
 * wrapped in the rich AppShell whose nav/header come from the module registry.
 * This is the frame the chassis skeleton provides; installed modules mount here.
 */

'use client';

import { AuthGuard, AuthProvider } from '@/components/auth';
import { ErrorBoundary } from '@/components/common';
import { AppShell } from '@/components/shell/app-shell';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <AuthGuard>
        <AppShell>
          <ErrorBoundary>{children}</ErrorBoundary>
        </AppShell>
      </AuthGuard>
    </AuthProvider>
  );
}
