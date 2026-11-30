'use client';

/**
 * Kit elements `siteHeader` and `siteFooter`: a surface's top bar and its footer, drawn from data — the brand
 * (frontend.brand), links and actions, the account menu (frontend.navbar.account), a row of tabs (frontend.menus) and
 * footer columns — so a chrome is a few lines of JSON, and the variants, parts and design.elements say how it looks.
 */
import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTheme } from 'next-themes';
import { ChevronDownIcon, LogOutIcon, MenuIcon, MoonIcon, SunIcon, SunMoonIcon, UserRoundIcon } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { useAuthStore } from '@/lib/stores';
import { cn } from '@/lib/utils';
import { ICONS } from '@/app-gen/icons';
import { initials, part, tintOf, type ElBase, type IconComp } from './el-kit';
import { imageUrl } from './image';
import { NotificationBell, useMenu, useMenuBadge, useSignOut, CAN_SIGN_OUT } from './layouts';
import { copyrightLine, footerNote, hasAny, pathFor, roleLabel, SPEC } from './spec';
import type { MenuItem, NavLink } from './types';
import { t } from './text';
import { useRoles } from './ui';

type Parts = Record<string, string> | undefined;

interface NavItem {
  label: string;
  to: string;
  icon?: IconComp;
  roles?: string[];
  when?: 'signedIn' | 'signedOut';
  exact?: boolean;
  variant?: string;
}

interface FooterLine {
  label: string;
  to?: string;
  href?: string;
  roles?: string[];
  when?: 'signedIn' | 'signedOut';
}

interface FooterColumn {
  title: string;
  lines: FooterLine[];
}

export const RING = 'outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** Who sees an item: signed in or out, and the roles it names. */
function useShown() {
  const user = useAuthStore((s) => s.user);
  const roles = useRoles();
  return (x: { roles?: string[]; when?: string }) => (x.when === 'signedIn' ? !!user : x.when === 'signedOut' ? !user : true) && (!x.roles?.length || hasAny(roles, x.roles));
}

/** A link to the sign-in page brings the visitor back here afterwards. */
export function useHref() {
  const pathname = usePathname();
  const signIn = pathFor(SPEC.auth.signInPage);
  return (to: string) => (to === signIn ? `${to}?next=${encodeURIComponent(pathname)}` : to);
}

/** Whether a link is the current page: its own path exactly, or (unless `exact`) a page under it. */
export function useActive() {
  const pathname = usePathname();
  return (to: string, exact?: boolean) => {
    const path = to.split('?')[0];
    return exact || path === '/' ? pathname === path : pathname === path || pathname.startsWith(`${path}/`);
  };
}

function Brand({ el, parts, href, label }: { el: string; parts: Parts; href: string; label?: string }) {
  const b = SPEC.brand;
  const Mark = b.logoIcon ? ICONS[b.logoIcon] : undefined;
  return (
    <span className="flex min-w-0 items-center gap-3">
      {/* on a phone a long name gives way (an ellipsis) instead of running under the actions beside it */}
      <Link href={href} aria-label={t('el.nav.home', { brand: b.name })} {...part(el, 'brand', parts, cn('flex min-w-0 items-center gap-2.5 rounded-md text-foreground', RING))}>
        {b.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imageUrl(b.logoUrl, 96)} alt="" {...part(el, 'mark', parts, 'size-8 shrink-0 rounded-lg object-contain')} />
        ) : Mark ? (
          <span {...part(el, 'mark', parts, 'flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-primary text-primary-foreground')}>
            <Mark className="size-[18px]" aria-hidden />
          </span>
        ) : null}
        <span {...part(el, 'wordmark', parts, 'ds-display min-w-0 truncate py-0.5 text-lg font-semibold leading-none tracking-tight')}>{b.name}</span>
      </Link>
      {label ? (
        <span {...part(el, 'label', parts, 'hidden truncate border-s border-border ps-3 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground sm:inline')}>{label}</span>
      ) : null}
    </span>
  );
}

function ThemeSwitch({ el, parts, words }: { el: string; parts: Parts; words?: boolean }) {
  const { resolvedTheme, setTheme } = useTheme();
  const flip = () => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark');
  if (words) {
    return (
      <button type="button" onClick={flip} {...part(el, 'theme', parts, cn('inline-flex w-fit items-center gap-2 rounded-full px-3 py-1.5 text-sm text-muted-foreground transition hover:bg-muted hover:text-foreground', RING))}>
        <SunMoonIcon aria-hidden className="size-4" />
        {t('el.nav.theme')}
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={flip}
      aria-label={t('shell.toggleTheme')}
      {...part(el, 'theme', parts, cn('inline-flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground', RING))}
    >
      <SunIcon aria-hidden className="size-[18px] dark:hidden" />
      <MoonIcon aria-hidden className="hidden size-[18px] dark:block" />
    </button>
  );
}

/** frontend.navbar.account: its links when signed out; signed in, the links for each of your roles, and sign out. */
function useAccount() {
  const user = useAuthStore((s) => s.user);
  const roles = useRoles();
  const acct = SPEC.navbar.account;
  const groups = user ? acct.byRole.filter((g) => hasAny(roles, g.roles)).map((g) => g.links) : [acct.signedOut];
  return { user, roles, groups: groups.filter((g) => g.length > 0) };
}

function Account({ parts, look, theme }: { parts: Parts; look: string; theme?: boolean }) {
  const { user, roles, groups } = useAccount();
  const signOut = useSignOut();
  const href = useHref();
  const { resolvedTheme, setTheme } = useTheme();
  if (!user && !groups.length) return null;
  const name = user ? user.fullName || user.email : '';
  const item = (l: NavLink) => {
    const I = l.icon ? ICONS[l.icon] : undefined;
    return (
      <DropdownMenuItem key={`${l.page}-${l.label}`} asChild>
        <Link href={href(pathFor(l.page, {}, l.query))} className="gap-2.5">
          {I ? <I className="size-4 text-muted-foreground" aria-hidden /> : null}
          {l.label}
        </Link>
      </DropdownMenuItem>
    );
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={t('el.nav.account')}
          {...part(
            'siteHeader',
            'account',
            parts,
            cn('inline-flex h-10 shrink-0 items-center gap-2 rounded-full border border-border bg-background ps-3 pe-1 text-foreground transition hover:shadow-md data-[state=open]:shadow-md', RING),
          )}
        >
          {look === 'menu' ? <MenuIcon aria-hidden className="size-4" /> : null}
          {look === 'menu' && user?.firstName ? <span className="hidden max-w-24 truncate text-sm font-medium sm:inline">{user.firstName}</span> : null}
          <span {...part('siteHeader', 'accountFace', parts, cn('flex size-8 items-center justify-center rounded-full text-xs font-semibold', user ? tintOf(name) : 'bg-muted text-muted-foreground'))}>
            {user ? initials(name) : <UserRoundIcon aria-hidden className="size-4" />}
          </span>
          {look === 'name' && user?.firstName ? <span className="hidden max-w-24 truncate text-sm font-medium sm:inline">{user.firstName}</span> : null}
          {look === 'name' ? <ChevronDownIcon aria-hidden className="size-4 text-muted-foreground" /> : null}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64 rounded-xl">
        {user ? (
          <>
            <DropdownMenuLabel className="grid gap-0.5">
              <span className="truncate text-sm font-semibold">{name}</span>
              <span className="truncate text-xs font-normal text-muted-foreground">{roles.map(roleLabel).join(', ')}</span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
          </>
        ) : null}
        {groups.map((g, i) => (
          <React.Fragment key={i}>
            {i > 0 ? <DropdownMenuSeparator /> : null}
            {g.map(item)}
          </React.Fragment>
        ))}
        {theme ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')} className="gap-2.5">
              <SunMoonIcon aria-hidden className="size-4 text-muted-foreground" />
              {t('el.nav.theme')}
            </DropdownMenuItem>
          </>
        ) : null}
        {user && CAN_SIGN_OUT ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => void signOut()} className="gap-2.5">
              <LogOutIcon aria-hidden className="size-4 text-muted-foreground" />
              {t('shell.signOut')}
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function menuHref(i: MenuItem): string {
  return i.href ?? (i.page ? pathFor(i.page) : '#');
}

function Tab({ item, roles, active, parts }: { item: MenuItem; roles: string[]; active: boolean; parts: Parts }) {
  const n = useMenuBadge(item.badge, roles);
  const I = item.icon ? ICONS[item.icon] : undefined;
  return (
    <li className="shrink-0">
      <Link
        href={menuHref(item)}
        aria-current={active ? 'page' : undefined}
        {...part(
          'siteHeader',
          'tab',
          parts,
          cn(
            'relative inline-flex h-11 items-center gap-2 rounded-sm px-3 text-sm font-medium transition-colors',
            RING,
            active ? 'text-foreground after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full after:bg-[var(--sel,var(--foreground))]' : 'text-muted-foreground hover:text-foreground',
          ),
          active && 'active',
        )}
      >
        {I ? <I aria-hidden className="size-4" /> : null}
        {item.label}
        {n > 0 ? <span className="rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-primary-foreground">{n}</span> : null}
      </Link>
    </li>
  );
}

function Tabs({ menu, parts }: { menu: string; parts: Parts }) {
  const { roles, visible, activeHref } = useMenu(SPEC.menus[menu] ?? []);
  const entries = visible.flatMap((s) => s.items);
  if (!entries.length) return null;
  return (
    <nav aria-label={t('shell.sectionNav')} {...part('siteHeader', 'tabs', parts, 'border-t border-border/70')}>
      <ul {...part('siteHeader', 'tabList', parts, 'mx-auto flex w-full max-w-7xl gap-1 overflow-x-auto px-4 [scrollbar-width:none] sm:px-6 lg:px-8')}>
        {entries.map((i) => (
          <Tab key={`${menuHref(i)}-${i.label}`} item={i} roles={roles} active={menuHref(i) === activeHref} parts={parts} />
        ))}
      </ul>
    </nav>
  );
}

const ACTION: Record<string, string> = {
  link: 'hidden rounded-full px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground aria-[current=page]:text-foreground sm:inline-flex',
  primary: 'ds-shape inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90',
  outline: 'ds-shape inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-border bg-background px-4 text-sm font-semibold text-foreground transition hover:bg-muted',
};

function Drawer({
  links,
  actions,
  notes,
  tabs,
  account,
  theme,
  always,
  parts,
}: {
  links: NavItem[];
  actions: NavItem[];
  notes?: { label: string }[];
  tabs?: string;
  account?: boolean;
  theme?: boolean;
  always: boolean;
  parts: Parts;
}) {
  const [open, setOpen] = React.useState(false);
  const pathname = usePathname();
  const href = useHref();
  const active = useActive();
  const { user, groups } = useAccount();
  const menu = useMenu(tabs ? (SPEC.menus[tabs] ?? []) : []);
  const signOut = useSignOut();
  React.useEffect(() => setOpen(false), [pathname]);
  const row = (key: string, to: string, label: string, Icon?: IconComp, current?: boolean) => (
    <Link
      key={key}
      href={to}
      aria-current={current ? 'page' : undefined}
      {...part('siteHeader', 'drawerLink', parts, cn('flex items-center gap-3 rounded-xl px-3 py-2.5 text-base font-medium text-foreground transition-colors hover:bg-muted aria-[current=page]:bg-muted', RING))}
    >
      {Icon ? <Icon aria-hidden className="size-5 text-muted-foreground" /> : null}
      {label}
    </Link>
  );
  const accountLinks = account ? groups.flat() : [];
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button
          type="button"
          aria-label={t('shell.menu')}
          {...part('siteHeader', 'drawerButton', parts, cn('inline-flex size-10 shrink-0 items-center justify-center rounded-full text-foreground transition hover:bg-muted', RING, !always && 'md:hidden'))}
        >
          <MenuIcon aria-hidden className="size-5" />
        </button>
      </SheetTrigger>
      <SheetContent side="left" {...part('siteHeader', 'drawer', parts, 'flex w-[min(22rem,88vw)] flex-col gap-6 overflow-y-auto p-6')}>
        <SheetTitle className="sr-only">{t('shell.menu')}</SheetTitle>
        {links.length ? (
          <nav aria-label={t('shell.mainNav')} className="grid gap-1 pt-6">
            {links.map((l) => row(`l-${l.to}-${l.label}`, href(l.to), l.label, l.icon, active(l.to, l.exact)))}
          </nav>
        ) : null}
        {menu.visible.length ? (
          <nav aria-label={t('shell.sectionNav')} className="grid gap-1">
            {menu.visible.flatMap((s) => s.items).map((i) => row(`m-${menuHref(i)}-${i.label}`, menuHref(i), i.label, i.icon ? ICONS[i.icon] : undefined, menuHref(i) === menu.activeHref))}
          </nav>
        ) : null}
        {actions.length ? (
          <div className="grid gap-2">
            {actions.map((a) => (
              <Link
                key={`a-${a.to}-${a.label}`}
                href={href(a.to)}
                data-slot="button"
                {...part('siteHeader', 'drawerAction', parts, cn(ACTION[a.variant === 'link' || !a.variant ? 'outline' : a.variant], 'h-11 w-full justify-center'))}
              >
                {a.icon ? <a.icon aria-hidden className="size-4" /> : null}
                {a.label}
              </Link>
            ))}
          </div>
        ) : null}
        {accountLinks.length ? (
          <div className="grid gap-1 border-t border-border pt-4">{accountLinks.map((l) => row(`acct-${l.page}-${l.label}`, href(pathFor(l.page, {}, l.query)), l.label, l.icon ? ICONS[l.icon] : undefined))}</div>
        ) : null}
        <div className="mt-auto grid gap-3 border-t border-border pt-4">
          {notes?.map((n, i) => (
            <p key={i} {...part('siteHeader', 'note', parts, 'text-sm text-muted-foreground')}>
              {n.label}
            </p>
          ))}
          {theme ? <ThemeSwitch el="siteHeader" parts={parts} words /> : null}
          {account && user && CAN_SIGN_OUT ? (
            <button type="button" onClick={() => void signOut()} className={cn('inline-flex w-fit items-center gap-2 rounded-full px-3 py-1.5 text-sm text-muted-foreground transition hover:bg-muted hover:text-foreground', RING)}>
              <LogOutIcon aria-hidden className="size-4" />
              {t('shell.signOut')}
            </button>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function ElSiteHeader({
  links = [],
  drawerLinks,
  actions = [],
  label,
  home,
  tabs,
  notes,
  account,
  theme,
  bell,
  drawer = 'phone',
  sticky = true,
  top,
  bottom,
  children,
  variant = 'bar',
  studio,
  parts,
  className,
}: ElBase & {
  links?: NavItem[];
  drawerLinks?: NavItem[];
  actions?: NavItem[];
  label?: string;
  home?: string;
  tabs?: string;
  notes?: { label: string }[];
  account?: 'menu' | 'name';
  theme?: 'bar' | 'drawer' | 'menu';
  bell?: boolean;
  drawer?: 'phone' | 'always';
  sticky?: boolean;
  top?: React.ReactNode;
  bottom?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const shown = useShown();
  const href = useHref();
  const active = useActive();
  const visibleLinks = links.filter(shown);
  const visibleActions = actions.filter(shown);
  const [scrolled, setScrolled] = React.useState(false);
  React.useEffect(() => {
    if (variant !== 'transparent') return;
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, [variant]);
  const inDrawer = (drawerLinks ?? links).filter(shown);
  const hasDrawer = drawer === 'always' || inDrawer.length > 0 || visibleActions.length > 0 || !!tabs;
  const menuButton = hasDrawer ? (
    <Drawer links={inDrawer} actions={visibleActions} notes={notes} tabs={tabs} account={!!account} theme={!!theme} always={drawer === 'always'} parts={parts} />
  ) : null;
  const brand = <Brand el="siteHeader" parts={parts} href={home ?? '/'} label={label} />;
  const nav = visibleLinks.length ? (
    // many links on a narrow screen scroll inside the bar instead of pushing the page sideways
    <nav aria-label={t('shell.mainNav')} {...part('siteHeader', 'links', parts, 'hidden min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none] md:flex')}>
      {visibleLinks.map((l) => (
        <Link
          key={`${l.to}-${l.label}`}
          href={href(l.to)}
          aria-current={active(l.to, l.exact) ? 'page' : undefined}
          {...part('siteHeader', 'link', parts, cn('inline-flex items-center gap-2 rounded-full px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground aria-[current=page]:text-foreground', RING))}
        >
          {l.icon ? <l.icon aria-hidden className="size-4" /> : null}
          {l.label}
        </Link>
      ))}
    </nav>
  ) : null;
  // on a phone the drawer holds the secondary actions and the theme switch, so the bar keeps room for the
  // brand: only a primary action, the bell and the account stay in it
  const roomy = hasDrawer ? 'max-sm:hidden' : undefined;
  const right = (
    <div {...part('siteHeader', 'actions', parts, 'flex items-center justify-end gap-1.5 sm:gap-2')}>
      {visibleActions.map((a) => (
        <Link
          key={`${a.to}-${a.label}`}
          href={href(a.to)}
          aria-current={active(a.to, a.exact) ? 'page' : undefined}
          {...(a.variant === 'primary' || a.variant === 'outline' ? { 'data-slot': 'button' } : {})}
          {...part('siteHeader', 'action', parts, cn(ACTION[a.variant ?? 'link'] ?? ACTION.link, a.variant === 'outline' && roomy, RING))}
        >
          {a.icon ? <a.icon aria-hidden className="size-4" /> : null}
          {a.label}
        </Link>
      ))}
      {children}
      {bell && SPEC.navbar.notifications ? <NotificationBell page={SPEC.navbar.notifications.page} /> : null}
      {theme === 'bar' ? <span className={cn('contents', roomy)}><ThemeSwitch el="siteHeader" parts={parts} /></span> : null}
      {account ? <Account parts={parts} look={account} theme={theme === 'menu'} /> : null}
    </div>
  );
  const bar =
    variant === 'centered' ? (
      <div {...part('siteHeader', 'bar', parts, 'mx-auto grid h-16 w-full max-w-7xl grid-cols-[1fr_auto_1fr] items-center gap-4 px-4 sm:px-6 lg:px-8')}>
        <div className="flex min-w-0 items-center gap-2">
          {menuButton}
          {nav}
        </div>
        {brand}
        {right}
      </div>
    ) : variant === 'stacked' ? (
      <>
        <div {...part('siteHeader', 'bar', parts, 'mx-auto flex h-16 w-full max-w-7xl items-center gap-3 px-4 sm:px-6 lg:px-8')}>
          {menuButton}
          {brand}
          <div className="ms-auto">{right}</div>
        </div>
        {nav ? <div className="mx-auto hidden w-full max-w-7xl border-t border-border/70 px-4 py-1 sm:px-6 md:block lg:px-8">{nav}</div> : null}
      </>
    ) : (
      <div {...part('siteHeader', 'bar', parts, cn('mx-auto flex h-16 w-full max-w-7xl items-center gap-3 px-4 sm:px-6 lg:px-8', variant === 'floating' && 'rounded-2xl border border-border/70 bg-background/80 shadow-sm backdrop-blur'))}>
        {menuButton}
        {brand}
        {nav}
        <div className="ms-auto shrink-0">{right}</div>
      </div>
    );
  const clear = variant === 'transparent' && !scrolled;
  return (
    <header
      {...part(
        'siteHeader',
        'root',
        parts,
        cn(
          'z-40 w-full',
          sticky && variant !== 'transparent' && 'sticky top-0',
          variant === 'transparent' && 'fixed inset-x-0 top-0 transition-colors duration-300',
          variant === 'floating' ? 'px-3 pt-3' : clear ? 'bg-transparent' : 'border-b border-border/70 bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75',
          className,
        ),
        variant === 'transparent' ? (clear ? 'clear' : 'solid') : undefined,
      )}
      data-studio={studio}
    >
      {top ? <div {...part('siteHeader', 'top', parts)}>{top}</div> : null}
      {bar}
      {bottom ? <div {...part('siteHeader', 'bottom', parts)}>{bottom}</div> : null}
      {tabs ? <Tabs menu={tabs} parts={parts} /> : null}
    </header>
  );
}

export function ElSiteFooter({
  about,
  columns,
  note,
  theme,
  children,
  variant = 'columns',
  studio,
  parts,
  className,
}: ElBase & { about?: string; columns?: FooterColumn[]; note?: string; theme?: boolean; children?: React.ReactNode }) {
  const shown = useShown();
  const href = useHref();
  const f = SPEC.footer;
  const fromSpec: FooterColumn[] = (f?.columns ?? []).map((c) => ({ title: c.title, lines: c.links.map((l) => ({ label: l.label, to: pathFor(l.page, {}, l.query) })) }));
  const cols = (columns ?? fromSpec).map((c) => ({ ...c, lines: c.lines.filter(shown) })).filter((c) => c.lines.length > 0);
  const aboutText = about ?? f?.about;
  const noteText = footerNote(note ?? f?.note);
  const year = new Date().getFullYear();
  const line = (l: FooterLine) => {
    const cls = cn('rounded-sm text-sm text-muted-foreground transition-colors', (l.to || l.href) && 'hover:text-foreground', RING);
    if (l.to) {
      return (
        <Link href={href(l.to)} {...part('siteFooter', 'line', parts, cls)}>
          {l.label}
        </Link>
      );
    }
    if (l.href) {
      return (
        <a href={l.href} {...(l.href.startsWith('https://') ? { target: '_blank', rel: 'noopener noreferrer' } : {})} {...part('siteFooter', 'line', parts, cls)}>
          {l.label}
        </a>
      );
    }
    return <span {...part('siteFooter', 'line', parts, cls)}>{l.label}</span>;
  };
  const grid = cols.length ? (
    // columns: the brand and each column are siblings in one grid, so they share the width equally
    <div {...part('siteFooter', 'columns', parts, variant === 'columns' ? 'contents' : cn('grid gap-8', variant === 'minimal' ? 'sm:flex sm:flex-wrap sm:gap-x-10' : 'sm:grid-cols-2 lg:grid-cols-3'))}>
      {cols.map((c) => (
        <div key={c.title} {...part('siteFooter', 'column', parts, 'grid content-start gap-3')}>
          <p {...part('siteFooter', 'title', parts, 'text-xs font-semibold uppercase tracking-[0.16em] text-foreground')}>{c.title}</p>
          <ul className="grid gap-2" aria-label={c.title}>
            {c.lines.map((l, i) => (
              <li key={`${l.label}-${i}`}>{line(l)}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  ) : null;
  const bottom = (
    <div {...part('siteFooter', 'bottom', parts, 'mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-6 sm:px-6 lg:px-8')}>
      <p {...part('siteFooter', 'note', parts, 'text-xs text-muted-foreground')}>
        {[copyrightLine({ standard: t('shell.copyright', { year: String(year), brand: SPEC.brand.name }), plain: t('shell.copyrightPlain', { year: String(year), brand: SPEC.brand.name }) }, noteText), noteText].filter(Boolean).join(' · ')}
      </p>
      {theme ? <ThemeSwitch el="siteFooter" parts={parts} words /> : null}
    </div>
  );
  const brandBlock = (
    <div className="grid content-start gap-4">
      {variant === 'bigBrand' ? (
        <p {...part('siteFooter', 'wordmark', parts, 'ds-display text-[clamp(3rem,10vw,7.5rem)] font-semibold leading-[0.9] tracking-tight text-foreground')}>{SPEC.brand.name}</p>
      ) : (
        <Brand el="siteFooter" parts={parts} href="/" />
      )}
      {aboutText ? <p {...part('siteFooter', 'about', parts, 'max-w-sm text-sm leading-relaxed text-muted-foreground')}>{aboutText}</p> : null}
    </div>
  );
  return (
    <footer {...part('siteFooter', 'root', parts, cn('mt-24 border-t border-border bg-card/40', className))} data-studio={studio}>
      <div
        {...part(
          'siteFooter',
          'body',
          parts,
          cn(
            'mx-auto grid w-full max-w-7xl gap-12 px-4 py-14 sm:px-6 lg:px-8',
            variant === 'columns' && 'gap-10 sm:grid-cols-2 lg:grid-flow-col lg:grid-cols-none lg:auto-cols-fr',
            variant === 'minimal' && 'gap-8 py-10 md:grid-cols-[auto_1fr] md:items-start',
          ),
        )}
      >
        {brandBlock}
        {grid}
        {children}
      </div>
      {bottom}
    </footer>
  );
}
