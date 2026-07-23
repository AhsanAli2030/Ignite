/**
 * Dashboard Layout
 * Wraps every authenticated page in the premium app shell.
 */

'use client';

import { AuthGuard } from '@/components/auth';
import { ErrorBoundary } from '@/components/common';
import { AppShell } from '@/components/shell/app-shell';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard>
      <AppShell>
        <ErrorBoundary>{children}</ErrorBoundary>
      </AppShell>
    </AuthGuard>
  );
}
