'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTheme } from 'next-themes';
import { Bell, ChevronDown, Globe, LogOut, Menu, Moon, Search, ShoppingBag, Sun, User } from 'lucide-react';
import { AuthProvider } from '@/components/auth';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { authService } from '@/lib/services/auth.service';
import { useAuthStore } from '@/lib/stores';
import { cn } from '@/lib/utils';
import { ICONS } from '@/app-gen/icons';
import { api } from './api';
import { useCartCount } from './cart';
import { timeAgo } from './format';
import { entity as entityOf, hasAny, landingFor, pathFor, roleLabel, SPEC } from './spec';
import type { MenuSection, NavLink } from './types';
import { Spinner, useRoles } from './ui';

const navHref = (l: NavLink) => pathFor(l.page, {}, l.query);

function useSignOut() {
  const router = useRouter();
  const logout = useAuthStore((s) => s.logout);
  const qc = useQueryClient();
  return async () => {
    await authService.logout();
    logout();
    qc.clear();
    router.replace('/');
  };
}

export function NotificationBell({ page }: { page: string }) {
  const roles = useRoles();
  const router = useRouter();
  const qc = useQueryClient();
  const [open, setOpen] = React.useState(false);
  const count = useQuery({ queryKey: ['unread'], queryFn: () => api.unreadCount(), refetchInterval: 30_000, enabled: roles.length > 0 });
  const latest = useQuery({ queryKey: ['notifications', 'bell'], queryFn: () => api.notifications({ limit: 6 }), enabled: open });
  if (roles.length === 0) return null;
  const n = count.data?.count ?? 0;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={`Notifications${n ? ` (${n} unread)` : ''}`}>
          <Bell className="h-5 w-5" />
          {n > 0 && <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">{n > 99 ? '99+' : n}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b border-border px-3 py-2">
          <span className="text-sm font-semibold">Notifications</span>
          {n > 0 && (
            <button
              type="button"
              className="text-xs text-primary hover:underline"
              onClick={async () => {
                await api.markAllRead();
                await qc.invalidateQueries();
              }}
            >
              Mark all read
            </button>
          )}
        </div>
        <ul className="max-h-80 overflow-y-auto">
          {latest.isLoading && (
            <li className="flex justify-center py-6">
              <Spinner />
            </li>
          )}
          {(latest.data?.data ?? []).map((x: any) => (
            <li key={x.id}>
              <button
                type="button"
                className="flex w-full items-start gap-2 px-3 py-2.5 text-left hover:bg-muted"
                onClick={async () => {
                  setOpen(false);
                  if (!x.readAt) await api.markRead(x.id).catch(() => undefined);
                  await qc.invalidateQueries({ queryKey: ['unread'] });
                  await qc.invalidateQueries({ queryKey: ['notifications'] });
                  if (x.link) router.push(x.link);
                }}
              >
                <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', x.readAt ? 'bg-transparent' : 'bg-primary')} />
                <span className="min-w-0 flex-1">
                  <span className={cn('block text-sm leading-snug', !x.readAt && 'font-medium')}>{x.title}</span>
                  <span className="block text-xs text-muted-foreground">{timeAgo(x.createdAt)}</span>
                </span>
              </button>
            </li>
          ))}
          {latest.data && latest.data.data.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted-foreground">You&apos;re all caught up.</li>}
        </ul>
        <div className="border-t border-border px-3 py-2">
          <Link href={pathFor(page)} onClick={() => setOpen(false)} className="text-xs font-medium text-primary hover:underline">
            View all
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <Button variant="ghost" size="icon" aria-label="Toggle theme" onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}>
      <Sun className="h-[18px] w-[18px] dark:hidden" />
      <Moon className="hidden h-[18px] w-[18px] dark:block" />
    </Button>
  );
}

function AccountMenu() {
  const user = useAuthStore((s) => s.user);
  const roles = useRoles();
  const signOut = useSignOut();
  const pathname = usePathname();
  if (!user) {
    return (
      <div className="flex items-center gap-1">
        {SPEC.navbar.account.signedOut.map((l, i) => (
          <Button key={l.page} asChild size="sm" variant={i === 0 ? 'ghost' : 'default'}>
            <Link href={l.page === SPEC.auth.signInPage ? `${navHref(l)}?next=${encodeURIComponent(pathname)}` : navHref(l)}>{l.label}</Link>
          </Button>
        ))}
      </div>
    );
  }
  const links = SPEC.navbar.account.byRole.find((b) => hasAny(roles, b.roles))?.links ?? [];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2">
          <User className="h-4 w-4" />
          <span className="hidden max-w-[120px] truncate sm:inline">{user.firstName}</span>
          <ChevronDown className="h-3.5 w-3.5 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>
          <p className="text-sm font-medium">{user.fullName}</p>
          <p className="text-xs font-normal text-muted-foreground">{roles.map(roleLabel).join(', ')}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {links.map((l) => (
          <DropdownMenuItem key={l.page + l.label} asChild>
            <Link href={navHref(l)}>{l.label}</Link>
          </DropdownMenuItem>
        ))}
        {links.length > 0 && <DropdownMenuSeparator />}
        <DropdownMenuItem onSelect={signOut} className="text-danger">
          <LogOut className="mr-2 h-4 w-4" /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function CategoriesMenu() {
  const c = SPEC.navbar.categories;
  const q = useQuery({ queryKey: ['public', c?.entity, 'nav'], queryFn: () => api.publicList(c!.entity, { sort: c!.sort, limit: 50 }), enabled: !!c });
  if (!c) return null;
  const e = entityOf(c.entity);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="gap-1">
          {c.label ?? e.plural} <ChevronDown className="h-3.5 w-3.5 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        {(q.data?.data ?? []).map((row: any) => {
          const params = Object.fromEntries(Object.entries(c.link.param ?? { id: 'id' }).map(([k, f]) => [k, row[f]]));
          return (
            <DropdownMenuItem key={row.id} asChild>
              <Link href={pathFor(c.link.page, params)}>{row[c.title]}</Link>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SearchBox({ className }: { className?: string }) {
  const s = SPEC.navbar.search;
  const router = useRouter();
  const [q, setQ] = React.useState('');
  if (!s) return null;
  return (
    <form
      className={cn('relative', className)}
      onSubmit={(e) => {
        e.preventDefault();
        router.push(pathFor(s.page, {}, q.trim() ? { [s.param]: q.trim() } : undefined));
      }}
    >
      <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={s.placeholder ?? 'Search…'} className="h-9 pl-9" aria-label="Search" />
    </form>
  );
}

function CartButton() {
  const n = useCartCount();
  const c = SPEC.navbar.cart;
  if (!c) return null;
  return (
    <Button asChild variant="ghost" size="icon" className="relative" aria-label={`Cart (${n} items)`}>
      <Link href={pathFor(c.page)}>
        <ShoppingBag className="h-5 w-5" />
        {n > 0 && <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">{n}</span>}
      </Link>
    </Button>
  );
}

function Brand({ href = '/' }: { href?: string }) {
  return (
    <Link href={href} className="flex items-center gap-2 font-bold tracking-tight">
      {SPEC.brand.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={SPEC.brand.logoUrl} alt="" className="h-7 w-7 rounded-md" />
      ) : (
        <span className="flex h-7 w-7 items-center justify-center rounded-md bg-primary text-sm text-primary-foreground">{SPEC.brand.name[0]}</span>
      )}
      <span className="text-lg">{SPEC.brand.name}</span>
    </Link>
  );
}

function StorefrontHeader() {
  const roles = useRoles();
  const [open, setOpen] = React.useState(false);
  const bell = SPEC.navbar.notifications;
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/85 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6">
        <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setOpen(true)} aria-label="Menu">
          <Menu className="h-5 w-5" />
        </Button>
        <Brand />
        <nav className="ml-4 hidden items-center gap-1 md:flex">
          {SPEC.navbar.links.map((l) => (
            <Button key={l.label} asChild variant="ghost" size="sm">
              <Link href={navHref(l)}>{l.label}</Link>
            </Button>
          ))}
          <CategoriesMenu />
        </nav>
        <SearchBox className="ml-auto hidden w-64 lg:block" />
        <div className="ml-auto flex items-center gap-1 lg:ml-0">
          <ThemeToggle />
          {bell && hasAny(roles, bell.roles) && <NotificationBell page={bell.page} />}
          <CartButton />
          <AccountMenu />
        </div>
      </div>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="w-72">
          <SheetHeader>
            <SheetTitle>{SPEC.brand.name}</SheetTitle>
          </SheetHeader>
          <div className="grid gap-1 px-4">
            <SearchBox className="mb-3" />
            {SPEC.navbar.links.map((l) => (
              <Link key={l.label} href={navHref(l)} onClick={() => setOpen(false)} className="rounded-md px-2 py-2 text-sm hover:bg-muted">
                {l.label}
              </Link>
            ))}
          </div>
        </SheetContent>
      </Sheet>
    </header>
  );
}

function StorefrontFooter() {
  const f = SPEC.footer;
  return (
    <footer className="mt-16 border-t border-border bg-muted/30">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 sm:grid-cols-[2fr_1fr_1fr] sm:px-6">
        <div>
          <Brand />
          {SPEC.brand.tagline && <p className="mt-2 text-sm text-muted-foreground">{SPEC.brand.tagline}</p>}
        </div>
        {(f?.columns ?? []).map((c) => (
          <div key={c.title}>
            <p className="mb-2 text-sm font-semibold">{c.title}</p>
            <ul className="grid gap-1.5 text-sm text-muted-foreground">
              {c.links.map((l) => (
                <li key={l.label}>
                  <Link href={navHref(l)} className="hover:text-foreground">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {f?.note && <p className="border-t border-border px-4 py-4 text-center text-xs text-muted-foreground">{f.note}</p>}
    </footer>
  );
}

/** Client gate: signed-out → sign-in (with ?next), wrong role → the role's landing page. */
export function Gate({ roles, children }: { roles: string[]; children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { isAuthenticated, isLoading, hasHydrated, user } = useAuthStore();
  const ready = hasHydrated && !isLoading;
  const ok = isAuthenticated && hasAny(user?.roles ?? [], roles);
  React.useEffect(() => {
    if (!ready) return;
    if (!isAuthenticated) router.replace(`${pathFor(SPEC.auth.signInPage)}?next=${encodeURIComponent(pathname)}`);
    else if (!ok) router.replace(landingFor(user?.roles ?? []));
  }, [ready, isAuthenticated, ok, router, pathname, user]);
  if (!ready || !ok) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Spinner />
      </div>
    );
  }
  return <>{children}</>;
}

function useMenuBadge(badge: { entity: string; states: string[] } | undefined, roles: string[]) {
  const allowed = !!badge && hasAny(roles, entityOf(badge.entity).access.list);
  const q = useQuery({
    queryKey: ['summary', badge?.entity, { badge: true }],
    queryFn: () => api.summary(badge!.entity, {}),
    enabled: allowed,
    refetchInterval: 60_000,
  });
  if (!allowed || !q.data) return 0;
  return badge!.states.reduce((s, st) => s + (q.data!.by?.state?.[st] ?? 0), 0);
}

function MenuEntry({ item, roles, active, onNavigate }: { item: MenuSection['items'][number]; roles: string[]; active: boolean; onNavigate?: () => void }) {
  const Icon = (item.icon && ICONS[item.icon]) || ICONS.Circle;
  const n = useMenuBadge(item.badge, roles);
  const href = item.href ?? (item.page ? pathFor(item.page) : '#');
  return (
    <Link
      href={href}
      onClick={onNavigate}
      className={cn(
        'flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-sm transition-colors',
        active ? 'bg-primary-soft font-medium text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
      )}
    >
      {Icon && <Icon className="h-4 w-4 shrink-0" />}
      <span className="truncate">{item.label}</span>
      {n > 0 && <span className="ml-auto rounded-full bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground">{n}</span>}
    </Link>
  );
}

function SideMenu({ sections, onNavigate }: { sections: MenuSection[]; onNavigate?: () => void }) {
  const roles = useRoles();
  const pathname = usePathname();
  const visible = sections
    .filter((s) => hasAny(roles, s.roles))
    .map((s) => ({ ...s, items: s.items.filter((i) => hasAny(roles, i.roles)) }))
    .filter((s) => s.items.length > 0);
  const hrefs = visible.flatMap((s) => s.items.map((i) => i.href ?? (i.page ? pathFor(i.page) : '')));
  // longest-prefix wins, so /admin/orders/123 highlights "Orders", not "Dashboard"
  const activeHref = hrefs.filter((h) => h && (pathname === h || pathname.startsWith(`${h}/`))).sort((a, b) => b.length - a.length)[0];
  return (
    <nav className="grid gap-5">
      {visible.map((s) => (
        <div key={s.label}>
          <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">{s.label}</p>
          <div className="grid gap-0.5">
            {s.items.map((i) => {
              const href = i.href ?? (i.page ? pathFor(i.page) : '');
              return <MenuEntry key={i.label} item={i} roles={roles} active={href === activeHref} onNavigate={onNavigate} />;
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}

function ConsoleShell({ surface, menu, children }: { surface: string; menu: MenuSection[]; children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  const user = useAuthStore((s) => s.user);
  const roles = useRoles();
  const signOut = useSignOut();
  const bell = Object.values(SPEC.pages).find((p) => p.surface === surface && p.blocks.some((b) => b.type === 'notifications'));
  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <aside className="hidden w-60 shrink-0 flex-col border-r border-border bg-card lg:flex">
        <div className="flex h-16 items-center border-b border-border px-5">
          <Brand href={landingFor(roles)} />
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-5">
          <SideMenu sections={menu} />
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 shrink-0 items-center gap-2 border-b border-border bg-card px-4 sm:px-6">
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setOpen(true)} aria-label="Menu">
            <Menu className="h-5 w-5" />
          </Button>
          <span className="text-sm font-medium text-muted-foreground lg:hidden">{SPEC.brand.name}</span>
          <div className="ml-auto flex items-center gap-1">
            <Button asChild variant="ghost" size="sm" className="gap-1.5">
              <Link href="/">
                <Globe className="h-4 w-4" /> <span className="hidden sm:inline">View site</span>
              </Link>
            </Button>
            <ThemeToggle />
            {bell && <NotificationBell page={bell.id} />}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-md bg-primary-soft text-xs font-semibold text-primary">
                    {`${user?.firstName?.[0] ?? ''}${user?.lastName?.[0] ?? ''}`.toUpperCase()}
                  </span>
                  <span className="hidden text-left leading-tight md:block">
                    <span className="block text-xs font-medium">{user?.fullName}</span>
                    <span className="block text-[10px] text-muted-foreground">{roles.map(roleLabel).join(', ')}</span>
                  </span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={signOut} className="text-danger">
                  <LogOut className="mr-2 h-4 w-4" /> Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        <main className="flex-1 overflow-y-auto">{children}</main>
      </div>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="w-72">
          <SheetHeader>
            <SheetTitle>{SPEC.brand.name}</SheetTitle>
          </SheetHeader>
          <div className="px-3">
            <SideMenu sections={menu} onNavigate={() => setOpen(false)} />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

/** The layout for one surface (used by the generated route-group layouts). */
export function SurfaceLayout({ surface, children }: { surface: string; children: React.ReactNode }) {
  const s = SPEC.surfaces[surface];
  const menu = s?.menu ? (SPEC.menus[s.menu] ?? []) : [];
  if (s?.layout === 'console') {
    return (
      <AuthProvider>
        <Gate roles={s.access === 'public' ? [] : s.access}>
          <ConsoleShell surface={surface} menu={menu}>
            {children}
          </ConsoleShell>
        </Gate>
      </AuthProvider>
    );
  }
  const body =
    s?.layout === 'account' ? (
      <Gate roles={s.access === 'public' ? [] : s.access}>
        <div className="mx-auto grid max-w-7xl gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[220px_1fr]">
          <aside className="lg:sticky lg:top-24 lg:self-start">
            <SideMenu sections={menu} />
          </aside>
          <div className="min-w-0">{children}</div>
        </div>
      </Gate>
    ) : (
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">{children}</div>
    );
  return (
    <AuthProvider>
      <div className="flex min-h-screen flex-col bg-background">
        <StorefrontHeader />
        <main className="flex-1">{body}</main>
        <StorefrontFooter />
      </div>
    </AuthProvider>
  );
}
