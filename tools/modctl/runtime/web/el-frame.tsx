'use client';

/**
 * The frame blocks — the pieces that give a signed-in area a shape other than "a header with links, or a side menu":
 *
 *   tabBar       a bar of the area's sections: along the bottom (phones and up), a floating dock, or a column of icon
 *                tabs down the side from md up (a bottom bar on phones); the last tab can be the person's own ("Me").
 *   breadcrumbs  where you are, from the address: each level a link to its page — for areas with no lasting menu.
 *   launcher     an area's menu as a page of its own: a tile per section with its count, so a home can be the way in.
 *   dualSide     two columns down the side: the menu's sections as icons, and the chosen section's pages beside them.
 *
 * Like the chrome blocks they own their behaviour (who is signed in, roles, the current page, badges, focus, words) and
 * none of their look: `parts` and `design.elements.<block>` style them, tokens only.
 */
import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronRightIcon, ArrowLeftIcon, EllipsisIcon, LogOutIcon, MenuIcon, UserRoundIcon } from 'lucide-react';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { ICONS } from '@/app-gen/icons';
import { accountGroups, iconOf, linkTo, NavEntry, SideBarContext, useClosingOnNavigation, useEntries, type Entry, type LinkItem } from './el-chrome';
import { initials, part, type ElBase } from './el-kit';
import { RING, useHref } from './el-nav';
import { useMenu, useMenuBadge, useSignOut, CAN_SIGN_OUT } from './layouts';
import { house, pageForPath, pathFor, SPEC } from './spec';
import { t } from './text';
import { interpolate } from './format';

/** A page's title as a crumb: this page's filled in from its records; another page's templated title becomes its name. */
const crumbLabel = (page: { id: string; title: string }, v: ElBase['v']): string => {
  if (!page.title.includes('{')) return page.title;
  if (page.id === v.pageId) {
    const filled = interpolate(page.title, { page: v.page, params: v.params, query: v.query }).trim();
    if (filled && !filled.includes('{')) return filled;
  }
  const plain = page.title.replace(/\{[^{}]*\}/g, '').replace(/\s+/g, ' ').trim();
  return plain || page.id.replace(/[-_]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());
};
import type { MenuSection } from './types';

type Parts = Record<string, string> | undefined;

// ── tabBar ──────────────────────────────────────────────────────────────────────────────────────────

/**
 * How much room a bar fixed along the bottom takes, as `--frame-bottom` on the document: the compiler pads the area's
 * main by it, so the last row of a page is never under the bar.
 */
function useBottomRoom(ref: React.RefObject<HTMLElement | null>) {
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;
    const set = () => {
      const fixed = getComputedStyle(el).position === 'fixed' && el.offsetParent !== null;
      root.style.setProperty('--frame-bottom', fixed ? `${Math.ceil(el.getBoundingClientRect().height) + 12}px` : '0px');
    };
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    window.addEventListener('resize', set);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', set);
      root.style.setProperty('--frame-bottom', '0px');
    };
  }, [ref]);
}

const TAB_ROOT: Record<string, string> = {
  // a bar across the bottom of every screen
  bottom: 'fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur',
  // a floating dock, centred above the bottom edge
  floating: 'fixed inset-x-0 bottom-3 z-40 mx-auto w-fit max-w-[calc(100vw-1.5rem)] rounded-2xl border border-border bg-background/90 p-1.5 shadow-lg backdrop-blur',
  // a column of icon tabs down the side from md up; on phones the bottom bar
  side: 'fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:sticky md:top-0 md:h-svh md:w-24 md:shrink-0 md:self-start md:border-e md:border-t-0 md:pb-0 md:pt-4',
};
const TAB_LIST: Record<string, string> = {
  bottom: 'mx-auto flex max-w-2xl items-stretch justify-around',
  floating: 'flex items-center gap-1',
  side: 'mx-auto flex max-w-2xl items-stretch justify-around md:mx-0 md:h-full md:max-w-none md:flex-col md:justify-start md:gap-1 md:px-2',
};
const TAB: Record<string, string> = {
  bottom: 'relative flex min-h-14 min-w-14 flex-1 flex-col items-center justify-center gap-1 px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground aria-[current=page]:text-[var(--sel,var(--primary))]',
  floating: 'relative flex h-12 min-w-12 flex-col items-center justify-center gap-0.5 rounded-xl px-3 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground aria-[current=page]:bg-[var(--sel,var(--foreground))] aria-[current=page]:text-[var(--sel-fg,var(--background))]',
  side: 'relative flex min-h-14 min-w-14 flex-1 flex-col items-center justify-center gap-1 px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground aria-[current=page]:text-[var(--sel,var(--primary))] md:flex-none md:rounded-xl md:py-2.5 md:hover:bg-muted md:aria-[current=page]:bg-muted',
};

/**
 * The floating tab bar fills the open tab with a colour of its own: a design that sets only the open tab's text colour
 * (`aria-[current=page]:text-primary`) would put that colour on itself and hide the word (QA 2026-11-29: a physio app's
 * open tab read as an empty teal pill). Such a text colour is dropped; a design that sets the background too keeps both.
 */
function tabParts(parts: Parts, variant: string): Parts {
  const tab = parts?.tab;
  if (variant !== 'floating' || !tab || !/aria-\[current=page\]:text-/.test(tab) || /aria-\[current=page\]:bg-/.test(tab)) return parts;
  return { ...parts, tab: tab.split(/\s+/).filter((c) => !c.startsWith('aria-[current=page]:text-')).join(' ') };
}

function TabLink({ e, roles, variant, parts: given, onNavigate, fixed }: { e: Entry; roles: string[]; variant: string; parts: Parts; onNavigate?: () => void; fixed?: boolean }) {
  const n = useMenuBadge(e.badge, roles);
  const parts = tabParts(given, variant);
  return (
    <li className={fixed ? 'flex flex-none' : 'flex flex-1 md:flex-none'}>
      <Link href={e.href} onClick={onNavigate} aria-current={e.active ? 'page' : undefined} {...part('tabBar', 'tab', parts, cn(TAB[variant] ?? TAB.bottom, 'w-full', RING), e.active && 'active')}>
        <span className="relative">
          {e.Icon ? <e.Icon aria-hidden {...part('tabBar', 'icon', parts, 'size-5')} /> : <span aria-hidden className="flex size-5 items-center justify-center text-sm font-semibold">{e.label.slice(0, 1)}</span>}
          {n > 0 ? (
            <span {...part('tabBar', 'badge', parts, 'absolute -end-2.5 -top-1.5 min-w-4 rounded-full bg-primary px-1 text-center text-[10px] font-semibold leading-4 tabular-nums text-primary-foreground')}>
              {n > 99 ? '99+' : n}
            </span>
          ) : null}
        </span>
        <span {...part('tabBar', 'label', parts, 'max-w-[6rem] truncate')}>{e.label}</span>
      </Link>
    </li>
  );
}

/**
 * The area's sections as tabs: the first few on the bar, the rest (and the person's own links, when `account`) in a
 * sheet behind "More" / "Me". The current section is marked; badges count what needs attention.
 */
export function ElTabBar({ v, links, menu, label, account = true, max, variant = 'bottom', studio, parts, className }: ElBase & { links?: LinkItem[]; menu?: string; label?: string; account?: boolean; max?: number }) {
  const { entries, roles } = useEntries(v, links, menu);
  const ref = React.useRef<HTMLElement>(null);
  useBottomRoom(ref);
  const [open, setOpen] = useClosingOnNavigation();
  const href = useHref();
  const signOut = useSignOut();
  const acct = account && v.user ? accountGroups(v).flat() : [];
  const room = Math.max(2, max ?? (variant === 'side' ? 7 : 5)) - (acct.length || (account && v.user) ? 1 : 0);
  // the current section stays on the bar even when it would have gone behind "More"
  const at = entries.findIndex((e) => e.active);
  const fits = entries.length <= room + (acct.length || (account && v.user) ? 0 : 1) ? entries.length : room - 1;
  // what the last tab is in this app (design.house.tabMore): "More" over the sections that don't fit (the kit's own);
  // "Menu", opening every section; no last section tab at all, the bar scrolling sideways instead; or the person's own
  // face and first name, with the rest of the sections under their name
  const how = house().tabMore ?? 'more';
  const scroll = how === 'scroll';
  const onBar = scroll ? entries : entries.filter((_, i) => i < fits || i === at).slice(0, Math.max(fits, 1));
  const rest = entries.filter((e) => !onBar.includes(e));
  const inSheet = how === 'menu' ? entries : rest;
  const hasSheet = rest.length > 0 || (account && !!v.user) || (how === 'menu' && entries.length > 1);
  if (!entries.length) return null;
  const name = v.user ? v.user.fullName || v.user.email : '';
  const first = name.includes('@') ? '' : name.trim().split(/\s+/)[0];
  const face = !!v.user && (how === 'account' || !rest.length) && how !== 'menu';
  const meLabel = how === 'menu' ? t('el.frame.menu') : how === 'account' && v.user ? first || t('el.frame.me') : rest.length ? t('el.frame.more') : t('el.frame.me');
  return (
    <nav ref={ref} aria-label={label ?? t(menu ? 'shell.sectionNav' : 'shell.mainNav')} {...part('tabBar', 'root', parts, cn(TAB_ROOT[variant] ?? TAB_ROOT.bottom, className))} data-studio={studio}>
      <ul data-house={how} {...part('tabBar', 'list', parts, cn(TAB_LIST[variant] ?? TAB_LIST.bottom, scroll && 'max-w-full justify-start overflow-x-auto [scrollbar-width:none] md:overflow-x-visible'))}>
        {onBar.map((e) => (
          <TabLink key={e.key} e={e} roles={roles} variant={variant} parts={parts} fixed={scroll} />
        ))}
        {hasSheet ? (
          <li className={scroll ? 'flex flex-none' : 'flex flex-1 md:flex-none'}>
            <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open} {...part('tabBar', 'more', parts, cn(TAB[variant] ?? TAB.bottom, 'w-full cursor-pointer', RING))}>
              {how === 'menu' ? (
                <MenuIcon aria-hidden className="size-5" />
              ) : !face ? (
                <EllipsisIcon aria-hidden className="size-5" />
              ) : (
                <span aria-hidden {...part('tabBar', 'face', parts, 'flex size-6 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-foreground')}>
                  {initials(name)}
                </span>
              )}
              <span {...part('tabBar', 'label', parts, 'max-w-[6rem] truncate')}>{meLabel}</span>
            </button>
          </li>
        ) : null}
      </ul>
      {hasSheet ? (
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetContent side={variant === 'side' ? 'left' : 'bottom'} {...part('tabBar', 'sheet', parts, cn('flex flex-col gap-4 overflow-y-auto p-5', variant === 'side' ? 'w-[min(22rem,88vw)]' : 'max-h-[80svh] rounded-t-2xl'))}>
            <SheetTitle {...part('tabBar', 'sheetTitle', parts, 'text-base font-semibold')}>{meLabel}</SheetTitle>
            {inSheet.length ? (
              <ul className="grid gap-0.5">
                {inSheet.map((e) => (
                  <NavEntry key={e.key} e={e} roles={roles} el="tabBar" cls={cn('flex items-center gap-3 rounded-lg px-3 py-2.5 text-base font-medium text-foreground transition-colors hover:bg-muted aria-[current=page]:bg-muted', RING)} parts={parts} onNavigate={() => setOpen(false)} />
                ))}
              </ul>
            ) : null}
            {v.user ? (
              <div {...part('tabBar', 'account', parts, cn('grid gap-0.5', inSheet.length > 0 && 'border-t border-border pt-4'))}>
                <p className="flex items-center gap-3 px-3 pb-2 text-sm text-muted-foreground">
                  <UserRoundIcon aria-hidden className="size-4" />
                  <span className="truncate">{name}</span>
                </p>
                {acct.map((l) => {
                  const I = iconOf(l.icon);
                  return (
                    <Link key={`${l.page}-${l.label}`} href={href(linkTo(l))} onClick={() => setOpen(false)} {...part('tabBar', 'link', parts, cn('flex items-center gap-3 rounded-lg px-3 py-2.5 text-base font-medium text-foreground transition-colors hover:bg-muted', RING))}>
                      {I ? <I aria-hidden className="size-5 text-muted-foreground" /> : null}
                      {l.label}
                    </Link>
                  );
                })}
                {CAN_SIGN_OUT && <button type="button" onClick={() => void signOut()} {...part('tabBar', 'signOut', parts, cn('inline-flex items-center gap-3 rounded-lg px-3 py-2.5 text-base font-medium text-muted-foreground transition hover:bg-muted hover:text-foreground', RING))}>
                  <LogOutIcon aria-hidden className="size-5" />
                  {t('shell.signOut')}
                </button>}
              </div>
            ) : null}
          </SheetContent>
        </Sheet>
      ) : null}
    </nav>
  );
}

// ── breadcrumbs ─────────────────────────────────────────────────────────────────────────────────────

interface Crumb {
  href: string;
  label: string;
}

/** Each level of the address that is a page of the app, from the area's home down to this page. */
function useCrumbs(v: ElBase['v'], home: string | undefined): Crumb[] {
  const pathname = usePathname();
  return React.useMemo(() => {
    const segs = pathname.split('/').filter(Boolean);
    const out: Crumb[] = [];
    const start = home ? SPEC.pages[home] : v.surface ? SPEC.pages[SPEC.surfaces[v.surface]?.home ?? ''] : undefined;
    if (start) out.push({ href: pathFor(start.id), label: crumbLabel(start, v) });
    for (let i = 1; i <= segs.length; i++) {
      const at = `/${segs.slice(0, i).join('/')}`;
      const { page } = pageForPath(at);
      if (!page || out.some((c) => c.href === at)) continue;
      out.push({ href: at, label: crumbLabel(page, v) });
    }
    return out;
  }, [pathname, home, v.surface, v.pageId, v.page, v.params, v.query]);
}

/**
 * Where this page sits: each level a link (the last one is this page, marked current). `back` shows only the way up
 * — a back link to the level above — for frames with no lasting menu on phones.
 */
export function ElBreadcrumbs({ v, home, label, variant = 'chevron', studio, parts, className }: ElBase & { home?: string; label?: string }) {
  const crumbs = useCrumbs(v, home);
  if (crumbs.length < 2) return null;
  const up = crumbs[crumbs.length - 2];
  if (variant === 'back') {
    return (
      <nav aria-label={label ?? t('el.frame.breadcrumbs')} {...part('breadcrumbs', 'root', parts, cn('min-w-0', className))} data-studio={studio}>
        <Link href={up.href} {...part('breadcrumbs', 'back', parts, cn('inline-flex min-w-0 items-center gap-1.5 rounded-md py-1 text-sm font-medium text-muted-foreground transition hover:text-foreground', RING))}>
          <ArrowLeftIcon aria-hidden className="size-4 shrink-0" />
          <span className="truncate">{up.label}</span>
        </Link>
      </nav>
    );
  }
  return (
    <nav aria-label={label ?? t('el.frame.breadcrumbs')} {...part('breadcrumbs', 'root', parts, cn('min-w-0', className))} data-studio={studio}>
      <ol {...part('breadcrumbs', 'list', parts, 'flex min-w-0 flex-wrap items-center gap-1.5 text-sm')}>
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1;
          return (
            <li key={c.href} className="flex min-w-0 items-center gap-1.5">
              {i > 0 ? (
                variant === 'slash' ? (
                  <span aria-hidden {...part('breadcrumbs', 'separator', parts, 'text-muted-foreground/60')}>/</span>
                ) : (
                  <ChevronRightIcon aria-hidden {...part('breadcrumbs', 'separator', parts, 'size-3.5 text-muted-foreground/70')} />
                )
              ) : null}
              {last ? (
                <span aria-current="page" {...part('breadcrumbs', 'current', parts, 'truncate font-medium text-foreground')}>
                  {c.label}
                </span>
              ) : (
                <Link href={c.href} {...part('breadcrumbs', 'link', parts, cn('truncate rounded text-muted-foreground transition hover:text-foreground', RING))}>
                  {c.label}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

// ── launcher ────────────────────────────────────────────────────────────────────────────────────────

const iconFor = (name?: string) => (name ? ICONS[name] : undefined);
const hrefOfItem = (i: MenuSection['items'][number]) => i.href ?? (i.page ? pathFor(i.page) : '#');

function LaunchTile({ item, roles, variant, parts }: { item: MenuSection['items'][number]; roles: string[]; variant: string; parts: Parts }) {
  const n = useMenuBadge(item.badge, roles);
  const I = iconFor(item.icon);
  const href = hrefOfItem(item);
  if (variant === 'list') {
    return (
      <li>
        <Link href={href} {...part('launcher', 'tile', parts, cn('flex items-center gap-4 rounded-[var(--radius)] px-4 py-3.5 transition-colors hover:bg-muted', RING))}>
          {I ? <I aria-hidden {...part('launcher', 'icon', parts, 'size-5 shrink-0 text-muted-foreground')} /> : null}
          <span {...part('launcher', 'label', parts, 'flex-1 truncate font-medium text-foreground')}>{item.label}</span>
          {n > 0 ? <span {...part('launcher', 'count', parts, 'rounded-full bg-primary px-2 py-0.5 text-xs font-semibold tabular-nums text-primary-foreground')}>{n}</span> : null}
          <ChevronRightIcon aria-hidden className="size-4 text-muted-foreground" />
        </Link>
      </li>
    );
  }
  const big = variant === 'icons';
  return (
    <li>
      <Link
        href={href}
        {...part(
          'launcher',
          'tile',
          parts,
          cn(
            'group relative flex h-full flex-col rounded-[var(--radius)] border border-border bg-card p-[var(--ds-pad,1.25rem)] transition hover:border-[var(--sel,var(--primary))] hover:shadow-sm',
            big ? 'items-center gap-3 text-center' : 'gap-6',
            RING,
          ),
        )}
      >
        <span {...part('launcher', 'iconBox', parts, cn('flex items-center justify-center rounded-[calc(var(--radius)*0.75)] bg-muted text-foreground', big ? 'size-16' : 'size-11'))}>
          {I ? <I aria-hidden {...part('launcher', 'icon', parts, big ? 'size-7' : 'size-5')} /> : <span className="font-semibold">{item.label.slice(0, 1)}</span>}
        </span>
        <span {...part('launcher', 'label', parts, cn('font-semibold text-foreground', big ? 'text-sm' : 'text-base'))}>{item.label}</span>
        {n > 0 ? (
          <span {...part('launcher', 'count', parts, cn('rounded-full bg-primary px-2 py-0.5 text-xs font-semibold tabular-nums text-primary-foreground', big ? 'absolute end-3 top-3' : 'absolute end-4 top-4'))}>
            {t('el.frame.waiting', { n })}
          </span>
        ) : null}
      </Link>
    </li>
  );
}

/** The area's menu as a page: its sections as headed groups of tiles (or rows, or big icons), with their counts. */
export function ElLauncher({ v, menu, label, variant = 'tiles', studio, parts, className }: ElBase & { menu?: string; label?: string }) {
  const key = menu ?? SPEC.surfaces[v.surface ?? '']?.menu ?? '';
  const { visible, roles } = useMenu(SPEC.menus[key] ?? []);
  if (!visible.length) return null;
  const grid = variant === 'list' ? 'grid divide-y divide-border rounded-[var(--radius)] border border-border bg-card' : variant === 'icons' ? 'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5' : 'grid gap-3 sm:grid-cols-2 lg:grid-cols-3';
  return (
    <nav aria-label={label ?? t('el.frame.launcher')} {...part('launcher', 'root', parts, cn('grid gap-8', className))} data-studio={studio}>
      {visible.map((s) => (
        <section key={s.label} aria-label={visible.length > 1 ? s.label : undefined} {...part('launcher', 'section', parts, 'grid gap-3')}>
          {visible.length > 1 ? <h2 {...part('launcher', 'heading', parts, 'ds-label text-xs font-semibold uppercase tracking-wider text-muted-foreground')}>{s.label}</h2> : null}
          <ul {...part('launcher', 'grid', parts, grid)}>
            {s.items.map((i) => (
              <LaunchTile key={`${hrefOfItem(i)}-${i.label}`} item={i} roles={roles} variant={variant} parts={parts} />
            ))}
          </ul>
        </section>
      ))}
    </nav>
  );
}

const COLLAPSED = { collapsed: true };

// ── dualSide ────────────────────────────────────────────────────────────────────────────────────────

/**
 * Two columns down the side (md up): the menu's sections as icons, and the chosen one's pages beside them, named by
 * its heading. The section of the current page is chosen on arrival; on phones a mobileNav carries the menu. Its
 * `children` sit at the foot of the icon column (the account control, the bell).
 */
export function ElDualSide({ v, menu, label, children, variant = 'panel', studio, parts, className }: ElBase & { menu?: string; label?: string; children?: React.ReactNode }) {
  const key = menu ?? SPEC.surfaces[v.surface ?? '']?.menu ?? '';
  const { visible, roles, activeHref } = useMenu(SPEC.menus[key] ?? []);
  const current = Math.max(0, visible.findIndex((s) => s.items.some((i) => hrefOfItem(i) === activeHref)));
  const [chosen, setChosen] = React.useState(current);
  React.useEffect(() => setChosen(current), [current]);
  const section = visible[chosen] ?? visible[0];
  const tabs = React.useRef<(HTMLButtonElement | null)[]>([]);
  if (!section) return null;
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const next = e.key === 'ArrowDown' ? i + 1 : e.key === 'ArrowUp' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? visible.length - 1 : -2;
    if (next === -2) return;
    e.preventDefault();
    const n = (next + visible.length) % visible.length;
    setChosen(n);
    tabs.current[n]?.focus();
  };
  const compact = variant === 'compact';
  return (
    <aside aria-label={label ?? t('el.chrome.sideBar')} {...part('dualSide', 'root', parts, cn('relative z-30 hidden shrink-0 md:sticky md:top-0 md:flex md:h-svh md:self-start', className))} data-studio={studio}>
      <div {...part('dualSide', 'icons', parts, 'flex w-[4.25rem] flex-col items-center gap-2 border-e border-border bg-muted/40 py-4')}>
        <div role="tablist" aria-orientation="vertical" aria-label={t('el.frame.sections')} className="flex flex-col items-center gap-1.5">
          {visible.map((s, i) => {
            const first = s.items.find((x) => x.icon);
            const I = iconFor(first?.icon);
            const on = i === chosen;
            return (
              <button
                key={s.label}
                ref={(x) => {
                  tabs.current[i] = x;
                }}
                type="button"
                role="tab"
                aria-selected={on}
                tabIndex={on ? 0 : -1}
                title={s.label}
                onClick={() => setChosen(i)}
                onKeyDown={(e) => onKey(e, i)}
                {...part('dualSide', 'section', parts, cn('flex size-11 items-center justify-center rounded-xl text-muted-foreground transition hover:bg-background hover:text-foreground aria-selected:bg-background aria-selected:text-foreground aria-selected:shadow-sm', RING), on && 'active')}
              >
                {I ? <I aria-hidden className="size-5" /> : <span aria-hidden className="text-sm font-semibold">{s.label.slice(0, 1)}</span>}
                <span className="sr-only">{s.label}</span>
              </button>
            );
          })}
        </div>
        {/* the icon column is narrow: the blocks at its foot draw as they do in a collapsed side menu (icons, no words) */}
        <div {...part('dualSide', 'foot', parts, 'mt-auto flex flex-col items-center gap-2')}>
          <SideBarContext.Provider value={COLLAPSED}>{children}</SideBarContext.Provider>
        </div>
      </div>
      <div role="tabpanel" aria-label={section.label} {...part('dualSide', 'panel', parts, cn('flex flex-col gap-3 overflow-y-auto border-e border-border bg-background px-3 py-5', compact ? 'w-52' : 'w-60'))}>
        <p {...part('dualSide', 'heading', parts, 'ds-label px-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground')}>{section.label}</p>
        <ul className="grid gap-0.5">
          {section.items.map((i) => {
            const href = hrefOfItem(i);
            const e: Entry = { key: `${href}-${i.label}`, href, label: i.label, Icon: iconOf(i.icon), active: href === activeHref, badge: i.badge };
            return <NavEntry key={e.key} e={e} roles={roles} el="dualSide" cls={cn('flex items-center gap-3 rounded-lg px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground aria-[current=page]:bg-muted aria-[current=page]:text-foreground', compact ? 'py-1.5' : 'py-2')} parts={parts} />;
          })}
        </ul>
      </div>
    </aside>
  );
}
