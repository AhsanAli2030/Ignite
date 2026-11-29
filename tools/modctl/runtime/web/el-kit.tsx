'use client';

/**
 * What every kit element (el-*.tsx) shares: part attributes and per-part classes, the props every element
 * takes, calendar-day arithmetic in UTC, and a few hooks. Elements style with design tokens only (bg-card,
 * text-foreground, border-border, ring-ring, rounded-*), so `frontend.design` restyles them everywhere.
 */
import * as React from 'react';
import { cn } from '@/lib/utils';
import { formatMoney } from './format';
import { locale, type ViewCtx, type ViewForm } from './view-hooks';

/** The props the compiler passes every element. */
export interface ElBase {
  v: ViewCtx;
  variant?: string;
  /** extra classes per part, from the manifest (`parts: { day: "…" }`) */
  parts?: Record<string, string>;
  className?: string;
  /** The piece's address in the manifest (`pages/<id>/view/0/children/2`), written on the element's root as `data-studio`. Inert. */
  studio?: string;
}

/** An element that binds to the enclosing form's inputs. */
export interface ElForm {
  form?: ViewForm;
}

export type IconComp = React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;

/** A part's attributes: `data-el`, `data-part`, `data-state`, and its classes (the element's own, then the manifest's). */
export function part(el: string, name: string, parts: Record<string, string> | undefined, classes?: string, state?: string | false) {
  return {
    'data-el': el,
    'data-part': name,
    ...(state ? { 'data-state': state } : {}),
    className: legible(cn(classes, parts?.[name])),
  };
}

/**
 * An element's `height`, written either as a class ("h-80", "h-[34rem]") or as CSS ("78vh", "22rem", "min(80vh,40rem)").
 * A CSS length can't become a class at run time (Tailwind only makes the classes it found in the source), and as a class
 * name it means nothing: the box would have no height. So a length is set as the style, and a class stays a class.
 */
export function heightOf(height: string | undefined, fallback: string): { cls?: string; style?: React.CSSProperties } {
  const h = height?.trim();
  if (!h) return { cls: fallback };
  if (/^(\d+(\.\d+)?(px|rem|em|vh|svh|dvh|lvh|%)|(calc|min|max|clamp)\()/.test(h)) return { style: { height: h } };
  return { cls: h };
}

/**
 * Does a look draw a box round this part (a border, or a fill that isn't the page's)? A look writes one preset for an element, and
 * the variants that have no padding of their own need some once they have a box round them.
 */
export function framedBy(classes: string | undefined): boolean {
  return !!classes && /(^|\s)(border(\s|$)|bg-(card|muted|secondary|accent|popover|primary))/.test(classes);
}

/** A filled colour of the theme, and the text colour that reads on it. */
const ON: Record<string, string> = {
  primary: 'primary-foreground',
  secondary: 'secondary-foreground',
  accent: 'accent-foreground',
  muted: 'muted-foreground',
  card: 'card-foreground',
  popover: 'popover-foreground',
  background: 'foreground',
  foreground: 'background',
  sidebar: 'sidebar-foreground',
  'sidebar-primary': 'sidebar-primary-foreground',
  'sidebar-accent': 'sidebar-accent-foreground',
};
const BG = /^((?:[a-z0-9-]+:)*)bg-([a-z-]+)(?:\/(\d+))?$/;
const TEXT = /^((?:[a-z0-9-]+:)*)text-([a-z-]+)(\/\d+)?$/;

/**
 * Classes whose text or icon would vanish into its own background: the same theme colour for both, as when a look's
 * preset gives the brand mark `text-primary` while its box is `bg-primary`. The text then takes the colour that reads
 * on that background (`text-primary-foreground`); so does text made for another fill (`text-primary-foreground` on
 * `bg-background`). Per variant (`hover:`, `dark:`, which fall back to the plain
 * background); a light tint (`bg-primary/10`, under half opaque) is left alone.
 */
export function legible(className: string): string {
  if (!className.includes('bg-') || !className.includes('text-')) return className;
  const cls = className.split(/\s+/);
  const fills = new Map<string, string>(); // variant prefix → theme colour filled there
  const ownBg = new Set<string>(); // variant prefixes with any background class of their own
  for (const c of cls) {
    const any = /^((?:[a-z0-9-]+:)*)bg-/.exec(c);
    if (any) ownBg.add(any[1]);
    const m = BG.exec(c);
    if (m && ON[m[2]] && (m[3] === undefined || Number(m[3]) >= 50)) fills.set(m[1], m[2]);
  }
  if (!fills.size) return className;
  return cls
    .map((c) => {
      const m = TEXT.exec(c);
      if (!m) return c;
      // a variant's text sits on that variant's own background, else on the plain one
      const fill = fills.get(m[1]) ?? (m[1] && !ownBg.has(m[1]) ? fills.get('') : undefined);
      if (!fill) return c;
      if (fill === m[2]) return `${m[1]}text-${ON[fill]}${m[3] ?? ''}`;
      // the text colour made for another fill (a look's header is bg-primary text-primary-foreground and a page's
      // header class repaints it bg-background: white words on a pale bar, QA 2026-11-29) takes this fill's own;
      // muted words are meant for any plain background and stay
      if (m[2] !== ON[fill] && m[2] !== 'muted-foreground' && Object.entries(ON).some(([f, on]) => on === m[2] && f !== fill)) return `${m[1]}text-${ON[fill]}${m[3] ?? ''}`;
      return c;
    })
    .join(' ');
}

/** Money in the app's currency (minor units in, a formatted string out). */
export const money = (cents: unknown) => (cents === null || cents === undefined || cents === '' ? '' : formatMoney(Number(cents)));
export const number = (n: unknown, opts?: Intl.NumberFormatOptions) =>
  n === null || n === undefined || n === '' || Number.isNaN(Number(n)) ? '' : Number(n).toLocaleString(locale(), opts);

// ── calendar days (UTC midnight, so a date never shifts with the viewer's time zone) ──────────────────

export type Day = string; // "2026-11-02"
export const DAY_MS = 86_400_000;

export function toDay(v: unknown): Day | undefined {
  if (v === null || v === undefined || v === '') return undefined;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? undefined : v.toISOString().slice(0, 10);
  const s = String(v);
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString().slice(0, 10);
}
export const dayDate = (d: Day) => new Date(`${d}T00:00:00Z`);
export const addDays = (d: Day, n: number): Day => new Date(dayDate(d).getTime() + n * DAY_MS).toISOString().slice(0, 10);
export const daysBetween = (a: Day, b: Day) => Math.round((dayDate(b).getTime() - dayDate(a).getTime()) / DAY_MS);
export const monthStart = (d: Day): Day => `${d.slice(0, 7)}-01`;
export function addMonths(d: Day, n: number): Day {
  const x = dayDate(monthStart(d));
  x.setUTCMonth(x.getUTCMonth() + n);
  return x.toISOString().slice(0, 10);
}
/** The same day n months on, or that month's last day when it is shorter (31 January → 28 February). */
export function shiftMonths(d: Day, n: number): Day {
  const first = dayDate(addMonths(d, n));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(Number(d.slice(8, 10)), last));
  return first.toISOString().slice(0, 10);
}
/** Today in the viewer's calendar (their local date). */
export function today(): Day {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
}
/** The locale's first day of the week (0 Sunday … 6 Saturday). */
export function weekStart(): number {
  try {
    const info = (new Intl.Locale(locale()) as unknown as { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } });
    const first = info.getWeekInfo?.().firstDay ?? info.weekInfo?.firstDay;
    if (first) return first % 7;
  } catch {
    /* older engines: fall through */
  }
  return /^en-(US|CA)|^ja|^ko|^zh|^he|^pt-BR|^es-MX/.test(locale()) ? 0 : 1;
}
export const formatDay = (d: Day | undefined, opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }) =>
  d ? dayDate(d).toLocaleDateString(locale(), { timeZone: 'UTC', ...opts }) : '';

// ── hooks ───────────────────────────────────────────────────────────────────────────────────────────

export function useMediaQuery(query: string): boolean {
  const [hit, setHit] = React.useState(false);
  React.useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setHit(m.matches);
    on();
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [query]);
  return hit;
}

export const useIsMobile = () => useMediaQuery('(max-width: 639px)');

export function usePrefersReducedMotion(): boolean {
  return useMediaQuery('(prefers-reduced-motion: reduce)');
}

/** The tone classes for a status (soft background + strong text, from the design's palette). */
export const TONE: Record<string, { text: string; bg: string; fill: string; ring: string }> = {
  primary: { text: 'text-primary', bg: 'bg-primary-soft', fill: 'bg-primary', ring: 'stroke-primary' },
  success: { text: 'text-success', bg: 'bg-success-soft', fill: 'bg-success', ring: 'stroke-success' },
  warning: { text: 'text-warning', bg: 'bg-warning-soft', fill: 'bg-warning', ring: 'stroke-warning' },
  danger: { text: 'text-danger', bg: 'bg-danger-soft', fill: 'bg-danger', ring: 'stroke-danger' },
  neutral: { text: 'text-foreground', bg: 'bg-muted', fill: 'bg-foreground/70', ring: 'stroke-foreground/70' },
};

/**
 * A stable, pleasant tint for a name (avatars without a photo): a soft wash of a chart colour, so the initials stay
 * in the foreground colour and readable whatever the palette or mode.
 */
export function tintOf(name: string): string {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return ['bg-chart-1/25', 'bg-chart-2/25', 'bg-chart-3/25', 'bg-chart-4/25', 'bg-chart-5/25'][h % 5];
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  return (words.length === 1 ? words[0].slice(0, 2) : `${words[0][0]}${words[words.length - 1][0]}`).toUpperCase();
}

/** A form value as a number (inputs keep numbers; query values arrive as strings). */
export const numOf = (v: unknown, fallback = 0) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? fallback : Number(v));
