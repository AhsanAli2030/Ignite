/**
 * Dashboard Layout
 * Main layout wrapper supporting both vertical sidebar and horizontal navbar
 */

'use client';

import { SidebarProvider, SidebarInset, SidebarTrigger } from '@/components/ui/sidebar';
import { AppSidebar } from '@/components/app-sidebar';
import { AppNavbar } from '@/components/app-navbar';
import { Separator } from '@/components/ui/separator';
import { AuthGuard } from '@/components/auth';
import { ThemeToggle } from '@/components/theme';
import { ErrorBoundary } from '@/components/common';
import { useLayoutStore } from '@/lib/stores';

interface DashboardLayoutProps {
  children: React.ReactNode;
}

export default function DashboardLayout({ children }: DashboardLayoutProps) {
  const { layoutMode, hasHydrated } = useLayoutStore();

  // Prevent flash of wrong layout during hydration
  if (!hasHydrated) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    );
  }

  return (
    <AuthGuard>
      {layoutMode === 'vertical' ? (
        // Vertical Sidebar Layout
        <SidebarProvider>
          <AppSidebar />
          <SidebarInset>
            <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
              <SidebarTrigger className="-ml-1" />
              <Separator orientation="vertical" className="mr-2 h-4" />
              <div className="flex-1" />
              <ThemeToggle />
            </header>
            <main className="flex-1 overflow-auto">
              <ErrorBoundary>{children}</ErrorBoundary>
            </main>
          </SidebarInset>
        </SidebarProvider>
      ) : (
        // Horizontal Navbar Layout
        <div className="flex min-h-screen flex-col">
          <AppNavbar />
          <main className="flex-1 overflow-auto">
            <ErrorBoundary>{children}</ErrorBoundary>
          </main>
        </div>
      )}
    </AuthGuard>
  );
}
