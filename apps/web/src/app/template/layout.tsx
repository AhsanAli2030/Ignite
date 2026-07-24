/**
 * Dashboard Layout
 * Wraps every authenticated page in the premium app shell.
 */

'use client';

import { AuthGuard, AuthProvider } from '@/components/auth';
import { ErrorBoundary } from '@/components/common';
import { AppShell } from '@/components/shell/app-shell';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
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
