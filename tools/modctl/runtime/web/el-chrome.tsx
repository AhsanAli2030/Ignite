'use client';

/**
 * The chrome blocks — what an app composes its own header and footer from: `brand`, `navLinks`, `accountMenu`,
 * `themeToggle`, `mobileNav`, `bell`, `headerBar`, `footerLinks`, `socialLinks` and `smallPrint`.
 *
 * Each draws one piece and owns its behaviour: who is signed in (the view's session, which is unknown until the
 * client knows it, so nothing flashes from signed out to signed in), roles, the active page, closing on navigation,
 * focus, the theme and the words. None has an outer layout — no container, no bar height, no place in a row: the
 * app's own markup arranges them, and `parts` / `design.elements.<block>` style them. So two apps' headers share
 * their data (frontend.brand, navbar.account, menus, footer) and nothing of their look.
 */
import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTheme } from 'next-themes';
import { ChevronDownIcon, LogOutIcon, MenuIcon, MoonIcon, PanelLeftCloseIcon, PanelLeftOpenIcon, SunIcon, SunMoonIcon, UserRoundIcon } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { ICONS } from '@/app-gen/icons';
import { PaymentBadge, SOCIAL } from './brand-icons';
import { initials, part, usePrefersReducedMotion, type ElBase, type IconComp } from './el-kit';
import { menuHref, RING, useActive, useHref } from './el-nav';
import { imageUrl } from './image';
import { NotificationBell, useMenu, useMenuBadge, useSignOut, CAN_SIGN_OUT } from './layouts';
import { copyrightLine, footerNote, hasAny, house, pathFor, roleLabel, SPEC } from './spec';
import type { MenuItem, NavLink } from './types';
import { t } from './text';
import type { ViewCtx } from './view-hooks';

type Parts = Record<string, string> | undefined;

export interface LinkItem {
  label: string;
  to: string;
  icon?: IconComp;
  roles?: string[];
  when?: 'signedIn' | 'signedOut';
  exact?: boolean;
}

interface ActionItem extends LinkItem {
  variant?: 'primary' | 'outline';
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

/** Who sees an item, from the view's session: while it is unknown only the unconditional items show. */
function shownFor(v: ViewCtx) {
  return (x: { roles?: string[]; when?: string }) =>
    (x.when === 'signedIn' ? !!v.user : x.when === 'signedOut' ? v.user === null : true) && (!x.roles?.length || hasAny(v.roles, x.roles));
}

/** frontend.navbar.account for the viewer: signed out, its links; signed in, the links of each of your roles. */
export function accountGroups(v: ViewCtx): NavLink[][] {
  const acct = SPEC.navbar.account;
  const groups = v.user ? acct.byRole.filter((g) => hasAny(v.roles, g.roles)).map((g) => g.links) : v.user === null ? [signedOutLinks()] : [];
  return groups.filter((g) => g.length > 0);
}

/** The signed-out links, or the sign-in page when the manifest lists none. */
function signedOutLinks(): NavLink[] {
  const l = SPEC.navbar.account.signedOut;
  return l.length ? l : [{ label: t('el.chrome.signIn'), page: SPEC.auth.signInPage }];
}

export const linkTo = (l: NavLink) => pathFor(l.page, {}, l.query);
export const iconOf = (name?: string): IconComp | undefined => (name ? ICONS[name] : undefined);
const nameOf = (v: ViewCtx) => (v.user ? v.user.fullName || v.user.email : '');

function useMounted(): boolean {
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);
  return mounted;
}

/** A panel (sheet) that closes when the page changes. */
export function useClosingOnNavigation(): [boolean, (open: boolean) => void] {
  const [open, setOpen] = React.useState(false);
  const pathname = usePathname();
  React.useEffect(() => setOpen(false), [pathname]);
  return [open, setOpen];
}

// ── sideBar context ─────────────────────────────────────────────────────────────────────────────────

export const SideBarContext = React.createContext<{ collapsed: boolean } | null>(null);

/** Inside a sideBar: whether it is collapsed to its icons — the blocks in it then hide their words, never cut them off. */
export const useSideBar = () => React.useContext(SideBarContext);

// ── brand ───────────────────────────────────────────────────────────────────────────────────────────

export function ElBrand({ home, label, tagline, variant: asked = 'inline', studio, parts, className }: ElBase & { home?: string; label?: string; tagline?: boolean }) {
  const b = SPEC.brand;
  const inSide = useSideBar();
  // a collapsed sideBar has room for the mark alone; an open one stacks the area's name under the brand's
  const variant = inSide?.collapsed ? 'mark' : asked;
  const labelUnder = !!inSide && !!label && variant !== 'mark';
  const Mark = iconOf(b.logoIcon);
  const showName = variant !== 'mark';
  // how this app draws its mark (design.house.brandMark): a filled tile (the kit's own), a filled circle, an outlined
  // box, the glyph alone in the brand colour, or no mark at all beside the name
  const how = house().brandMark ?? 'tile';
  const filled = how === 'tile' || how === 'circle';
  const markBox = cn('flex shrink-0 items-center justify-center', filled ? 'bg-primary text-primary-foreground' : how === 'outline' ? 'border-2 border-primary text-primary' : 'text-primary');
  const round = how === 'circle' ? 'rounded-full' : 'rounded-md';
  const ink = filled ? 'text-primary-foreground' : 'text-primary';
  const mark =
    variant === 'name' ? null : b.logoUrl ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={imageUrl(b.logoUrl, 96)} alt="" {...part('brand', 'mark', parts, 'size-8 shrink-0 object-contain')} />
    ) : how === 'none' && showName ? null : Mark ? (
      <span data-house={how} {...part('brand', 'mark', parts, cn(markBox, how === 'bare' ? 'size-7' : cn('size-8', round)))}>
        {/* the glyph keeps its own colour: a restyled box (parts.mark) never paints it in the box's colour */}
        <Mark className={cn(how === 'bare' ? 'size-6' : 'size-[18px]', ink)} aria-hidden />
      </span>
    ) : variant === 'mark' || variant === 'stacked' ? (
      <span aria-hidden data-house={how} {...part('brand', 'mark', parts, cn(markBox, how === 'bare' ? 'ds-display size-9 text-2xl font-bold' : cn('size-9 text-sm font-bold', round)))}>
        <span className={ink}>{b.name.slice(0, 1)}</span>
      </span>
    ) : null;
  const words = showName ? (
    // stacked: the words take the whole width they sit in, so a long tagline is cut with an ellipsis inside it
    <span className={cn('grid min-w-0 max-w-full', variant === 'stacked' && 'w-full justify-items-center')}>
      <span
        {...part(
          'brand',
          'wordmark',
          parts,
          // inline sits in a bar beside other things, so a long name gives way; on its own the name wraps instead
          cn('ds-display min-w-0 max-w-full font-semibold leading-none tracking-tight', variant === 'inline' ? 'truncate text-lg' : variant === 'name' ? 'text-xl [overflow-wrap:anywhere]' : 'text-base'),
        )}
      >
        {b.name}
      </span>
      {tagline && b.tagline ? <span {...part('brand', 'tagline', parts, 'mt-1 max-w-full truncate text-xs text-muted-foreground')}>{b.tagline}</span> : null}
      {labelUnder ? <span {...part('brand', 'label', parts, 'mt-1 max-w-full truncate text-xs text-muted-foreground')}>{label}</span> : null}
    </span>
  ) : null;
  return (
    // never wider than what holds it: a long name or tagline gives way (an ellipsis) inside it
    <span {...part('brand', 'root', parts, cn('inline-flex min-w-0 max-w-full items-center gap-3', variant === 'stacked' && 'flex-col gap-1.5 text-center', className))} data-studio={studio}>
      <Link
        href={home ?? '/'}
        aria-label={showName ? undefined : t('el.nav.home', { brand: b.name })}
        {...part('brand', 'link', parts, cn('flex min-w-0 max-w-full items-center gap-2.5 rounded-md text-foreground', variant === 'stacked' && 'flex-col gap-1.5', RING))}
      >
        {mark}
        {words}
      </Link>
      {label && variant !== 'mark' && !labelUnder ? <span {...part('brand', 'label', parts, 'truncate text-sm text-muted-foreground')}>{label}</span> : null}
    </span>
  );
}

// ── navLinks ────────────────────────────────────────────────────────────────────────────────────────

const NAV_LINK: Record<string, string> = {
  plain: 'inline-flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground aria-[current=page]:text-foreground',
  underline:
    'relative inline-flex h-10 items-center gap-2 px-3 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground aria-[current=page]:text-foreground after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:rounded-full aria-[current=page]:after:bg-[var(--sel,var(--foreground))]',
  pill: 'inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground aria-[current=page]:bg-[var(--sel,var(--foreground))] aria-[current=page]:text-[var(--sel-fg,var(--background))]',
  list: 'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground aria-[current=page]:bg-muted aria-[current=page]:text-foreground',
  // a row of section tabs under the header: each tab the full height of the row, the current one marked by a bar on the edge
  tabs: 'relative inline-flex h-11 items-center gap-2 border-b-2 border-transparent px-3 text-sm font-medium text-muted-foreground transition-colors hover:border-border hover:text-foreground aria-[current=page]:border-[var(--sel,var(--primary))] aria-[current=page]:text-foreground',
};

export interface Entry {
  key: string;
  href: string;
  label: string;
  Icon?: IconComp;
  active: boolean;
  badge?: MenuItem['badge'];
}

export function NavEntry({ e, roles, el, cls, parts, onNavigate, compact, hidden, refer }: { e: Entry; roles: string[]; el: string; cls: string; parts: Parts; onNavigate?: () => void; compact?: boolean; hidden?: boolean; refer?: (x: HTMLElement | null) => void }) {
  const n = useMenuBadge(e.badge, roles);
  // compact (a collapsed sideBar): the icon alone, centred, its words kept for screen readers and as a tooltip.
  // A link folded behind "More" stays in the row, unseen, so its width is known when there is room again.
  return (
    <li ref={refer} className={cn('shrink-0', hidden && 'pointer-events-none invisible absolute')} aria-hidden={hidden || undefined}>
      <Link
        href={e.href}
        onClick={onNavigate}
        title={compact ? e.label : undefined}
        aria-current={e.active ? 'page' : undefined}
        {...part(el, 'link', parts, cn(cls, compact && 'relative justify-center gap-0 px-2', RING), e.active && 'active')}
      >
        {e.Icon ? (
          <e.Icon aria-hidden {...part(el, 'icon', parts, cn('size-4 shrink-0', compact && 'size-5'))} />
        ) : compact ? (
          <span aria-hidden className="flex size-5 items-center justify-center text-xs font-semibold">
            {e.label.slice(0, 1)}
          </span>
        ) : null}
        {compact ? <span className="sr-only">{e.label}</span> : e.label}
        {n > 0 ? (
          <span {...part(el, 'badge', parts, cn('rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-primary-foreground', compact && 'absolute -top-0.5 end-0.5 px-1'))}>{n}</span>
        ) : null}
      </Link>
    </li>
  );
}

/** The entries of `links` (shown to this viewer) or of a frontend.menus key (by role, with badges). */
export function useEntries(v: ViewCtx, links: LinkItem[] | undefined, menu: string | undefined): { entries: Entry[]; roles: string[] } {
  const shown = shownFor(v);
  const href = useHref();
  const active = useActive();
  const m = useMenu(menu ? (SPEC.menus[menu] ?? []) : []);
  if (menu) {
    return {
      roles: m.roles,
      entries: m.visible
        .flatMap((s) => s.items)
        .map((i) => ({ key: `${menuHref(i)}-${i.label}`, href: menuHref(i), label: i.label, Icon: iconOf(i.icon), active: menuHref(i) === m.activeHref, badge: i.badge })),
    };
  }
  return {
    roles: m.roles,
    entries: (links ?? []).filter(shown).map((l) => ({ key: `${l.to}-${l.label}`, href: href(l.to), label: l.label, Icon: l.icon, active: active(l.to, l.exact) })),
  };
}

/** How many of `count` links fit on one line of `root`, leaving room for the "More" button once some don't. */
function useFits(count: number, on: boolean, root: React.RefObject<HTMLElement | null>, items: React.MutableRefObject<(HTMLElement | null)[]>, more: React.RefObject<HTMLElement | null>, sizeKey: string): number {
  const [fit, setFit] = React.useState(count);
  const lastMore = React.useRef(88);
  React.useLayoutEffect(() => {
    const el = root.current;
    if (!on || !el) return setFit(count);
    const measure = () => {
      const widths = items.current.slice(0, count).map((x) => x?.offsetWidth ?? 0);
      if (!widths.length || widths.every((w) => w === 0)) return;
      const ul = el.querySelector('ul');
      const gap = ul ? parseFloat(getComputedStyle(ul).columnGap) || 0 : 0;
      const room = el.clientWidth;
      if (more.current?.offsetWidth) lastMore.current = more.current.offsetWidth;
      const all = widths.reduce((a, w) => a + w, 0) + gap * (count - 1);
      if (all <= room + 1) return setFit(count);
      let used = lastMore.current + gap;
      let n = 0;
      for (const w of widths) {
        if (used + w + gap > room) break;
        used += w + gap;
        n++;
      }
      setFit(Math.max(1, n));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, on, sizeKey]);
  return Math.min(fit, count);
}

export function ElNavLinks({
  v,
  links,
  menu,
  label,
  phone,
  overflow = 'more',
  variant = 'plain',
  studio,
  parts,
  className,
}: ElBase & { links?: LinkItem[]; menu?: string; label?: string; phone?: 'hide' | 'scroll' | 'show'; overflow?: 'more' | 'none' }) {
  const { entries, roles } = useEntries(v, links, menu);
  const compact = !!useSideBar()?.collapsed;
  const mode = phone ?? (variant === 'list' ? 'show' : 'hide');
  // a row is one line: the links that don't fit go behind "More" (a list, a scrolling row or `overflow: none` keep what they were)
  const folds = variant !== 'list' && mode !== 'scroll' && overflow === 'more';
  const root = React.useRef<HTMLElement>(null);
  const items = React.useRef<(HTMLElement | null)[]>([]);
  const more = React.useRef<HTMLButtonElement>(null);
  const fit = useFits(entries.length, folds, root, items, more, entries.map((e) => e.key).join('|'));
  if (!entries.length) return null;
  // the page you are on stays on the row: it takes the last place when it would fold away
  const at = entries.findIndex((e) => e.active);
  const shown = new Set(entries.map((_, i) => i).slice(0, at >= fit && fit > 0 ? fit - 1 : fit));
  if (at >= fit && fit > 0) shown.add(at);
  const folded = folds ? entries.map((e, i) => ({ e, i })).filter(({ i }) => !shown.has(i)) : [];
  return (
    <nav
      ref={root}
      aria-label={label ?? t(menu ? 'shell.sectionNav' : 'shell.mainNav')}
      {...part('navLinks', 'root', parts, cn(mode === 'hide' && 'max-md:hidden', mode === 'scroll' && 'min-w-0 max-w-full overflow-x-auto [scrollbar-width:none]', folds && 'flex min-w-0 flex-1 overflow-hidden', className))} data-studio={studio}
    >
      <ul {...part('navLinks', 'list', parts, variant === 'list' ? 'grid gap-1' : cn('flex items-center gap-1', mode === 'scroll' || folds ? 'flex-nowrap' : 'flex-wrap', folds && 'relative'))}>
        {entries.map((e, i) => {
          const away = folds && !shown.has(i);
          return (
            <NavEntry
              key={e.key}
              e={e}
              roles={roles}
              el="navLinks"
              cls={NAV_LINK[variant] ?? NAV_LINK.plain}
              parts={parts}
              compact={compact}
              hidden={away}
              refer={(x) => {
                items.current[i] = x;
              }}
            />
          );
        })}
        {folded.length ? (
          <li className="shrink-0">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button ref={more} type="button" {...part('navLinks', 'more', parts, cn(NAV_LINK[variant] ?? NAV_LINK.plain, 'cursor-pointer', RING))}>
                  {t('el.nav.more')}
                  <ChevronDownIcon aria-hidden className="size-4" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" {...part('navLinks', 'moreMenu', parts, 'min-w-48')}>
                {folded.map(({ e }) => (
                  <MoreEntry key={e.key} e={e} roles={roles} parts={parts} />
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </li>
        ) : null}
      </ul>
    </nav>
  );
}

/** A link folded behind "More": a menu item that goes to its page. */
function MoreEntry({ e, roles, parts }: { e: Entry; roles: string[]; parts: Parts }) {
  const n = useMenuBadge(e.badge, roles);
  return (
    <DropdownMenuItem asChild>
      <Link href={e.href} aria-current={e.active ? 'page' : undefined} {...part('navLinks', 'moreItem', parts, 'gap-2.5')}>
        {e.Icon ? <e.Icon aria-hidden className="size-4 shrink-0" /> : null}
        {e.label}
        {n > 0 ? <span className="ms-auto rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-primary-foreground">{n > 99 ? '99+' : n}</span> : null}
      </Link>
    </DropdownMenuItem>
  );
}

// ── themeToggle ─────────────────────────────────────────────────────────────────────────────────────

export function ElThemeToggle({ label, variant: asked = 'icon', studio, parts, className }: ElBase & { label?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const variant = useSideBar()?.collapsed && (asked === 'text' || asked === 'segmented') ? 'icon' : asked;
  const mounted = useMounted();
  const dark = mounted && resolvedTheme === 'dark';
  const set = (d: boolean) => setTheme(d ? 'dark' : 'light');
  if (variant === 'switch') {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={mounted ? dark : undefined}
        aria-label={label ?? t('el.chrome.darkMode')}
        onClick={() => set(!dark)}
        {...part('themeToggle', 'root', parts, cn('inline-flex h-6 w-11 shrink-0 items-center rounded-full border border-border bg-muted p-0.5 transition-colors dark:bg-primary', RING, className))} data-studio={studio}
      >
        <span {...part('themeToggle', 'thumb', parts, 'flex size-5 items-center justify-center rounded-full bg-background text-foreground shadow-sm transition-transform dark:translate-x-5')}>
          <SunIcon aria-hidden className="size-3 dark:hidden" />
          <MoonIcon aria-hidden className="hidden size-3 dark:block" />
        </span>
      </button>
    );
  }
  if (variant === 'segmented') {
    const opt = 'rounded-full px-3 py-1 text-xs font-medium transition-colors';
    return (
      <div role="group" aria-label={label ?? t('el.nav.theme')} {...part('themeToggle', 'root', parts, cn('inline-flex items-center gap-0.5 rounded-full border border-border p-0.5', className))} data-studio={studio}>
        <button
          type="button"
          aria-pressed={mounted ? !dark : undefined}
          onClick={() => set(false)}
          {...part('themeToggle', 'option', parts, cn(opt, 'bg-background text-foreground shadow-sm dark:bg-transparent dark:text-muted-foreground dark:shadow-none', RING))}
        >
          {t('el.chrome.light')}
        </button>
        <button
          type="button"
          aria-pressed={mounted ? dark : undefined}
          onClick={() => set(true)}
          {...part('themeToggle', 'option', parts, cn(opt, 'text-muted-foreground dark:bg-background dark:text-foreground dark:shadow-sm', RING))}
        >
          {t('el.chrome.dark')}
        </button>
      </div>
    );
  }
  if (variant === 'text') {
    return (
      <button
        type="button"
        onClick={() => set(!dark)}
        {...part('themeToggle', 'root', parts, cn('inline-flex w-fit items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground transition hover:text-foreground', RING, className))} data-studio={studio}
      >
        <SunMoonIcon aria-hidden {...part('themeToggle', 'icon', parts, 'size-4')} />
        <span {...part('themeToggle', 'label', parts)}>{label ?? t('el.nav.theme')}</span>
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={() => set(!dark)}
      aria-label={label ?? t('shell.toggleTheme')}
      {...part('themeToggle', 'root', parts, cn('inline-flex size-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground', RING, className))} data-studio={studio}
    >
      <SunIcon aria-hidden className="size-[18px] dark:hidden" />
      <MoonIcon aria-hidden className="hidden size-[18px] dark:block" />
    </button>
  );
}

/** The light / dark switch as a row of words, inside a panel. */
function ThemeRow({ el, parts }: { el: string; parts: Parts }) {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <button
      type="button"
      onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
      {...part(el, 'theme', parts, cn('inline-flex w-fit items-center gap-2 rounded-md px-3 py-1.5 text-sm text-muted-foreground transition hover:bg-muted hover:text-foreground', RING))}
    >
      <SunMoonIcon aria-hidden className="size-4" />
      {t('el.nav.theme')}
    </button>
  );
}

// ── accountMenu ─────────────────────────────────────────────────────────────────────────────────────

const FACE_SHAPE: Record<string, string> = { circle: 'rounded-full', rounded: 'rounded-lg', square: 'rounded-none', none: '' };

const TRIGGER: Record<string, string> = {
  face: 'inline-flex shrink-0 items-center justify-center rounded-full p-1 transition hover:opacity-90',
  pill: 'inline-flex h-10 shrink-0 items-center gap-2 rounded-full border border-border bg-background ps-3 pe-1 text-foreground transition hover:shadow-md data-[state=open]:shadow-md',
  name: 'inline-flex h-10 shrink-0 items-center gap-2 rounded-md px-1.5 text-sm font-medium text-foreground transition hover:bg-muted data-[state=open]:bg-muted',
  text: 'inline-flex h-10 shrink-0 items-center gap-1.5 text-sm font-medium text-foreground underline-offset-4 transition hover:underline data-[state=open]:underline',
  icon: 'inline-flex size-10 shrink-0 items-center justify-center rounded-md text-foreground transition hover:bg-muted data-[state=open]:bg-muted',
  button: 'ds-shape inline-flex h-10 shrink-0 items-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90',
};

const QUIET = 'inline-flex h-10 items-center rounded-md px-2 text-sm font-medium text-foreground underline-offset-4 transition hover:underline';
const SOLID = 'ds-shape inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90';
const OUTLINE = 'ds-shape inline-flex h-10 items-center gap-2 rounded-md border border-border bg-background px-4 text-sm font-semibold text-foreground transition hover:bg-muted';

export function ElAccountMenu({
  v,
  face,
  icon,
  label,
  panel = 'dropdown',
  side,
  align = 'end',
  signedOut = 'menu',
  theme,
  variant = 'face',
  studio,
  parts,
  className,
}: ElBase & {
  face?: 'circle' | 'rounded' | 'square' | 'none';
  icon?: IconComp;
  label?: string;
  panel?: 'dropdown' | 'sheet';
  side?: 'right' | 'left' | 'bottom';
  align?: 'start' | 'end';
  signedOut?: 'menu' | 'links' | 'button' | 'none';
  theme?: boolean;
}) {
  const href = useHref();
  const signOut = useSignOut();
  const { resolvedTheme, setTheme } = useTheme();
  const [open, setOpen] = useClosingOnNavigation();
  const inSide = useSideBar();
  const compact = !!inSide?.collapsed;
  const root = (state: string, children: React.ReactNode) => (
    <span {...part('accountMenu', 'root', parts, cn('inline-flex shrink-0 items-center gap-1', className), state)} data-studio={studio}>{children}</span>
  );

  // the session isn't known yet (server render, hydration): hold the space, show nothing either way
  if (v.user === undefined) {
    return <span aria-hidden {...part('accountMenu', 'root', parts, cn('inline-block h-10 shrink-0', variant === 'face' || variant === 'icon' ? 'w-10' : 'w-24', className), 'loading')} data-studio={studio} />;
  }

  if (v.user === null && signedOut !== 'menu') {
    if (signedOut === 'none') return null;
    const links = signedOutLinks();
    if (signedOut === 'button') {
      const l = links[0];
      return root(
        'signedOut',
        <Link href={href(linkTo(l))} data-slot="button" {...part('accountMenu', 'link', parts, cn(SOLID, RING))}>
          {l.label}
        </Link>,
      );
    }
    return root(
      'signedOut',
      <span {...part('accountMenu', 'links', parts, 'inline-flex items-center gap-1')}>
        {links.map((l, i) => (
          <Link key={`${l.page}-${l.label}`} href={href(linkTo(l))} {...part('accountMenu', 'link', parts, cn(i === 0 || links.length === 1 ? QUIET : i === 1 ? SOLID : OUTLINE, RING))}>
            {l.label}
          </Link>
        ))}
      </span>,
    );
  }

  const user = v.user;
  const name = nameOf(v);
  const groups = accountGroups(v);
  if (!user && !groups.length) return null;
  const shape = face ?? (variant === 'button' || variant === 'text' ? 'none' : 'circle');
  const Glyph = icon ?? (variant === 'pill' ? MenuIcon : UserRoundIcon);
  const faceEl =
    shape === 'none' ? null : (
      <span
        {...part(
          'accountMenu',
          'face',
          parts,
          cn(
            'flex size-8 shrink-0 items-center justify-center text-xs font-semibold',
            FACE_SHAPE[shape] ?? FACE_SHAPE.circle,
            variant === 'button' ? 'size-7 bg-primary-foreground/20 text-primary-foreground' : user ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground',
          ),
        )}
      >
        {user ? initials(name) : <UserRoundIcon aria-hidden className="size-4" />}
      </span>
    );
  const words = label ?? (user?.firstName || t('el.chrome.account'));
  const chevron = <ChevronDownIcon aria-hidden {...part('accountMenu', 'chevron', parts, 'size-4 text-muted-foreground')} />;
  const glyph = <Glyph aria-hidden {...part('accountMenu', 'icon', parts, 'size-[18px]')} />;
  // a trigger that shows words is named by them; one that shows only a face or an icon says what it is
  const named = !compact && (variant === 'name' || variant === 'text' || variant === 'button');
  const content = compact ? (
    // a collapsed sideBar has room for a face (or the glyph) alone
    (faceEl ?? (user ? <span {...part('accountMenu', 'face', parts, 'flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground')}>{initials(name)}</span> : glyph))
  ) : variant === 'pill' ? (
      <>
        {glyph}
        {faceEl ?? <UserRoundIcon aria-hidden className="size-4" />}
      </>
    ) : variant === 'name' ? (
      <>
        {faceEl}
        <span {...part('accountMenu', 'label', parts, 'max-w-32 truncate')}>{words}</span>
        {chevron}
      </>
    ) : variant === 'text' ? (
      <>
        {faceEl}
        <span {...part('accountMenu', 'label', parts, 'max-w-40 truncate')}>{words}</span>
        {chevron}
      </>
    ) : variant === 'button' ? (
      <>
        {faceEl}
        <span {...part('accountMenu', 'label', parts, 'max-w-40 truncate')}>{words}</span>
      </>
    ) : variant === 'icon' ? (
      glyph
    ) : (
      (faceEl ?? glyph)
    );
  const trigger = (
    <button
      type="button"
      aria-label={named ? undefined : t('el.nav.account')}
      {...(variant === 'button' ? { 'data-slot': 'button' } : {})}
      {...part('accountMenu', 'trigger', parts, cn(compact ? TRIGGER.face : (TRIGGER[variant] ?? TRIGGER.face), RING))}
    >
      {content}
    </button>
  );
  const roles = v.roles.map(roleLabel).join(', ');
  const flip = () => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark');

  if (panel === 'sheet') {
    const row = cn('flex items-center gap-3 rounded-lg px-3 py-2.5 text-base font-medium text-foreground transition-colors hover:bg-muted', RING);
    return root(
      user ? 'signedIn' : 'signedOut',
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>{trigger}</SheetTrigger>
        <SheetContent
          side={side ?? 'right'}
          {...part('accountMenu', 'panel', parts, cn('flex flex-col gap-5 overflow-y-auto p-6', side === 'bottom' ? 'max-h-[85svh] rounded-t-2xl' : 'w-[min(22rem,88vw)]'))}
        >
          <SheetTitle {...part('accountMenu', 'who', parts, 'grid gap-0.5 pe-8')}>
            {user ? (
              <>
                <span className="truncate text-lg font-semibold">{name}</span>
                <span className="truncate text-sm font-normal text-muted-foreground">{roles}</span>
              </>
            ) : (
              t('el.chrome.account')
            )}
          </SheetTitle>
          {groups.map((g, i) => (
            <React.Fragment key={i}>
              {i > 0 ? <div aria-hidden {...part('accountMenu', 'separator', parts, 'border-t border-border')} /> : null}
              <ul className="grid gap-1">
                {g.map((l) => {
                  const I = iconOf(l.icon);
                  return (
                    <li key={`${l.page}-${l.label}`}>
                      <Link href={href(linkTo(l))} onClick={() => setOpen(false)} {...part('accountMenu', 'item', parts, row)}>
                        {I ? <I aria-hidden className="size-5 text-muted-foreground" /> : null}
                        {l.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </React.Fragment>
          ))}
          <div className="mt-auto grid gap-2 border-t border-border pt-4">
            {theme ? <ThemeRow el="accountMenu" parts={parts} /> : null}
            {user && CAN_SIGN_OUT ? (
              <button
                type="button"
                onClick={() => void signOut()}
                {...part('accountMenu', 'signOut', parts, cn('inline-flex w-fit items-center gap-2 rounded-md px-3 py-1.5 text-sm text-muted-foreground transition hover:bg-muted hover:text-foreground', RING))}
              >
                <LogOutIcon aria-hidden className="size-4" />
                {t('shell.signOut')}
              </button>
            ) : null}
          </div>
        </SheetContent>
      </Sheet>,
    );
  }

  return root(
    user ? 'signedIn' : 'signedOut',
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align={align} side={inSide ? 'right' : undefined} {...part('accountMenu', 'panel', parts, 'w-64')}>
        {user ? (
          <>
            <DropdownMenuLabel {...part('accountMenu', 'who', parts, 'grid gap-0.5')}>
              <span className="truncate text-sm font-semibold">{name}</span>
              <span className="truncate text-xs font-normal text-muted-foreground">{roles}</span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator {...part('accountMenu', 'separator', parts)} />
          </>
        ) : null}
        {groups.map((g, i) => (
          <React.Fragment key={i}>
            {i > 0 ? <DropdownMenuSeparator {...part('accountMenu', 'separator', parts)} /> : null}
            {g.map((l) => {
              const I = iconOf(l.icon);
              return (
                <DropdownMenuItem key={`${l.page}-${l.label}`} asChild>
                  <Link href={href(linkTo(l))} {...part('accountMenu', 'item', parts, 'gap-2.5')}>
                    {I ? <I aria-hidden className="size-4 text-muted-foreground" /> : null}
                    {l.label}
                  </Link>
                </DropdownMenuItem>
              );
            })}
          </React.Fragment>
        ))}
        {theme ? (
          <>
            <DropdownMenuSeparator {...part('accountMenu', 'separator', parts)} />
            <DropdownMenuItem onSelect={flip} {...part('accountMenu', 'item', parts, 'gap-2.5')}>
              <SunMoonIcon aria-hidden className="size-4 text-muted-foreground" />
              {t('el.nav.theme')}
            </DropdownMenuItem>
          </>
        ) : null}
        {user && CAN_SIGN_OUT ? (
          <>
            <DropdownMenuSeparator {...part('accountMenu', 'separator', parts)} />
            <DropdownMenuItem onSelect={() => void signOut()} {...part('accountMenu', 'signOut', parts, 'gap-2.5')}>
              <LogOutIcon aria-hidden className="size-4 text-muted-foreground" />
              {t('shell.signOut')}
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>,
  );
}

// ── mobileNav ───────────────────────────────────────────────────────────────────────────────────────

export function ElMobileNav({
  v,
  links,
  menu,
  actions,
  account = true,
  theme,
  notes,
  brand = true,
  icon,
  label,
  side = 'left',
  show = 'phone',
  children,
  variant = 'sheet',
  studio,
  parts,
  className,
}: ElBase & {
  links?: LinkItem[];
  menu?: string;
  actions?: ActionItem[];
  account?: boolean;
  theme?: boolean;
  notes?: { label: string }[];
  brand?: boolean;
  icon?: IconComp;
  label?: string;
  side?: 'left' | 'right' | 'top' | 'bottom';
  show?: 'phone' | 'tablet' | 'always';
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useClosingOnNavigation();
  const { entries, roles } = useEntries(v, links, menu);
  const shown = shownFor(v);
  const href = useHref();
  const signOut = useSignOut();
  const close = () => setOpen(false);
  const full = variant === 'full';
  const Glyph = icon ?? MenuIcon;
  const row = full
    ? 'ds-display flex items-center gap-3 py-1.5 text-3xl font-semibold tracking-tight text-muted-foreground transition-colors hover:text-foreground aria-[current=page]:text-foreground sm:text-4xl'
    : 'flex items-center gap-3 rounded-lg px-3 py-2.5 text-base font-medium text-foreground transition-colors hover:bg-muted aria-[current=page]:bg-muted';
  const acct = account ? accountGroups(v).flat() : [];
  const acts = (actions ?? []).filter(shown);
  const wide = side === 'top' || side === 'bottom';
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button
          type="button"
          aria-label={label ? undefined : t('shell.menu')}
          {...part(
            'mobileNav',
            'trigger',
            parts,
            cn(
              'inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-md text-foreground transition hover:bg-muted',
              label ? 'px-3 text-sm font-medium' : 'w-10',
              show === 'phone' && 'md:hidden',
              show === 'tablet' && 'lg:hidden',
              RING,
              className,
            ),
          )}
          data-studio={studio}
        >
          <Glyph aria-hidden {...part('mobileNav', 'icon', parts, 'size-5')} />
          {label ? <span {...part('mobileNav', 'label', parts)}>{label}</span> : null}
        </button>
      </SheetTrigger>
      <SheetContent
        side={side}
        {...part(
          'mobileNav',
          'panel',
          parts,
          cn('flex flex-col gap-6 overflow-y-auto p-6', full ? 'h-svh w-screen max-w-none p-8 sm:max-w-none sm:p-12' : wide ? 'max-h-[85svh]' : 'w-[min(22rem,88vw)]'),
        )}
      >
        <SheetTitle className="sr-only">{label ?? t('shell.menu')}</SheetTitle>
        {brand ? (
          <div {...part('mobileNav', 'brand', parts, 'pe-8')}>
            <ElBrand v={v} />
          </div>
        ) : null}
        {entries.length ? (
          <nav aria-label={t(menu ? 'shell.sectionNav' : 'shell.mainNav')} {...part('mobileNav', 'links', parts)}>
            <ul className={cn('grid', full ? 'gap-1' : 'gap-0.5')}>
              {entries.map((e) => (
                <NavEntry key={e.key} e={e} roles={roles} el="mobileNav" cls={cn(row, RING)} parts={parts} onNavigate={close} />
              ))}
            </ul>
          </nav>
        ) : null}
        {acts.length ? (
          <div {...part('mobileNav', 'actions', parts, 'grid gap-2')}>
            {acts.map((a) => (
              <Link key={`${a.to}-${a.label}`} href={href(a.to)} onClick={close} data-slot="button" {...part('mobileNav', 'action', parts, cn(a.variant === 'primary' ? SOLID : OUTLINE, 'h-11 w-full justify-center', RING))}>
                {a.icon ? <a.icon aria-hidden className="size-4" /> : null}
                {a.label}
              </Link>
            ))}
          </div>
        ) : null}
        {acct.length ? (
          <ul {...part('mobileNav', 'account', parts, 'grid gap-0.5 border-t border-border pt-4')}>
            {acct.map((l) => {
              const I = iconOf(l.icon);
              return (
                <li key={`${l.page}-${l.label}`}>
                  <Link href={href(linkTo(l))} onClick={close} {...part('mobileNav', 'link', parts, cn('flex items-center gap-3 rounded-lg px-3 py-2.5 text-base font-medium text-foreground transition-colors hover:bg-muted', RING))}>
                    {I ? <I aria-hidden className="size-5 text-muted-foreground" /> : null}
                    {l.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : null}
        <div {...part('mobileNav', 'foot', parts, 'mt-auto grid gap-3 border-t border-border pt-4')}>
          {notes?.map((n, i) => (
            <p key={i} {...part('mobileNav', 'note', parts, 'text-sm text-muted-foreground')}>
              {n.label}
            </p>
          ))}
          {children}
          {theme ? <ThemeRow el="mobileNav" parts={parts} /> : null}
          {account && v.user && CAN_SIGN_OUT ? (
            <button
              type="button"
              onClick={() => void signOut()}
              {...part('mobileNav', 'signOut', parts, cn('inline-flex w-fit items-center gap-2 rounded-md px-3 py-1.5 text-sm text-muted-foreground transition hover:bg-muted hover:text-foreground', RING))}
            >
              <LogOutIcon aria-hidden className="size-4" />
              {t('shell.signOut')}
            </button>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}

// ── bell ────────────────────────────────────────────────────────────────────────────────────────────

export function ElBell({ v, studio, parts, className }: ElBase) {
  const n = SPEC.navbar.notifications;
  if (!n || !v.user) return null;
  return (
    <span {...part('bell', 'root', parts, cn('inline-flex shrink-0', className))} data-studio={studio}>
      <NotificationBell page={n.page} triggerClassName={parts?.trigger} />
    </span>
  );
}

// ── headerBar ───────────────────────────────────────────────────────────────────────────────────────

const BAR: Record<string, string> = {
  sticky: 'sticky top-0 bg-background',
  static: 'relative',
  overlay: 'fixed inset-x-0 top-0 transition-colors duration-300 data-[state=scrolled]:bg-background/95 data-[state=scrolled]:shadow-sm data-[state=scrolled]:backdrop-blur',
  autoHide: 'sticky top-0 bg-background transition-transform duration-300 data-[state=hidden]:-translate-y-full motion-reduce:transition-none',
};

/** The header landmark, aware of the scroll: `data-state` is top, scrolled or (autoHide, scrolling down) hidden. */
export function ElHeaderBar({ children, variant = 'sticky', studio, parts, className }: ElBase & { children?: React.ReactNode }) {
  const [state, setState] = React.useState<'top' | 'scrolled' | 'hidden'>('top');
  const reduced = usePrefersReducedMotion();
  React.useEffect(() => {
    if (variant === 'static') return;
    let last = window.scrollY;
    const on = () => {
      const y = window.scrollY;
      const down = y > last;
      last = y;
      setState(y <= 8 ? 'top' : variant === 'autoHide' && down && y > 96 && !reduced ? 'hidden' : 'scrolled');
    };
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, [variant, reduced]);
  return <header {...part('headerBar', 'root', parts, cn('z-40 w-full', BAR[variant] ?? BAR.sticky, className), variant === 'static' ? undefined : state)} data-studio={studio}>{children}</header>;
}

// ── sideBar ─────────────────────────────────────────────────────────────────────────────────────────

/**
 * Side navigation that can't be drawn wrong: in the page's flow beside it (the compiler places it; the page and footer
 * are never under it and nothing is offset), sticky at full height from md up, hidden on phones (a mobileNav carries
 * its links there). `open`: always open. `toggle`: open, and a button collapses it to icons. `rail`: icons with their names
 * as tooltips, and the same button opens it. Either way it stays beside the page: it never lies over what someone is reading,
 * and the choice is remembered on this device. While collapsed, the blocks inside read useSideBar() and hide their words.
 */
export function ElSideBar({ v, children, label, side = 'left', variant = 'open', studio, parts, className }: ElBase & { children?: React.ReactNode; label?: string; side?: 'left' | 'right' }) {
  const rail = variant === 'rail';
  const foldable = rail || variant === 'toggle';
  const key = `sideBar:${v.surface}`;
  const [folded, setFolded] = React.useState(rail);
  React.useEffect(() => {
    if (!foldable) return;
    try {
      const saved = localStorage.getItem(key);
      if (saved) setFolded(saved === 'collapsed');
    } catch {
      /* private mode: as drawn */
    }
  }, [foldable, key]);
  const collapsed = foldable && folded;
  const ctx = React.useMemo(() => ({ collapsed }), [collapsed]);
  const end = side === 'right';
  const flip = () => {
    const next = !folded;
    setFolded(next);
    try {
      localStorage.setItem(key, next ? 'collapsed' : 'open');
    } catch {
      /* not remembered */
    }
  };
  return (
    <aside
      aria-label={label ?? t('el.chrome.sideBar')}
      {...part(
        'sideBar',
        'root',
        parts,
        cn(
          'relative z-30 hidden shrink-0 md:sticky md:top-0 md:flex md:h-svh md:self-start',
          collapsed ? 'md:w-[4.5rem]' : 'md:w-64',
          foldable && 'transition-[width] duration-200 motion-reduce:transition-none',
          end && 'md:order-last',
          className,
        ),
        collapsed ? 'collapsed' : 'open',
      )}
      data-studio={studio}
    >
      <div {...part('sideBar', 'panel', parts, cn('flex h-full w-full flex-col gap-4 overflow-y-auto overflow-x-hidden border-border bg-background px-3 py-5', end ? 'border-s' : 'border-e'))}>
        <SideBarContext.Provider value={ctx}>{children}</SideBarContext.Provider>
        {foldable ? (
          <button
            type="button"
            onClick={flip}
            aria-expanded={!collapsed}
            aria-label={t(collapsed ? 'el.chrome.expand' : 'el.chrome.collapse')}
            title={t(collapsed ? 'el.chrome.expand' : 'el.chrome.collapse')}
            {...part('sideBar', 'toggle', parts, cn('mt-auto inline-flex size-10 shrink-0 items-center justify-center self-start rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground', RING))}
          >
            {collapsed ? <PanelLeftOpenIcon aria-hidden className="size-[18px]" /> : <PanelLeftCloseIcon aria-hidden className="size-[18px]" />}
          </button>
        ) : null}
      </div>
    </aside>
  );
}

// ── footer blocks ───────────────────────────────────────────────────────────────────────────────────

export function ElFooterLinks({ v, columns, variant = 'columns', studio, parts, className }: ElBase & { columns?: FooterColumn[] }) {
  const shown = shownFor(v);
  const href = useHref();
  const fromSpec: FooterColumn[] = (SPEC.footer?.columns ?? []).map((c) => ({ title: c.title, lines: c.links.map((l) => ({ label: l.label, to: linkTo(l) })) }));
  const cols = (columns ?? fromSpec).map((c) => ({ ...c, lines: c.lines.filter(shown) })).filter((c) => c.lines.length > 0);
  if (!cols.length) return null;
  const cls = 'rounded-sm text-sm text-muted-foreground transition-colors hover:text-foreground';
  const line = (l: FooterLine) =>
    l.to ? (
      <Link href={href(l.to)} {...part('footerLinks', 'line', parts, cn(cls, RING))}>
        {l.label}
      </Link>
    ) : l.href ? (
      <a href={l.href} {...(l.href.startsWith('https://') ? { target: '_blank', rel: 'noopener noreferrer' } : {})} {...part('footerLinks', 'line', parts, cn(cls, RING))}>
        {l.label}
      </a>
    ) : (
      <span {...part('footerLinks', 'line', parts, 'text-sm text-muted-foreground')}>{l.label}</span>
    );
  if (variant === 'inline') {
    return (
      <div {...part('footerLinks', 'root', parts, className)} data-studio={studio}>
        <ul {...part('footerLinks', 'list', parts, 'flex flex-wrap items-center gap-x-6 gap-y-2')}>
          {cols.flatMap((c) =>
            c.lines.map((l, i) => (
              <li key={`${c.title}-${l.label}-${i}`}>{line(l)}</li>
            )),
          )}
        </ul>
      </div>
    );
  }
  return (
    <div {...part('footerLinks', 'root', parts, cn(variant === 'list' ? 'grid gap-6' : 'grid gap-8 [grid-template-columns:repeat(auto-fit,minmax(9rem,1fr))]', className))} data-studio={studio}>
      {cols.map((c) => (
        <div key={c.title} {...part('footerLinks', 'column', parts, 'grid content-start gap-3')}>
          <p {...part('footerLinks', 'title', parts, 'text-sm font-semibold text-foreground')}>{c.title}</p>
          <ul aria-label={c.title} {...part('footerLinks', 'list', parts, 'grid gap-2')}>
            {c.lines.map((l, i) => (
              <li key={`${l.label}-${i}`}>{line(l)}</li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function ElSocialLinks({ label, variant = 'icons', studio, parts, className }: ElBase & { label?: string }) {
  const items = SPEC.footer?.social ?? [];
  if (!items.length) return null;
  return (
    <ul aria-label={label ?? t('el.chrome.social')} {...part('socialLinks', 'root', parts, cn('flex flex-wrap items-center', variant === 'text' ? 'gap-x-5 gap-y-2' : 'gap-2', className))} data-studio={studio}>
      {items.map((s) => {
        const m = SOCIAL[s.network];
        if (!m) return null;
        return (
          <li key={`${s.network}-${s.href}`}>
            <a
              href={s.href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={variant === 'icons' ? m.label : undefined}
              {...part(
                'socialLinks',
                'link',
                parts,
                cn(
                  variant === 'icons'
                    ? 'inline-flex size-9 items-center justify-center rounded-full border border-border text-muted-foreground transition hover:text-foreground'
                    : 'inline-flex items-center gap-2 text-sm text-muted-foreground transition hover:text-foreground',
                  RING,
                ),
              )}
            >
              {variant !== 'text' ? <m.Icon {...part('socialLinks', 'icon', parts, 'size-4')} /> : null}
              {variant !== 'icons' ? m.label : null}
            </a>
          </li>
        );
      })}
    </ul>
  );
}

export function ElSmallPrint({ note, payments, variant = 'inline', studio, parts, className }: ElBase & { note?: string; payments?: boolean }) {
  const year = new Date().getFullYear();
  const noteText = footerNote(note ?? SPEC.footer?.note);
  const methods = payments ? (SPEC.footer?.payments ?? []) : [];
  const words = { year: String(year), brand: SPEC.brand.name };
  const line = copyrightLine({ standard: t('shell.copyright', words), plain: t('shell.copyrightPlain', words) }, noteText);
  return (
    <div {...part('smallPrint', 'root', parts, cn(variant === 'stacked' ? 'grid gap-2' : 'flex flex-wrap items-center gap-x-4 gap-y-2', house().smallPrint === 'split' && variant !== 'stacked' && 'justify-between', 'text-xs text-muted-foreground', className))} data-studio={studio} data-house={house().smallPrint}>
      {line ? <p {...part('smallPrint', 'copyright', parts)}>{line}</p> : null}
      {noteText ? <p {...part('smallPrint', 'note', parts)}>{noteText}</p> : null}
      {methods.length ? (
        <ul aria-label={t('shell.paymentMethods')} {...part('smallPrint', 'payments', parts, 'flex flex-wrap items-center gap-1.5')}>
          {methods.map((m) => (
            <li key={m}>
              <PaymentBadge method={m} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
