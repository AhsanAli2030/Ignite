/**
 * App Shell — the "workshop at night" premium shell for the authenticated app.
 * Side rail + top bar + IDE status bar, wrapping every dashboard page.
 * Built on shadcn <Button> + the unified design tokens (globals.css).
 */

'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Space_Grotesk } from 'next/font/google';
import { useTheme } from 'next-themes';
import { Bell, ChevronDown, GitBranch, LogOut, Menu, Moon, PanelLeft, PanelLeftClose, Search, Settings, ShoppingBag, Sun, X, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useMounted } from '@/lib/hooks';
import { authService } from '@/lib/services/auth.service';
import { selectCartCount, useCartStore } from '@/lib/stores';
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

/** Shared hover treatment for the shell's ghost icon buttons — on-brand copper tint. */
const ghostHover = 'text-muted-foreground rounded-lg hover:bg-primary-soft hover:text-foreground';

/** Cart icon + live item-count badge, linking to the cart. */
function CartButton() {
  const mounted = useMounted();
  const count = useCartStore(selectCartCount);
  return (
    <Button variant="ghost" size="icon" aria-label="Cart" asChild className={`relative ${ghostHover}`}>
      <Link href="/template/apps/cart">
        <ShoppingBag className="h-[18px] w-[18px]" strokeWidth={1.75} />
        {mounted && count > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
            {count > 99 ? '99+' : count}
          </span>
        )}
      </Link>
    </Button>
  );
}

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  // /template is a public design showcase — show every section regardless of auth.
  const sections = React.useMemo(() => getMenuSectionsForRoles(['ADMIN', 'USER']), []);
  return (
    <nav className="flex flex-col gap-6">
      {sections.map((section) => (
        <div key={section.id}>
          <p className="mb-2 px-3 font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-faint">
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
                        ? 'flex items-center gap-2.5 rounded-lg bg-primary-soft px-3 py-1.5 text-sm font-medium text-primary outline-none focus-visible:ring-2 focus-visible:ring-primary'
                        : 'flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-sm text-muted-foreground outline-none transition-colors hover:bg-primary-soft hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary'
                    }
                  >
                    <item.icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                    <span className="truncate">{item.label}</span>
                    {active && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-primary" />}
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
      href="/template/dashboard"
      className="flex items-center gap-2.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary font-mono text-sm font-bold text-primary-foreground shadow-[0_2px_8px_-2px_var(--primary)]">
        {'</>'}
      </div>
      <div className="leading-tight">
        <p className="font-[family-name:var(--font-nd-display)] text-[15px] font-bold tracking-tight">CodeCraft</p>
        <p className="font-mono text-[9px] uppercase tracking-[0.22em] text-faint">UI · v2.4</p>
      </div>
    </Link>
  );
}

function SideRail({ collapsed }: { collapsed: boolean }) {
  return (
    <aside
      className={`${collapsed ? 'hidden' : 'hidden lg:flex'} w-60 shrink-0 flex-col border-r border-border bg-card`}
    >
      <div className="flex h-16 items-center border-b border-border px-5">
        <Wordmark />
      </div>
      <div className="flex-1 overflow-y-auto px-3 py-5">
        <NavLinks />
      </div>
    </aside>
  );
}

function TopBar({ railCollapsed, onToggleRail }: { railCollapsed: boolean; onToggleRail: () => void }) {
  const { resolvedTheme, setTheme } = useTheme();
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const router = useRouter();
  const { user, logout } = useAuthStore();

  const fullName = user?.fullName || [user?.firstName, user?.lastName].filter(Boolean).join(' ') || 'Guest';
  const initials =
    `${user?.firstName?.[0] ?? ''}${user?.lastName?.[0] ?? ''}`.toUpperCase() || fullName.slice(0, 2).toUpperCase();
  const roleLabel = user?.roles?.includes('ADMIN') ? 'admin' : user?.roles?.length ? 'member' : 'guest';

  const handleLogout = async () => {
    await authService.logout(); // revoke refresh + clear cookies server-side
    logout();
    router.replace('/login');
  };

  return (
    <>
      <header className="flex h-16 shrink-0 items-center gap-3 border-b border-border bg-card px-4 sm:px-6">
        {/* desktop: collapse / show the side rail */}
        <Button
          variant="ghost"
          size="icon"
          onClick={onToggleRail}
          aria-label={railCollapsed ? 'Show sidebar' : 'Hide sidebar'}
          title={railCollapsed ? 'Show sidebar' : 'Hide sidebar'}
          aria-pressed={railCollapsed}
          className={`${ghostHover} hidden lg:flex`}
        >
          {railCollapsed ? <PanelLeft className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
        </Button>

        {/* mobile: open the nav drawer */}
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setDrawerOpen(true)}
          aria-label="Open navigation"
          className={`${ghostHover} lg:hidden`}
        >
          <Menu className="h-5 w-5" />
        </Button>

        <div className={railCollapsed ? '' : 'lg:hidden'}>
          <Wordmark />
        </div>

        <Button
          variant="outline"
          aria-label="Search"
          className="ml-auto hidden h-9 w-64 justify-start gap-2 rounded-lg border-border bg-background px-3 text-sm font-normal text-faint hover:border-border-strong hover:bg-background sm:flex"
        >
          <Search className="h-3.5 w-3.5" />
          <span>Search</span>
          <kbd className="ml-auto rounded border border-border bg-card px-1.5 font-mono text-[10px] text-faint">
            ⌘K
          </kbd>
        </Button>

        <Button
          variant="ghost"
          size="icon"
          aria-label="Notifications"
          className={`relative ml-auto ${ghostHover} sm:ml-0`}
        >
          <Bell className="h-[18px] w-[18px]" strokeWidth={1.75} />
          <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-primary" />
        </Button>

        <CartButton />

        <Button
          variant="ghost"
          size="icon"
          aria-label="Toggle theme"
          onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
          className={ghostHover}
        >
          <Sun className="h-[18px] w-[18px] dark:hidden" strokeWidth={1.75} />
          <Moon className="hidden h-[18px] w-[18px] dark:block" strokeWidth={1.75} />
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              aria-label="Account menu"
              className="h-9 gap-2.5 rounded-lg border-border py-1 pl-1 pr-2.5 hover:border-border-strong hover:bg-transparent"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-md bg-primary-soft font-mono text-xs font-semibold text-primary">
                {initials}
              </span>
              <span className="hidden leading-tight md:block">
                <span className="block text-xs font-medium text-foreground">{fullName}</span>
                <span className="block font-mono text-[10px] text-faint">{roleLabel}</span>
              </span>
              <ChevronDown className="hidden h-3.5 w-3.5 text-faint md:block" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuLabel>
              <p className="text-sm font-medium">{fullName}</p>
              {user?.email && <p className="text-xs font-normal text-muted-foreground">{user.email}</p>}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/template/settings">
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
          <div className="absolute inset-y-0 left-0 flex w-72 flex-col bg-card shadow-2xl">
            <div className="flex h-16 items-center justify-between border-b border-border px-5">
              <Wordmark />
              <Button
                variant="ghost"
                size="icon"
                aria-label="Close navigation"
                onClick={() => setDrawerOpen(false)}
                className={ghostHover}
              >
                <X className="h-5 w-5" />
              </Button>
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
    <footer className="flex h-8 shrink-0 items-center gap-4 overflow-x-auto border-t border-border bg-card px-4 font-mono text-[11px] text-muted-foreground sm:px-6">
      <span className="flex items-center gap-2 whitespace-nowrap">
        <span className={`h-2 w-2 rounded-full bg-success ${s.pulse}`} />
        <span className="text-success">{statusBar.systems}</span>
      </span>
      <span className="flex items-center gap-1.5 whitespace-nowrap">
        <GitBranch className="h-3 w-3" />
        {statusBar.branch} · {statusBar.build}
      </span>
      <span className="whitespace-nowrap">{statusBar.version}</span>
      <span className="ml-auto flex items-center gap-1.5 whitespace-nowrap">
        <Zap className="h-3 w-3 text-primary" />
        api {statusBar.apiLatency} · {statusBar.region}
      </span>
    </footer>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  // Desktop-only rail collapse. Persists across route changes (layout stays
  // mounted); the mobile drawer is unaffected.
  const [railCollapsed, setRailCollapsed] = React.useState(false);

  return (
    <div className={`${s.root} ${display.variable} flex h-screen overflow-hidden font-sans antialiased`}>
      <SideRail collapsed={railCollapsed} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar railCollapsed={railCollapsed} onToggleRail={() => setRailCollapsed((v) => !v)} />
        <main className="flex-1 overflow-y-auto bg-background">{children}</main>
        <StatusBar />
      </div>
    </div>
  );
}
