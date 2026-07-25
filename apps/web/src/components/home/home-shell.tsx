/**
 * Home Shell — the real (authenticated) app's frame. Minimal sidebar + top bar
 * with a role-based nav: admins get Users; everyone else gets the placeholder
 * menu. Distinct from the template's AppShell on purpose.
 */

'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import { ChevronDown, LayoutGrid, LogOut, type LucideIcon, Menu, Moon, PanelLeft, PanelLeftClose, Sun, Users } from 'lucide-react';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { AppLauncher } from '@/components/home/app-launcher';
import { authService } from '@/lib/services/auth.service';
import { useAuthStore } from '@/lib/stores';
import { cn } from '@/lib/utils';

type NavItem = { label: string; href: string; icon: LucideIcon };

const ADMIN_NAV: NavItem[] = [{ label: 'Users', href: '/home', icon: Users }];
const USER_NAV: NavItem[] = [
  { label: 'Menu 1', href: '/home/menu1', icon: LayoutGrid },
  { label: 'Menu 2', href: '/home/menu2', icon: LayoutGrid },
  { label: 'Menu 3', href: '/home/menu3', icon: LayoutGrid },
];

function useNavItems(): NavItem[] {
  const isAdmin = useAuthStore((s) => s.user?.roles?.includes('ADMIN') ?? false);
  return isAdmin ? ADMIN_NAV : USER_NAV;
}

function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <AppLauncher />
      <Link
        href="/home"
        className="rounded-lg text-[15px] font-bold tracking-tight outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        CodeCraft
      </Link>
    </div>
  );
}

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const items = useNavItems();
  return (
    <nav className="flex flex-col gap-1">
      {items.map((item) => {
        const active = pathname === item.href;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-primary',
              active ? 'bg-primary-soft font-medium text-primary' : 'text-muted-foreground hover:bg-accent hover:text-foreground',
            )}
          >
            <item.icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Toggle theme"
      onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
      className="text-muted-foreground hover:text-foreground"
    >
      <Sun className="h-[18px] w-[18px] dark:hidden" strokeWidth={1.75} />
      <Moon className="hidden h-[18px] w-[18px] dark:block" strokeWidth={1.75} />
    </Button>
  );
}

function AccountMenu() {
  const router = useRouter();
  const { user, logout } = useAuthStore();
  const fullName = user?.fullName || 'Guest';
  const initials = `${user?.firstName?.[0] ?? ''}${user?.lastName?.[0] ?? ''}`.toUpperCase() || 'G';
  const role = user?.roles?.includes('ADMIN') ? 'admin' : 'member';

  const handleLogout = async () => {
    await authService.logout();
    logout();
    router.replace('/login');
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="h-9 gap-2.5 rounded-lg py-1 pl-1 pr-2.5">
          <Avatar className="h-7 w-7">
            <AvatarFallback className="bg-primary-soft text-xs font-semibold text-primary">{initials}</AvatarFallback>
          </Avatar>
          <span className="hidden leading-tight md:block">
            <span className="block text-xs font-medium text-foreground">{fullName}</span>
            <span className="block font-mono text-[10px] text-faint">{role}</span>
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
        <DropdownMenuItem variant="destructive" onClick={handleLogout}>
          <LogOut className="mr-2 h-4 w-4" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function HomeShell({ children }: { children: React.ReactNode }) {
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [collapsed, setCollapsed] = React.useState(false);

  return (
    <div className="flex h-screen overflow-hidden bg-background font-sans antialiased">
      {/* sidebar (desktop) — hidden when collapsed */}
      <aside className={cn('hidden w-60 shrink-0 flex-col border-r border-border bg-card lg:flex', collapsed && 'lg:hidden')}>
        <div className="flex h-16 items-center border-b border-border px-5">
          <Brand />
        </div>
        <div className="flex-1 overflow-y-auto p-3">
          <NavList />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 shrink-0 items-center gap-3 border-b border-border bg-card px-4 sm:px-6">
          {/* desktop sidebar toggle */}
          <Button
            variant="ghost"
            size="icon"
            aria-label={collapsed ? 'Show menu' : 'Hide menu'}
            onClick={() => setCollapsed((c) => !c)}
            className="hidden text-muted-foreground hover:text-foreground lg:flex"
          >
            {collapsed ? <PanelLeft className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
          </Button>
          {/* brand reappears in the header when the sidebar is collapsed */}
          {collapsed && (
            <div className="hidden lg:block">
              <Brand />
            </div>
          )}

          {/* mobile nav */}
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Open navigation" className="text-muted-foreground lg:hidden">
                <Menu className="h-5 w-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-72 p-0">
              <SheetTitle className="sr-only">Navigation</SheetTitle>
              <div className="flex h-16 items-center border-b border-border px-5">
                <Brand />
              </div>
              <div className="p-3">
                <NavList onNavigate={() => setMobileOpen(false)} />
              </div>
            </SheetContent>
          </Sheet>

          <div className="lg:hidden">
            <Brand />
          </div>

          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            <AccountMenu />
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
