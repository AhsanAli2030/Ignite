/**
 * App Shell — the "workshop at night" premium shell for the authenticated app.
 * Side rail + top bar + IDE status bar, wrapping every dashboard page.
 */

'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Space_Grotesk } from 'next/font/google';
import { useTheme } from 'next-themes';
import { Bell, ChevronDown, GitBranch, LogOut, Menu, Moon, Search, Settings, Sun, X, Zap } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { getMenuSectionsForRoles } from '@/config';
import { useAuthStore } from '@/lib/stores';
import s from './shell.module.css';

const display = Space_Grotesk({ subsets: ['latin'], weight: ['500', '700'], variable: '--font-nd-display' });

const statusBar = {
  systems: 'All systems normal',
  branch: 'main',
  build: '#482',
  version: 'v2.4.1',
  apiLatency: '38ms',
  region: 'fra1',
};

const sections = getMenuSectionsForRoles(['ADMIN', 'USER']);

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav className="flex flex-col gap-6">
      {sections.map((section) => (
        <div key={section.id}>
          <p className="mb-2 px-3 font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--nd-faint)]">
            {section.label}
          </p>
          <ul className="flex flex-col gap-0.5">
            {section.items.map((item) => {
              const active = pathname === item.path;
              return (
                <li key={item.id}>
                  <Link
                    href={item.path}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    className={
                      active
                        ? 'flex items-center gap-2.5 rounded-lg bg-[var(--nd-copper-soft)] px-3 py-1.5 text-sm font-medium text-[var(--nd-copper)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--nd-copper)]'
                        : 'flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-sm text-[var(--nd-muted)] outline-none transition-colors hover:bg-[var(--nd-copper-soft)] hover:text-[var(--nd-text)] focus-visible:ring-2 focus-visible:ring-[var(--nd-copper)]'
                    }
                  >
                    <item.icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                    <span className="truncate">{item.label}</span>
                    {active && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-[var(--nd-copper)]" />}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Wordmark() {
  return (
    <Link
      href="/dashboard"
      className="flex items-center gap-2.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[var(--nd-copper)]"
    >
      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--nd-copper)] font-mono text-sm font-bold text-white shadow-[0_2px_8px_-2px_var(--nd-copper)]">
        {'</>'}
      </div>
      <div className="leading-tight">
        <p className="font-[family-name:var(--font-nd-display)] text-[15px] font-bold tracking-tight">CodeCraft</p>
        <p className="font-mono text-[9px] uppercase tracking-[0.22em] text-[var(--nd-faint)]">UI · v2.4</p>
      </div>
    </Link>
  );
}

function SideRail() {
  return (
    <aside className="hidden w-60 shrink-0 flex-col border-r border-[var(--nd-border)] bg-[var(--nd-surface)] lg:flex">
      <div className="flex h-16 items-center border-b border-[var(--nd-border)] px-5">
        <Wordmark />
      </div>
      <div className="flex-1 overflow-y-auto px-3 py-5">
        <NavLinks />
      </div>
    </aside>
  );
}

function TopBar() {
  const { resolvedTheme, setTheme } = useTheme();
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const router = useRouter();
  const { user, logout } = useAuthStore();

  const fullName = user?.fullName || [user?.firstName, user?.lastName].filter(Boolean).join(' ') || 'Guest';
  const initials =
    `${user?.firstName?.[0] ?? ''}${user?.lastName?.[0] ?? ''}`.toUpperCase() || fullName.slice(0, 2).toUpperCase();
  const roleLabel = user?.roles?.includes('ADMIN') ? 'admin' : user?.roles?.length ? 'member' : 'guest';

  const handleLogout = () => {
    logout();
    router.replace('/login');
  };

  return (
    <>
      <header className="flex h-16 shrink-0 items-center gap-3 border-b border-[var(--nd-border)] bg-[var(--nd-surface)] px-4 sm:px-6">
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label="Open navigation"
          className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--nd-muted)] outline-none hover:bg-[var(--nd-copper-soft)] hover:text-[var(--nd-text)] focus-visible:ring-2 focus-visible:ring-[var(--nd-copper)] lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="lg:hidden">
          <Wordmark />
        </div>

        <button
          type="button"
          className="ml-auto hidden h-9 w-64 items-center gap-2 rounded-lg border border-[var(--nd-border)] bg-[var(--nd-bg)] px-3 text-sm text-[var(--nd-faint)] outline-none transition-colors hover:border-[var(--nd-border-strong)] focus-visible:ring-2 focus-visible:ring-[var(--nd-copper)] sm:flex"
        >
          <Search className="h-3.5 w-3.5" />
          <span>Search</span>
          <kbd className="ml-auto rounded border border-[var(--nd-border)] bg-[var(--nd-surface)] px-1.5 font-mono text-[10px] text-[var(--nd-faint)]">
            ⌘K
          </kbd>
        </button>

        <button
          type="button"
          aria-label="Notifications"
          className="relative ml-auto flex h-9 w-9 items-center justify-center rounded-lg text-[var(--nd-muted)] outline-none hover:bg-[var(--nd-copper-soft)] hover:text-[var(--nd-text)] focus-visible:ring-2 focus-visible:ring-[var(--nd-copper)] sm:ml-0"
        >
          <Bell className="h-[18px] w-[18px]" strokeWidth={1.75} />
          <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-[var(--nd-copper)]" />
        </button>

        <button
          type="button"
          aria-label="Toggle theme"
          onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--nd-muted)] outline-none hover:bg-[var(--nd-copper-soft)] hover:text-[var(--nd-text)] focus-visible:ring-2 focus-visible:ring-[var(--nd-copper)]"
        >
          <Sun className="h-[18px] w-[18px] dark:hidden" strokeWidth={1.75} />
          <Moon className="hidden h-[18px] w-[18px] dark:block" strokeWidth={1.75} />
        </button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Account menu"
              className="flex h-9 items-center gap-2.5 rounded-lg border border-[var(--nd-border)] py-1 pl-1 pr-2.5 outline-none transition-colors hover:border-[var(--nd-border-strong)] focus-visible:ring-2 focus-visible:ring-[var(--nd-copper)]"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[var(--nd-copper-soft)] font-mono text-xs font-semibold text-[var(--nd-copper)]">
                {initials}
              </span>
              <span className="hidden leading-tight md:block">
                <span className="block text-xs font-medium text-[var(--nd-text)]">{fullName}</span>
                <span className="block font-mono text-[10px] text-[var(--nd-faint)]">{roleLabel}</span>
              </span>
              <ChevronDown className="hidden h-3.5 w-3.5 text-[var(--nd-faint)] md:block" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuLabel>
              <p className="text-sm font-medium">{fullName}</p>
              {user?.email && <p className="text-xs font-normal text-muted-foreground">{user.email}</p>}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/settings">
                <Settings className="mr-2 h-4 w-4" />
                Settings
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={handleLogout}>
              <LogOut className="mr-2 h-4 w-4" />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setDrawerOpen(false)}
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
          />
          <div className="absolute inset-y-0 left-0 flex w-72 flex-col bg-[var(--nd-surface)] shadow-2xl">
            <div className="flex h-16 items-center justify-between border-b border-[var(--nd-border)] px-5">
              <Wordmark />
              <button
                type="button"
                aria-label="Close navigation"
                onClick={() => setDrawerOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--nd-muted)] hover:bg-[var(--nd-copper-soft)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-3 py-5">
              <NavLinks onNavigate={() => setDrawerOpen(false)} />
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function StatusBar() {
  return (
    <footer className="flex h-8 shrink-0 items-center gap-4 overflow-x-auto border-t border-[var(--nd-border)] bg-[var(--nd-surface)] px-4 font-mono text-[11px] text-[var(--nd-muted)] sm:px-6">
      <span className="flex items-center gap-2 whitespace-nowrap">
        <span className={`h-2 w-2 rounded-full bg-[var(--nd-emerald)] ${s.pulse}`} />
        <span className="text-[var(--nd-emerald)]">{statusBar.systems}</span>
      </span>
      <span className="flex items-center gap-1.5 whitespace-nowrap">
        <GitBranch className="h-3 w-3" />
        {statusBar.branch} · {statusBar.build}
      </span>
      <span className="whitespace-nowrap">{statusBar.version}</span>
      <span className="ml-auto flex items-center gap-1.5 whitespace-nowrap">
        <Zap className="h-3 w-3 text-[var(--nd-copper)]" />
        api {statusBar.apiLatency} · {statusBar.region}
      </span>
    </footer>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${s.root} ${display.variable} flex h-screen overflow-hidden font-sans antialiased`}>
      <SideRail />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        <main className="flex-1 overflow-y-auto bg-[var(--nd-bg)]">{children}</main>
        <StatusBar />
      </div>
    </div>
  );
}
