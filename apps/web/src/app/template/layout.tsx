/**
 * Dashboard Layout
 * Wraps every authenticated page in the premium app shell.
 */

'use client';

import { AuthProvider } from '@/components/auth';
import { ErrorBoundary } from '@/components/common';
import { AppShell } from '@/components/shell/app-shell';

/**
 * /template is the PUBLIC design showcase — no auth gate. AuthProvider still
 * runs so a signed-in user is reflected in the shell, but visitors aren't
 * redirected. The real, gated app lives under /home.
 */
export default function TemplateLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <AppShell>
        <ErrorBoundary>{children}</ErrorBoundary>
      </AppShell>
    </AuthProvider>
  );
}
