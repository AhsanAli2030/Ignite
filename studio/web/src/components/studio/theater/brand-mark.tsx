'use client';

/**
 * The app's own look on the film's canvas (2026-11-26, Ahsan: every app's film looks like the app). `appVars`: the look's colours and faces as the
 * canvas's custom properties (theater/canvas.tsx sets them on `.theater`, matched to Studio's theme: the look's dark palette in the dark, else its light
 * one): `--app-primary`, `--app-on` (words on the primary), `--app-bg`, `--app-card`, `--app-ink`, `--app-muted`, `--app-muted-ink`, `--app-border`,
 * `--app-accent`, `--app-font-head`, `--app-font-body`. None before the look is made: what wears them falls back to Studio's ink and the project's accent
 * (`--app-seed`, views/brief-canvas.tsx).
 *
 * `BrandMark`: the app's mark on a tile. Its look's signature drawing (lib/studio/brief/film.ts `FilmBrand.mark`: plain shapes in the app's colours by
 * name, as the generated app's `drawing` element draws them, tools/modctl/runtime/web/el-drawing.tsx) on a tile of the app's card; else its icon (a
 * lucide name) on a tile of its primary; else, before the look is made, a two-letter monogram on a tile of the project's accent.
 */
import { DynamicIcon, iconNames, type IconName } from 'lucide-react/dynamic';
import type { CSSProperties } from 'react';
import { familyOf, type DesignTokens } from 'studio-shared';
import type { FilmBrand, FilmMark, MarkShape } from '@/lib/studio/brief/film';
import { cn } from '@/lib/utils';

/* ---------- the look's colours and faces ---------- */

/** A look's colour by its name (`mutedForeground`), as the Brief's tokens write it or as a Spec's look does (`muted-foreground`). */
function colourOf(d: DesignTokens, k: string, dark: boolean): string | undefined {
  const kebab = k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
  for (const p of dark ? [d.dark, d.colors] : [d.colors]) {
    const v = p?.[k] ?? p?.[kebab];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return undefined;
}
/** A face as CSS: the look's family, then Studio's sans while it loads. */
const faceOf = (family: string | undefined) => (family ? `"${family.replace(/"/g, '')}", var(--font-sans), system-ui, sans-serif` : undefined);
/** The look's two faces' families (its heading's, its body's), as Google Fonts names them. */
export const facesOf = (d: DesignTokens | null | undefined): [string | undefined, string | undefined] => [
  d?.fonts.headingFamily || (d?.fonts.heading ? familyOf(d.fonts.heading) : undefined),
  d?.fonts.bodyFamily || (d?.fonts.body ? familyOf(d.fonts.body) : undefined),
];
const VARS = [
  ['--app-primary', 'primary'], ['--app-on', 'primaryForeground'], ['--app-bg', 'background'], ['--app-card', 'card'], ['--app-ink', 'foreground'],
  ['--app-muted', 'muted'], ['--app-muted-ink', 'mutedForeground'], ['--app-border', 'border'], ['--app-accent', 'accent'],
] as const;
/** The look as the canvas's custom properties, in Studio's theme (`dark`): none without a look. An accent the look has not got is its primary. */
export function appVars(d: DesignTokens | null | undefined, dark: boolean): Record<string, string> {
  if (!d?.colors) return {};
  const out: Record<string, string> = {};
  for (const [v, k] of VARS) { const c = colourOf(d, k, dark) ?? (k === 'accent' ? colourOf(d, 'primary', dark) : undefined); if (c) out[v] = c; }
  const [head, body] = facesOf(d);
  const h = faceOf(head), b = faceOf(body ?? head);
  if (h) out['--app-font-head'] = h;
  if (b) out['--app-font-body'] = b;
  return out;
}

/* ---------- the project's accent, before the look ---------- */

/** Deep, quiet tones for a project's mark, picked from its slug so a project keeps its colour: the API's (studio/api projects.service.ts `accentFor`), for where the project's `accent` is not at hand. */
const ACCENTS = ['#4F46E5', '#1F7A6D', '#B4532A', '#2E5E4E', '#C2410C', '#7A2E2E', '#2D4A6B', '#6B4E9B', '#8A5A12', '#3F6212'];
export const accentFor = (slug: string) => ACCENTS[[...slug].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % ACCENTS.length];

/* ---------- the mark ---------- */

/** A name's monogram: the first letters of its first two words (a word in two halves, `MessMate`, counts as two), else its first two letters. */
export function monogramOf(name: string): string {
  const words = name.replace(/([a-z])([A-Z])/g, '$1 $2').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const two = words.length >= 2 ? words[0][0] + words[1][0] : (words[0] ?? '?').slice(0, 2);
  return two.charAt(0).toUpperCase() + two.slice(1).toUpperCase();
}

/** The look's colours by name, as the generated app's `drawing` paints them, in the app's colours (Studio's and the project's accent before they are known). */
const PAINT: Record<string, string> = {
  none: 'none', current: 'currentColor', foreground: 'var(--app-ink, var(--text))', muted: 'var(--app-muted-ink, var(--text-muted))', background: 'var(--app-bg, var(--surface))',
  surface: 'var(--app-muted, var(--surface-active))', card: 'var(--app-card, var(--surface-raised))', border: 'var(--app-border, var(--line-strong))',
  primary: 'var(--app-primary, var(--intro-accent))', 'primary-foreground': 'var(--app-on, #fff)', mark: 'var(--app-accent, var(--app-primary, var(--intro-accent)))',
};
const num = (s: MarkShape, k: string) => (typeof s[k] === 'number' && Number.isFinite(s[k]) ? (s[k] as number) : undefined);
const str = (s: MarkShape, k: string) => (typeof s[k] === 'string' ? (s[k] as string) : undefined);
const paint = (name: string | undefined, dflt: string) => PAINT[name ?? dflt] ?? PAINT[dflt];

/** A shape of a mark, as el-drawing.tsx draws it. */
function Shape({ s }: { s: MarkShape }) {
  const common = {
    fill: paint(str(s, 'fill'), s.kind === 'line' || s.kind === 'polyline' ? 'none' : 'foreground'),
    stroke: str(s, 'stroke') ? paint(str(s, 'stroke'), 'none') : undefined,
    strokeWidth: num(s, 'strokeWidth'), strokeDasharray: str(s, 'strokeDasharray'), opacity: num(s, 'opacity'),
    strokeLinecap: s.round === true ? ('round' as const) : undefined, strokeLinejoin: s.round === true ? ('round' as const) : undefined,
  };
  switch (s.kind) {
    case 'rect': return <rect {...common} x={num(s, 'x')} y={num(s, 'y')} width={num(s, 'width')} height={num(s, 'height')} rx={num(s, 'rx')} ry={num(s, 'ry')} />;
    case 'circle': return <circle {...common} cx={num(s, 'cx')} cy={num(s, 'cy')} r={num(s, 'r')} />;
    case 'ellipse': return <ellipse {...common} cx={num(s, 'cx')} cy={num(s, 'cy')} rx={num(s, 'rx')} ry={num(s, 'ry')} />;
    case 'line': return <line {...common} x1={num(s, 'x1')} y1={num(s, 'y1')} x2={num(s, 'x2')} y2={num(s, 'y2')} stroke={paint(str(s, 'stroke'), 'foreground')} />;
    case 'path': return <path {...common} d={str(s, 'd')} />;
    case 'polyline': return <polyline {...common} points={str(s, 'points')} />;
    case 'polygon': return <polygon {...common} points={str(s, 'points')} />;
    case 'text': {
      const anchor = str(s, 'anchor');
      return <text {...common} x={num(s, 'x')} y={num(s, 'y')} fontSize={num(s, 'size')} fontWeight={num(s, 'weight')} textAnchor={anchor === 'middle' || anchor === 'end' ? anchor : undefined} style={{ fontFamily: 'var(--app-font-body, var(--font-sans))' }}>{str(s, 'text')}</text>;
    }
    default: return null;
  }
}

/** A drawing of the look in the app's colours (decoration: the card names the app). */
export function Drawing({ mark, className, style }: { mark: FilmMark; className?: string; style?: CSSProperties }) {
  return (
    <svg viewBox={mark.viewBox} className={cn('block overflow-visible', className)} style={{ color: 'var(--app-ink, var(--text))', ...style }} aria-hidden focusable="false">
      {mark.shapes.map((s, i) => <Shape key={i} s={s} />)}
    </svg>
  );
}

/** A lucide name as the look writes it (`UtensilsCrossed`, `Flower2`) as the icon set names it (`utensils-crossed`, `flower-2`); null for one it has not got. */
export function lucideOf(icon: string | undefined): IconName | null {
  if (!icon) return null;
  const k = icon.trim().replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/([a-zA-Z])(\d)/g, '$1-$2').replace(/[\s_]+/g, '-').toLowerCase();
  return (iconNames as readonly string[]).includes(k) ? (k as IconName) : null;
}

/** How the mark is drawn: the look's drawing, its icon, or a monogram. */
export type MarkKind = 'drawing' | 'icon' | 'mono';
export const markKindOf = (brand: FilmBrand | null): MarkKind => (brand?.mark ? 'drawing' : lucideOf(brand?.icon) ? 'icon' : 'mono');

/**
 * The app's mark on a tile `size` px square (brief-film.css `.s-mark`): the look's drawing on the app's card, else its icon on its primary, else its
 * monogram on the project's accent (the app's primary once the look is made). `className` plays its arrival.
 */
export function BrandMark({ brand, name, size, className, style }: { brand: FilmBrand | null; name: string; size: number; className?: string; style?: CSSProperties }) {
  const kind = markKindOf(brand), icon = lucideOf(brand?.icon), mono = monogramOf(name);
  return (
    <span aria-hidden className={cn('s-mark', `s-mark--${kind}`, className)} data-branded={brand ? '' : undefined} style={{ width: size, height: size, borderRadius: Math.round(size * 0.26), fontSize: Math.round(size * 0.36), ...style }}>
      {kind === 'drawing' && brand?.mark ? <Drawing mark={brand.mark} style={{ width: '78%', height: '78%' }} />
        : kind === 'icon' && icon ? <DynamicIcon name={icon} size={Math.round(size * 0.52)} strokeWidth={1.75} fallback={() => <>{mono}</>} />
        : mono}
    </span>
  );
}
