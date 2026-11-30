'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTheme } from 'next-themes';
import { ArrowRight, Bell, ChevronDown, Globe, LogOut, Menu, Moon, Search, ShoppingBag, Sun } from 'lucide-react';
import { AuthProvider } from '@/components/auth';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { authService } from '@/lib/services/auth.service';
import { transformUser } from '@/lib/services/auth.types';
import { useAuthStore } from '@/lib/stores';
import { cn } from '@/lib/utils';
import { ICONS } from '@/app-gen/icons';
import { api } from './api';
import { pollEvery } from './live';
import { imageUrl } from './image';
import { PaymentBadge, SOCIAL } from './brand-icons';
import { useCartCount } from './cart';
import { useWorkspaceReady } from './workspace-state';
import { timeAgo } from './format';
import { afterSignIn, entity as entityOf, hasAny, landingFor, pageForPath, pathFor, roleLabel, SPEC, footerNote, copyrightLine } from './spec';
import type { MenuSection, NavLink } from './types';
import { Avatar, Icon, ImageBox, Spinner, useRoles } from './ui';
import { t, tn } from './text';

const navHref = (l: NavLink) => pathFor(l.page, {}, l.query);
/** The tinted app canvas (account, console): white cards read clearly on it. */
const CANVAS = 'bg-[color-mix(in_oklab,var(--muted)_55%,var(--background))]';

/** An app without sign-in (frontend.auth.auto) has nobody to sign out: it opens signed in as its one person. */
export const CAN_SIGN_OUT = !SPEC.auth.auto;

/**
 * No sign-in: signs the app's one person in without a password (one call at a time, shared by every caller on the
 * page). Resolves false when it couldn't — the app then shows its sign-in page.
 */
let autoInFlight: Promise<boolean> | null = null;
export function useAutoSignIn() {
  const login = useAuthStore((s) => s.login);
  return React.useCallback(() => {
    autoInFlight ??= api.autoSignIn()
      .then((res) => { login(transformUser(res.user)); return true; })
      .catch(() => false)
      .finally(() => { setTimeout(() => { autoInFlight = null; }, 0); });
    return autoInFlight;
  }, [login]);
}

export function useSignOut() {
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

/** Brand mark: logo image, else the manifest `logoIcon`, else the first letter — plus the name. A `wordmark` design sets the name alone. */
export function Brand({ href = '/', inverted, className }: { href?: string; inverted?: boolean; className?: string }) {
  const b = SPEC.brand;
  if (SPEC.design.header.logo === 'wordmark' && !b.logoUrl) {
    return (
      <Link
        href={href}
        // inline letter-spacing: the design's heading tracking (on .ds-display) must not tighten the wordmark
        style={{ letterSpacing: '0.32em', marginRight: '-0.32em' }}
        className={cn('ds-display rounded-md text-[22px] font-medium uppercase leading-none outline-none focus-visible:ring-2 focus-visible:ring-ring', inverted && 'text-white', className)}
      >
        {b.name}
      </Link>
    );
  }
  return (
    <Link href={href} className={cn('flex items-center gap-2.5 rounded-md font-semibold tracking-tight outline-none focus-visible:ring-2 focus-visible:ring-ring', className)}>
      {b.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imageUrl(b.logoUrl, 96)} alt="" className="h-8 w-8 rounded-lg object-contain" />
      ) : (
        <span
          className={cn(
            'flex h-8 w-8 items-center justify-center rounded-[10px] text-sm font-bold shadow-[0_4px_14px_-4px_var(--primary)]',
            inverted ? 'bg-white text-primary' : 'bg-primary text-primary-foreground',
          )}
        >
          {b.logoIcon ? <Icon name={b.logoIcon} className="h-[18px] w-[18px]" /> : b.name[0]}
        </span>
      )}
      <span className={cn('text-[17px]', inverted && 'text-white')}>{b.name}</span>
    </Link>
  );
}

export function NotificationBell({ page, triggerClassName }: { page: string; triggerClassName?: string }) {
  const roles = useRoles();
  const router = useRouter();
  const qc = useQueryClient();
  const [open, setOpen] = React.useState(false);
  const count = useQuery({ queryKey: ['unread'], queryFn: () => api.unreadCount(), refetchInterval: pollEvery(30), enabled: roles.length > 0 });
  const latest = useQuery({ queryKey: ['notifications', 'bell'], queryFn: () => api.notifications({ limit: 6 }), enabled: open });
  if (roles.length === 0) return null;
  const n = count.data?.count ?? 0;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className={cn('relative rounded-full', triggerClassName)} aria-label={n ? tn('notifications.bellUnread', n) : t('notifications.title')}>
          <Bell className="h-[18px] w-[18px]" />
          {n > 0 && (
            <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground ring-2 ring-background">
              {n > 99 ? '99+' : n}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[22rem] overflow-hidden rounded-2xl p-0">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <span className="text-sm font-semibold">{t('notifications.title')}</span>
          {n > 0 && (
            <button
              type="button"
              className="text-xs font-medium text-primary hover:underline"
              onClick={async () => {
                await api.markAllRead();
                await qc.invalidateQueries();
              }}
            >
              {t('notifications.markAllRead')}
            </button>
          )}
        </div>
        <ul className="max-h-96 overflow-y-auto">
          {latest.isLoading && (
            <li className="flex justify-center py-6">
              <Spinner />
            </li>
          )}
          {(latest.data?.data ?? []).map((x: any) => (
            <li key={x.id}>
              <button
                type="button"
                className={cn('flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/70', !x.readAt && 'bg-primary-soft/40')}
                onClick={async () => {
                  setOpen(false);
                  if (!x.readAt) await api.markRead(x.id).catch(() => undefined);
                  await qc.invalidateQueries({ queryKey: ['unread'] });
                  await qc.invalidateQueries({ queryKey: ['notifications'] });
                  if (x.link) router.push(x.link);
                }}
              >
                <span className={cn('mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full', x.readAt ? 'bg-muted text-muted-foreground' : 'bg-primary-soft text-primary')}>
                  <Bell className="h-3.5 w-3.5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cn('block text-sm leading-snug', !x.readAt && 'font-medium')}>{x.title}</span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">{timeAgo(x.createdAt)}</span>
                </span>
              </button>
            </li>
          ))}
          {latest.data && latest.data.data.length === 0 && <li className="px-4 py-8 text-center text-sm text-muted-foreground">{t('notifications.empty')}</li>}
        </ul>
        <div className="border-t border-border px-4 py-2.5">
          <Link href={pathFor(page)} onClick={() => setOpen(false)} className="text-xs font-semibold text-primary hover:underline">
            {t('notifications.viewAll')}
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <Button variant="ghost" size="icon" className="rounded-full" aria-label={t('shell.toggleTheme')} onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}>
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
      <div className="hidden items-center gap-1.5 sm:flex">
        {SPEC.navbar.account.signedOut.map((l, i) => (
          <Button key={l.page} asChild size="sm" variant={i === 0 ? 'ghost' : 'default'} className={cn('rounded-full', i > 0 && 'px-4')}>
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
        <Button variant="ghost" size="sm" className="h-9 gap-2 rounded-full pl-1 pr-2.5">
          <Avatar name={user.fullName || user.email} size="xs" className="h-7 w-7" />
          <span className="hidden max-w-[120px] truncate sm:inline">{user.firstName}</span>
          <ChevronDown className="h-3.5 w-3.5 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60 rounded-xl">
        <DropdownMenuLabel className="flex items-center gap-3 py-2">
          <Avatar name={user.fullName || user.email} size="sm" />
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold">{user.fullName}</span>
            <span className="block truncate text-xs font-normal text-muted-foreground">{roles.map(roleLabel).join(', ')}</span>
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {links.map((l) => (
          <DropdownMenuItem key={l.page + l.label} asChild>
            <Link href={navHref(l)}>{l.label}</Link>
          </DropdownMenuItem>
        ))}
        {links.length > 0 && <DropdownMenuSeparator />}
        {CAN_SIGN_OUT && (
          <DropdownMenuItem onSelect={signOut} className="text-danger">
            <LogOut className="mr-2 h-4 w-4" /> {t('shell.signOut')}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function useCategories() {
  const c = SPEC.navbar.categories;
  return useQuery({ queryKey: ['public', c?.entity, 'nav'], queryFn: () => api.publicList(c!.entity, { sort: c!.sort, limit: 50 }), enabled: !!c });
}

function categoryHref(row: any): string {
  const c = SPEC.navbar.categories!;
  const params = Object.fromEntries(Object.entries(c.link.param ?? { id: 'id' }).map(([k, f]) => [k, row[f]]));
  return pathFor(c.link.page, params);
}

/** Mega menu: every category as a thumbnail tile (thumbnails only when `navbar.categories.image` is set). */
function CategoriesMenu({ nav }: { nav?: boolean }) {
  const c = SPEC.navbar.categories;
  const q = useCategories();
  const [open, setOpen] = React.useState(false);
  if (!c) return null;
  const e = entityOf(c.entity);
  const rows: any[] = q.data?.data ?? [];
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        {nav ? (
          <button type="button" className="ds-nav inline-flex items-center gap-1 rounded-md text-[13px] font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:text-foreground">
            {c.label ?? e.plural} <ChevronDown className={cn('h-3.5 w-3.5 opacity-60 transition-transform', open && 'rotate-180')} />
          </button>
        ) : (
          <Button variant="ghost" size="sm" className="gap-1 rounded-full text-[14px] font-medium text-muted-foreground hover:text-foreground data-[state=open]:text-foreground">
            {c.label ?? e.plural} <ChevronDown className={cn('h-3.5 w-3.5 opacity-60 transition-transform', open && 'rotate-180')} />
          </Button>
        )}
      </PopoverTrigger>
      <PopoverContent align={nav ? 'center' : 'start'} sideOffset={nav ? 16 : 10} className="w-[min(640px,92vw)] rounded-2xl p-3">
        <div className={cn('grid gap-1', c.image ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2')}>
          {rows.map((row) => (
            <Link
              key={row.id}
              href={categoryHref(row)}
              onClick={() => setOpen(false)}
              className={cn('group rounded-xl outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring', c.image ? 'p-2' : 'px-3 py-2 text-sm')}
            >
              {c.image && <ImageBox src={row[c.image]} alt={row[c.title]} width={240} className="mb-2 aspect-[4/3] w-full rounded-lg transition-transform duration-300 group-hover:scale-[1.02]" />}
              <span className={cn('block truncate', c.image && 'px-1 text-sm font-medium')}>{row[c.title]}</span>
            </Link>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function SearchBox({ className, onDone }: { className?: string; onDone?: () => void }) {
  const s = SPEC.navbar.search;
  const router = useRouter();
  const [q, setQ] = React.useState('');
  if (!s) return null;
  return (
    <form
      role="search"
      className={cn('relative', className)}
      onSubmit={(e) => {
        e.preventDefault();
        router.push(pathFor(s.page, {}, q.trim() ? { [s.param]: q.trim() } : undefined));
        onDone?.();
      }}
    >
      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={s.placeholder ?? t('shell.searchPlaceholder')}
        className="ds-shape h-10 rounded-full border-transparent bg-muted/70 pl-10 shadow-none focus-visible:border-border focus-visible:bg-background"
        aria-label={t('shell.search')}
      />
    </form>
  );
}

function CartButton() {
  const n = useCartCount();
  const c = SPEC.navbar.cart;
  if (!c) return null;
  return (
    <Button asChild variant="ghost" size="icon" className="relative rounded-full" aria-label={tn('shell.cart', n)}>
      <Link href={pathFor(c.page)}>
        <ShoppingBag className="h-[18px] w-[18px]" />
        {n > 0 && (
          <span className="absolute right-0 top-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground ring-2 ring-background">{n}</span>
        )}
      </Link>
    </Button>
  );
}

function AnnouncementBar() {
  const a = SPEC.navbar.announcement;
  if (!a) return null;
  return (
    // Near-black in both modes: inverting with the theme would turn it into a glaring strip in dark mode.
    <div className="border-b border-transparent bg-zinc-950 text-zinc-100 dark:border-white/10">
      <div className="mx-auto flex h-9 max-w-7xl items-center justify-center gap-2 px-4 text-center text-[13px] sm:px-6">
        {a.icon && <Icon name={a.icon} className="h-3.5 w-3.5 opacity-80" />}
        <span className="truncate">{a.text}</span>
        {a.link && (
          <Link href={pathFor(a.link.page, {}, a.link.query)} className="hidden shrink-0 items-center gap-1 font-semibold underline-offset-4 hover:underline sm:inline-flex">
            {a.link.label} <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>
    </div>
  );
}

/** The phone menu: search, links, categories and account links in a side sheet. */
function MobileNav({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const roles = useRoles();
  const user = useAuthStore((s) => s.user);
  const cats = useCategories();
  const c = SPEC.navbar.categories;
  const close = () => onOpenChange(false);
  const accountLinks = user ? (SPEC.navbar.account.byRole.find((b) => hasAny(roles, b.roles))?.links ?? []) : SPEC.navbar.account.signedOut;
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="left" className="w-80 overflow-y-auto">
        <SheetHeader>
          <SheetTitle asChild>
            <span>
              <Brand />
            </span>
          </SheetTitle>
        </SheetHeader>
        <div className="grid gap-6 px-4 pb-8">
          <SearchBox onDone={close} />
          <nav className="grid gap-0.5" aria-label={t('shell.mainNav')}>
            {SPEC.navbar.links.map((l) => (
              <Link key={l.label} href={navHref(l)} onClick={close} className="ds-nav rounded-lg px-3 py-2.5 text-sm font-medium hover:bg-muted">
                {l.label}
              </Link>
            ))}
          </nav>
          {c && (cats.data?.data ?? []).length > 0 && (
            <div>
              <p className="ds-eyebrow mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{c.label ?? entityOf(c.entity).plural}</p>
              <div className="grid gap-0.5">
                {(cats.data?.data ?? []).map((row: any) => (
                  <Link key={row.id} href={categoryHref(row)} onClick={close} className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-muted">
                    {c.image && <ImageBox src={row[c.image]} alt="" width={80} className="h-8 w-8 rounded-md" />}
                    {row[c.title]}
                  </Link>
                ))}
              </div>
            </div>
          )}
          {accountLinks.length > 0 && (
            <div className="grid gap-2 border-t border-border pt-5">
              {accountLinks.map((l, i) => (
                <Button key={l.page + l.label} asChild variant={!user && i > 0 ? 'default' : 'outline'} className="justify-start rounded-xl">
                  <Link href={navHref(l)} onClick={close}>
                    {l.label}
                  </Link>
                </Button>
              ))}
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** Search behind a quiet "Search" control (the centred header has no room for a field). */
function SearchPopover() {
  const s = SPEC.navbar.search;
  const [open, setOpen] = React.useState(false);
  if (!s) return null;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className="ds-nav hidden items-center gap-2 rounded-md text-[13px] font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring md:inline-flex">
          <Search className="h-4 w-4" /> {t('shell.search')}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={14} className="w-80 p-2">
        <SearchBox onDone={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  );
}

function StorefrontHeader() {
  const roles = useRoles();
  const [open, setOpen] = React.useState(false);
  const bell = SPEC.navbar.notifications;
  const tools = (
    <>
      <ThemeToggle />
      {bell && hasAny(roles, bell.roles) && <NotificationBell page={bell.page} />}
      <CartButton />
      <div className="ml-1">
        <AccountMenu />
      </div>
    </>
  );
  if (SPEC.design.header.layout === 'centered') {
    // Search · brand · tools on one row; the navigation centred on a second.
    return (
      <header data-studio="navbar" className="sticky top-0 z-40">
        <AnnouncementBar />
        <div className="border-b border-border/70 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/85">
          <div className="mx-auto grid h-16 max-w-7xl grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 sm:h-[76px] sm:px-6">
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="icon" className="-ml-2 md:hidden" onClick={() => setOpen(true)} aria-label={t('shell.menu')}>
                <Menu className="h-5 w-5" />
              </Button>
              <SearchPopover />
            </div>
            <Brand />
            <div className="flex items-center justify-end gap-0.5">{tools}</div>
          </div>
          <nav className="hidden border-t border-border/60 md:block" aria-label={t('shell.mainNav')}>
            <div className="mx-auto flex h-12 max-w-7xl items-center justify-center gap-10 px-6">
              {/* here the categories menu is the lead "shop" entry */}
              <CategoriesMenu nav />
              {SPEC.navbar.links.map((l) => (
                <Link key={l.label} href={navHref(l)} className="ds-nav rounded-md text-[13px] font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
                  {l.label}
                </Link>
              ))}
            </div>
          </nav>
        </div>
        <MobileNav open={open} onOpenChange={setOpen} />
      </header>
    );
  }
  return (
    <header data-studio="navbar" className="sticky top-0 z-40">
      <AnnouncementBar />
      <div className="border-b border-border/60 bg-background/80 backdrop-blur-xl supports-[backdrop-filter]:bg-background/70">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-4 sm:px-6">
          <Button variant="ghost" size="icon" className="-ml-2 rounded-full md:hidden" onClick={() => setOpen(true)} aria-label={t('shell.menu')}>
            <Menu className="h-5 w-5" />
          </Button>
          <Brand />
          <nav className="ml-6 hidden items-center gap-0.5 md:flex" aria-label={t('shell.mainNav')}>
            {SPEC.navbar.links.map((l) => (
              <Button key={l.label} asChild variant="ghost" size="sm" className="rounded-full text-[14px] font-medium text-muted-foreground hover:text-foreground">
                <Link href={navHref(l)}>{l.label}</Link>
              </Button>
            ))}
            <CategoriesMenu />
          </nav>
          <SearchBox className="ml-auto hidden w-72 lg:block" />
          <div className="ml-auto flex items-center gap-0.5 lg:ml-2">{tools}</div>
        </div>
      </div>
      <MobileNav open={open} onOpenChange={setOpen} />
    </header>
  );
}

function StorefrontFooter() {
  const f = SPEC.footer;
  const cols = f?.columns ?? [];
  // A dark footer is a .dark subtree: it takes the design's dark palette, whatever the page's mode.
  const dark = SPEC.design.footer.tone === 'dark';
  return (
    <footer data-studio="footer" className={cn('mt-[var(--ds-gap,5rem)] border-t', dark ? 'dark border-transparent bg-background text-foreground' : 'border-border/70 bg-muted/30')}>
      {f?.trust?.length ? (
        <div className="border-b border-border/70">
          <ul className="mx-auto grid max-w-7xl gap-6 px-4 py-8 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
            {f.trust.map((t) => (
              <li key={t.title} className="flex items-start gap-3.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-background text-primary shadow-sm ring-1 ring-border/70">
                  <Icon name={t.icon} className="h-[18px] w-[18px]" />
                </span>
                <span>
                  <span className="block text-sm font-semibold">{t.title}</span>
                  {t.text && <span className="block text-[13px] text-muted-foreground">{t.text}</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className={cn('mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6', cols.length ? 'lg:grid-cols-[1.6fr_repeat(var(--cols),1fr)]' : '')} style={{ '--cols': cols.length } as React.CSSProperties}>
        <div className="max-w-sm">
          <Brand />
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">{f?.about ?? SPEC.brand.tagline}</p>
          {f?.social?.length ? (
            <div className="mt-5 flex gap-2">
              {f.social.map((s) => {
                const m = SOCIAL[s.network];
                if (!m) return null;
                return (
                  <a
                    key={s.network}
                    href={s.href}
                    target="_blank"
                    rel="noreferrer noopener"
                    aria-label={m.label}
                    className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-background text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
                  >
                    <m.Icon />
                  </a>
                );
              })}
            </div>
          ) : null}
        </div>
        {cols.map((c) => (
          <div key={c.title}>
            <p className="ds-eyebrow mb-3 text-sm font-semibold">{c.title}</p>
            <ul className="grid gap-2 text-sm text-muted-foreground">
              {c.links.map((l) => (
                <li key={l.label}>
                  <Link href={navHref(l)} className="transition-colors hover:text-foreground">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-border/70">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 py-6 text-xs text-muted-foreground sm:flex-row sm:px-6">
          <p className="text-center sm:text-left">
            {[copyrightLine({ standard: t('shell.copyright', { year: String(new Date().getFullYear()) }), plain: t('shell.copyrightPlain', { year: String(new Date().getFullYear()) }) }, footerNote(f?.note)), footerNote(f?.note)].filter(Boolean).join(' · ')}
          </p>
          {f?.payments?.length ? (
            <div className="flex flex-wrap items-center justify-center gap-1.5" aria-label={t('shell.paymentMethods')}>
              {f.payments.map((p) => (
                <PaymentBadge key={p} method={p} />
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </footer>
  );
}

/**
 * Someone already signed in who opens the sign-in page (or an area whose home is its sign-in page, like an app that
 * opens on sign-in at "/") goes on to where they work. The sign-up page is left alone: a sign-up wizard keeps its
 * page after the account is made.
 */
export function SignedInAway() {
  const router = useRouter();
  const pathname = usePathname();
  const { isAuthenticated, isLoading, hasHydrated, user } = useAuthStore();
  const { page } = pageForPath(pathname);
  const away = !!page && (page.id === SPEC.auth.signInPage || (page.layout === 'auth' && SPEC.surfaces[page.surface]?.home === page.id)) && page.id !== SPEC.auth.registerPage;
  // an app without sign-in: the sign-in page signs its one person in, and the effect below then forwards them
  const autoSignIn = useAutoSignIn();
  const [autoFailed, setAutoFailed] = React.useState(false);
  React.useEffect(() => {
    if (SPEC.auth.auto && away && hasHydrated && !isLoading && !isAuthenticated && !autoFailed) void autoSignIn().then((ok) => { if (!ok) setAutoFailed(true); });
  }, [away, hasHydrated, isLoading, isAuthenticated, autoSignIn, autoFailed]);
  React.useEffect(() => {
    if (!away || !hasHydrated || isLoading || !isAuthenticated) return;
    const next = typeof window === 'undefined' ? undefined : new URLSearchParams(window.location.search).get('next') ?? undefined;
    const to = afterSignIn(next, user?.roles ?? []);
    if (to.split('?')[0] !== pathname) router.replace(to);
  }, [away, hasHydrated, isLoading, isAuthenticated, user, pathname, router]);
  // the sign-in form stays hidden while the app opens as its one person (it shows only if that fails)
  if (SPEC.auth.auto && away && !autoFailed) {
    return (
      <div className="fixed inset-0 z-50 grid place-items-center bg-background" role="status">
        <p className="text-sm text-muted-foreground">{t('auth.auto.opening')}</p>
      </div>
    );
  }
  return null;
}

/** Client gate: signed-out → sign-in (with ?next), wrong role → the role's landing page. */
export function Gate({ roles, children }: { roles: string[]; children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { isAuthenticated, isLoading, hasHydrated, user } = useAuthStore();
  // A1: in a workspace app the session's role there arrives a moment after the session itself
  const workspaceReady = useWorkspaceReady();
  const ready = hasHydrated && !isLoading && workspaceReady;
  const ok = isAuthenticated && hasAny(user?.roles ?? [], roles);
  // someone whose own landing page is this one would be sent back here forever: they are told instead
  const home = isAuthenticated ? landingFor(user?.roles ?? []) : '';
  const stuck = ready && isAuthenticated && !ok && home.split('?')[0] === pathname;
  // an app without sign-in opens signed in as its one person: sign them in here instead of sending them away
  const autoSignIn = useAutoSignIn();
  const autoFailed = React.useRef(false);
  React.useEffect(() => {
    if (!ready) return;
    const toSignIn = () => router.replace(`${pathFor(SPEC.auth.signInPage)}?next=${encodeURIComponent(pathname)}`);
    if (!isAuthenticated && SPEC.auth.auto && !autoFailed.current) {
      void autoSignIn().then((signedIn) => { if (!signedIn) { autoFailed.current = true; toSignIn(); } });
      return;
    }
    if (!isAuthenticated) toSignIn();
    else if (!ok && !stuck) router.replace(home);
  }, [ready, isAuthenticated, ok, stuck, home, router, pathname, autoSignIn]);
  if (stuck) {
    return (
      <div className="mx-auto grid max-w-md place-items-center gap-2 px-4 py-24 text-center">
        <h1 className="ds-display text-2xl font-semibold tracking-tight">{t('page.forbidden.title')}</h1>
        <p className="text-sm text-muted-foreground">{t('query.forbidden')}</p>
      </div>
    );
  }
  if (!ready || !ok) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Spinner />
      </div>
    );
  }
  return <>{children}</>;
}

type MenuBadge = { entity: string; states: string[] };

/** "unread": the signed-in user's unread notifications; "chat": their unread messages; else the rows of an entity in some states. */
type AnyBadge = MenuBadge | 'unread' | 'chat';

const badgeQuery = (badge: MenuBadge | undefined, roles: string[]) => ({
  queryKey: ['summary', badge?.entity, { badge: true }],
  queryFn: () => api.summary(badge!.entity, {}),
  enabled: !!badge && hasAny(roles, entityOf(badge.entity).access.list),
  refetchInterval: 60_000,
});
const badgeCount = (badge: MenuBadge | undefined, data: Awaited<ReturnType<typeof api.summary>> | undefined) =>
  badge && data ? badge.states.reduce((s, st) => s + (data.by?.state?.[st] ?? 0), 0) : 0;

const unreadQuery = (on: boolean, roles: string[]) => ({ queryKey: ['unread'], queryFn: () => api.unreadCount(), enabled: on && roles.length > 0, refetchInterval: pollEvery(30) });
const chatQuery = (on: boolean, roles: string[]) => ({ queryKey: ['chat-unread'], queryFn: () => api.chatUnread(), enabled: on && roles.length > 0, refetchInterval: pollEvery(30) });
const isEntityBadge = (b: AnyBadge | undefined): b is MenuBadge => !!b && b !== 'unread' && b !== 'chat';

export function useMenuBadge(badge: AnyBadge | undefined, roles: string[]) {
  const entity = isEntityBadge(badge) ? badge : undefined;
  const q = useQuery(badgeQuery(entity, roles));
  const u = useQuery(unreadQuery(badge === 'unread', roles));
  const c = useQuery(chatQuery(badge === 'chat', roles));
  return badge === 'unread' ? (u.data?.count ?? 0) : badge === 'chat' ? (c.data?.total ?? 0) : badgeCount(entity, q.data);
}

/** The sum of a menu section's badges (the same cached queries as its entries). */
function useSectionBadge(items: MenuSection['items'], roles: string[]) {
  const badges = items.flatMap((i) => (isEntityBadge(i.badge) ? [i.badge] : []));
  const results = useQueries({ queries: badges.map((b) => badgeQuery(b, roles)) });
  const u = useQuery(unreadQuery(items.some((i) => i.badge === 'unread'), roles));
  const c = useQuery(chatQuery(items.some((i) => i.badge === 'chat'), roles));
  return (
    badges.reduce((n, b, i) => n + badgeCount(b, results[i]?.data), 0) +
    (items.some((i) => i.badge === 'unread') ? (u.data?.count ?? 0) : 0) +
    (items.some((i) => i.badge === 'chat') ? (c.data?.total ?? 0) : 0)
  );
}

function MenuEntry({ item, roles, active, onNavigate }: { item: MenuSection['items'][number]; roles: string[]; active: boolean; onNavigate?: () => void }) {
  const IconC = (item.icon && ICONS[item.icon]) || ICONS.Circle;
  const n = useMenuBadge(item.badge, roles);
  const href = item.href ?? (item.page ? pathFor(item.page) : '#');
  return (
    <Link
      href={href}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'group flex items-center gap-3 rounded-xl px-3 py-2 text-[14px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
        active ? 'bg-primary-soft font-semibold text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
      )}
    >
      {IconC && <IconC className={cn('h-[18px] w-[18px] shrink-0', active ? 'text-primary' : 'text-muted-foreground/80 group-hover:text-foreground')} />}
      <span className="truncate">{item.label}</span>
      {n > 0 && <span className={cn('ml-auto rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums', active ? 'bg-primary text-primary-foreground' : 'bg-primary-soft text-primary')}>{n}</span>}
    </Link>
  );
}

/** The menu sections the signed-in roles may see, and the active entry's href. */
export function useMenu(sections: MenuSection[]) {
  const roles = useRoles();
  const pathname = usePathname();
  const visible = sections
    .filter((s) => hasAny(roles, s.roles))
    .map((s) => ({ ...s, items: s.items.filter((i) => hasAny(roles, i.roles)) }))
    .filter((s) => s.items.length > 0);
  const hrefs = visible.flatMap((s) => s.items.map((i) => i.href ?? (i.page ? pathFor(i.page) : '')));
  // longest-prefix wins, so /admin/orders/123 highlights "Orders", not "Dashboard"
  const activeHref = hrefs.filter((h) => h && (pathname === h || pathname.startsWith(`${h}/`))).sort((a, b) => b.length - a.length)[0];
  return { roles, visible, activeHref };
}

/** One scrollable row of menu entries, the active one scrolled into view: pills (phones) or underlined tabs. */
function PillMenu({ sections, variant = 'pills', studio }: { sections: MenuSection[]; variant?: 'pills' | 'tabs'; studio?: string }) {
  const { visible, activeHref } = useMenu(sections);
  const ref = React.useRef<HTMLElement>(null);
  React.useEffect(() => {
    ref.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [activeHref]);
  return (
    <nav ref={ref} data-studio={studio} aria-label={t('shell.sectionNav')} className="-mx-4 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <ul className={cn('flex w-max', variant === 'tabs' ? 'gap-8' : 'gap-2')}>
        {visible
          .flatMap((s) => s.items)
          .map((i) => {
            const href = i.href ?? (i.page ? pathFor(i.page) : '#');
            const active = href === activeHref;
            const IconC = i.icon ? ICONS[i.icon] : undefined;
            return (
              <li key={i.label}>
                <Link
                  href={href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'inline-flex items-center gap-2 whitespace-nowrap text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                    variant === 'tabs'
                      ? cn('ds-nav -mb-px border-b-2 pb-3.5 pt-1', active ? 'border-foreground font-medium text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')
                      : cn('ds-shape rounded-full border px-3.5 py-2', active ? 'border-primary bg-primary font-medium text-primary-foreground' : 'border-border/70 bg-card text-muted-foreground hover:text-foreground'),
                  )}
                >
                  {IconC && variant === 'pills' && <IconC className="h-4 w-4" />}
                  {i.label}
                </Link>
              </li>
            );
          })}
      </ul>
    </nav>
  );
}

function SideMenu({ sections, onNavigate, studio }: { sections: MenuSection[]; onNavigate?: () => void; studio?: string }) {
  const { roles, visible, activeHref } = useMenu(sections);
  return (
    <nav data-studio={studio} className="grid gap-6" aria-label={t('shell.sectionNav')}>
      {visible.map((s) => (
        <div key={s.label}>
          <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground/80">{s.label}</p>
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

function UserCard({ compact }: { compact?: boolean }) {
  const user = useAuthStore((s) => s.user);
  const roles = useRoles();
  const signOut = useSignOut();
  if (!user) return null;
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border/70 bg-background/60 p-2.5">
      <Avatar name={user.fullName || user.email} size="sm" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{user.fullName}</span>
        <span className="block truncate text-xs text-muted-foreground">{compact ? user.email : (SPEC.tenancy && SPEC.roles.some((r) => r.workspace && r.name === roles[0]) ? [roles[0]] : roles).map(roleLabel).join(', ')}</span>
      </span>
      {CAN_SIGN_OUT && (
        <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0 rounded-lg text-muted-foreground" onClick={signOut} aria-label={t('shell.signOut')}>
          <LogOut className="h-4 w-4" />
        </Button>
      )}
    </div>
  );
}

const menuHref = (i: MenuSection['items'][number]) => i.href ?? (i.page ? pathFor(i.page) : '#');

/** Top-bar console: a section with one entry is a link; a longer one opens a menu. */
function TopMenuSection({ section, roles, activeHref }: { section: MenuSection; roles: string[]; activeHref?: string }) {
  const active = section.items.some((i) => menuHref(i) === activeHref);
  const count = useSectionBadge(section.items, roles);
  const cls = cn(
    'ds-nav inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
    active ? 'bg-primary-soft font-medium text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
  );
  const badge = count > 0 && <span className="rounded-full bg-primary px-1.5 text-[11px] font-semibold tabular-nums text-primary-foreground">{count}</span>;
  if (section.items.length === 1) {
    const only = section.items[0];
    return (
      <Link href={menuHref(only)} aria-current={active ? 'page' : undefined} className={cls}>
        {only.label}
        {badge}
      </Link>
    );
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={cls}>
        {section.label}
        {badge}
        <ChevronDown className="h-3.5 w-3.5 opacity-60" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        {section.items.map((i) => (
          <TopMenuItem key={i.label} item={i} roles={roles} active={menuHref(i) === activeHref} />
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function TopMenuItem({ item, roles, active }: { item: MenuSection['items'][number]; roles: string[]; active: boolean }) {
  const IconC = item.icon ? ICONS[item.icon] : undefined;
  const n = useMenuBadge(item.badge, roles);
  return (
    <DropdownMenuItem asChild>
      <Link href={menuHref(item)} aria-current={active ? 'page' : undefined} className={cn('flex items-center gap-2.5', active && 'font-medium text-primary')}>
        {IconC && <IconC className="h-4 w-4 text-muted-foreground" />}
        <span className="flex-1 truncate">{item.label}</span>
        {n > 0 && <span className="rounded-full bg-primary-soft px-2 text-[11px] font-semibold tabular-nums text-primary">{n}</span>}
      </Link>
    </DropdownMenuItem>
  );
}

function UserMenu() {
  const user = useAuthStore((s) => s.user);
  const roles = useRoles();
  const signOut = useSignOut();
  if (!user) return null;
  const name = user.fullName || user.email;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="ml-1 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label={name}>
        <Avatar name={name} size="sm" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="font-normal">
          <span className="block truncate text-sm font-semibold">{user.fullName}</span>
          <span className="block truncate text-xs text-muted-foreground">{user.email}</span>
          <span className="mt-1 block truncate text-xs text-muted-foreground">{roles.map(roleLabel).join(', ')}</span>
        </DropdownMenuLabel>
        {CAN_SIGN_OUT && <DropdownMenuSeparator />}
        {CAN_SIGN_OUT && (
          <DropdownMenuItem onSelect={signOut}>
            <LogOut className="mr-2 h-4 w-4" /> {t('shell.signOut')}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Phones: the console menu in a sheet (both console layouts). */
function ConsoleSheet({ open, setOpen, menu, dark }: { open: boolean; setOpen: (v: boolean) => void; menu: MenuSection[]; dark: boolean }) {
  const roles = useRoles();
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent side="left" className={cn('flex w-80 flex-col', dark && 'dark bg-card text-foreground')}>
        <SheetHeader>
          <SheetTitle asChild>
            <span>
              <Brand href={landingFor(roles)} />
            </span>
          </SheetTitle>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto px-3">
          <SideMenu sections={menu} onNavigate={() => setOpen(false)} />
        </div>
        <div className="border-t border-border p-3">
          <UserCard />
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** A1: the workspace switcher, loaded only in a workspace app. */
const WorkspaceSwitcher = dynamic(() => import('./el-workspace').then((m) => m.WorkspaceSwitcher), { ssr: false, loading: () => <span className="block h-[46px] animate-pulse rounded-xl bg-muted" /> });
/** The page holding the workspace's members (its settings), if the app has one. */
const workspacePage = SPEC.tenancy?.settingsPage ? pathFor(SPEC.tenancy.settingsPage) : undefined;

export function ConsoleShell({ surface, menu: own, studio, children, workspace }: { surface: string; menu: MenuSection[]; studio?: string; children: React.ReactNode; workspace?: boolean }) {
  const [open, setOpen] = React.useState(false);
  // A1: the switcher belongs where people work in a workspace (a surface for workspace roles), not the platform's own
  const access = SPEC.surfaces[surface]?.access;
  const inWorkspace = workspace ?? (!!SPEC.tenancy && Array.isArray(access) && access.some((r) => SPEC.roles.some((x) => x.workspace && x.name === r)));
  const roles = useRoles();
  // V16: the automatic console, for its people, from every other side-menu layout
  const menu = React.useMemo(
    () => (SPEC.console && surface !== 'console' ? [...own, { label: t('console.title'), roles: SPEC.console.roles, items: [{ label: t('console.open'), href: '/console', icon: 'LayoutGrid', roles: SPEC.console.roles }] }] : own),
    [own, surface],
  );
  const { visible, activeHref } = useMenu(menu);
  const bell = Object.values(SPEC.pages).find((p) => p.surface === surface && p.blocks.some((b) => b.type === 'notifications'));
  const storefront = Object.values(SPEC.surfaces).find((s) => s.layout === 'storefront');
  const dark = SPEC.design.console.sidebar === 'dark';
  const darkNav = dark && 'dark text-foreground'; // a .dark subtree, like the dark footer
  const tools = (
    <>
      {storefront && (
        <Button asChild variant="ghost" size="sm" className="gap-1.5 rounded-full text-muted-foreground hover:text-foreground">
          <Link href={pathFor(storefront.home)}>
            <Globe className="h-4 w-4" /> <span className="hidden sm:inline">{t('shell.viewSite')}</span>
          </Link>
        </Button>
      )}
      <ThemeToggle />
      {bell && <NotificationBell page={bell.id} />}
    </>
  );
  if (SPEC.design.console.nav === 'topbar') {
    // The menu across the top (sections as menus), the page full width below.
    return (
      <div className={cn('min-h-screen', CANVAS)}>
        <header className={cn('sticky top-0 z-40 border-b border-border/70 bg-card/90 backdrop-blur-xl', darkNav)}>
          <div className="flex h-16 items-center gap-2 px-4 sm:px-6">
            <Button variant="ghost" size="icon" className="rounded-full lg:hidden" onClick={() => setOpen(true)} aria-label={t('shell.menu')}>
              <Menu className="h-5 w-5" />
            </Button>
            <Brand href={landingFor(roles)} />
            {inWorkspace && (
              <div className="ml-3 hidden w-56 md:block">
                <WorkspaceSwitcher settings={workspacePage} />
              </div>
            )}
            <nav data-studio={studio} aria-label={t('shell.sectionNav')} className="ml-6 hidden items-center gap-1 lg:flex">
              {visible.map((s) => (
                <TopMenuSection key={s.label} section={s} roles={roles} activeHref={activeHref} />
              ))}
            </nav>
            <div className="ml-auto flex items-center gap-1">
              {tools}
              <UserMenu />
            </div>
          </div>
        </header>
        <main>{children}</main>
        <ConsoleSheet open={open} setOpen={setOpen} menu={menu} dark={dark} />
      </div>
    );
  }
  return (
    <div className={cn('flex h-screen overflow-hidden', CANVAS)}>
      <aside className={cn('hidden w-[264px] shrink-0 flex-col border-r border-border/70 bg-card lg:flex', darkNav)}>
        <div className="flex h-16 items-center px-5">
          <Brand href={landingFor(roles)} />
        </div>
        {inWorkspace && (
          <div className="px-3 pt-1">
            <WorkspaceSwitcher settings={workspacePage} />
          </div>
        )}
        <div className="flex-1 overflow-y-auto px-3 pb-6 pt-3">
          <SideMenu sections={menu} studio={studio} />
        </div>
        <div className="border-t border-border/70 p-3">
          <UserCard />
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 shrink-0 items-center gap-2 border-b border-border/70 bg-card/80 px-4 backdrop-blur-xl sm:px-6">
          <Button variant="ghost" size="icon" className="rounded-full lg:hidden" onClick={() => setOpen(true)} aria-label={t('shell.menu')}>
            <Menu className="h-5 w-5" />
          </Button>
          <span className="lg:hidden">
            <Brand href={landingFor(roles)} />
          </span>
          <div className="ml-auto flex items-center gap-1">{tools}</div>
        </header>
        <main className="flex-1 overflow-y-auto">{children}</main>
      </div>
      <ConsoleSheet open={open} setOpen={setOpen} menu={menu} dark={dark} />
    </div>
  );
}

function AccountShell({ menu, studio, children }: { menu: MenuSection[]; studio?: string; children: React.ReactNode }) {
  const user = useAuthStore((s) => s.user);
  if (SPEC.design.account.nav === 'tabs') {
    return (
      <div className="min-h-[calc(100vh-4rem)]">
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:py-10">
          <div className="mb-8 border-b border-border/70">
            <PillMenu sections={menu} variant="tabs" studio={studio} />
          </div>
          {children}
        </div>
      </div>
    );
  }
  return (
    <div className="min-h-[calc(100vh-4rem)]">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[264px_1fr] lg:py-10">
        <aside className="hidden lg:sticky lg:top-24 lg:block lg:self-start">
          <div className="rounded-2xl border border-border/70 bg-card p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
            {user && (
              <div className="mb-4 flex items-center gap-3 border-b border-border/70 pb-4">
                <Avatar name={user.fullName || user.email} size="md" />
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{user.fullName}</span>
                  <span className="block truncate text-xs text-muted-foreground">{user.email}</span>
                </span>
              </div>
            )}
            <SideMenu sections={menu} studio={studio} />
          </div>
        </aside>
        <div className="min-w-0">
          <div className="mb-6 lg:hidden">
            <PillMenu sections={menu} studio={studio} />
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}

/** The layout for one surface (used by the generated route-group layouts). */
export function SurfaceLayout({ surface, children }: { surface: string; children: React.ReactNode }) {
  const s = SPEC.surfaces[surface];
  const pathname = usePathname();
  const { page } = pageForPath(pathname);
  const menu = s?.menu ? (SPEC.menus[s.menu] ?? []) : [];
  const menuMark = s?.menu ? `menus/${s.menu}` : undefined;
  // Split-screen auth pages render their own full-height layout (no store chrome).
  if (page?.layout === 'auth') return <AuthProvider><SignedInAway />{children}</AuthProvider>;
  if (s?.layout === 'console') {
    return (
      <AuthProvider>
        <Gate roles={s.access === 'public' ? [] : s.access}>
          <ConsoleShell surface={surface} menu={menu} studio={menuMark}>
            {children}
          </ConsoleShell>
        </Gate>
      </AuthProvider>
    );
  }
  const body =
    s?.layout === 'account' ? (
      <Gate roles={s.access === 'public' ? [] : s.access}>
        <AccountShell menu={menu} studio={menuMark}>{children}</AccountShell>
      </Gate>
    ) : (
      children
    );
  return (
    <AuthProvider>
      {/* The canvas spans the whole page, so the footer's top margin never shows a white band. */}
      <div className={cn('flex min-h-screen flex-col', s?.canvas === 'tinted' ? CANVAS : 'bg-background')}>
        <StorefrontHeader />
        <main className="flex-1">{body}</main>
        <StorefrontFooter />
      </div>
    </AuthProvider>
  );
}
