/**
 * The richer field types (D1–D11) in the browser: how a value reads (decimals, percents, durations, times of day,
 * addresses, points, files) and the small conversions both form systems share. No React here: `kind-values.tsx`
 * draws values, `controls.tsx` edits them.
 */
import { imageUrl } from './image';
import { SPEC } from './spec';
import { t } from './text';
import type { FieldSpec } from './types';

const loc = () => SPEC.app.locale;

/** A decimal with its places (12.5 → "12.50" for scale 2), grouped for the locale. */
export function formatDecimal(v: unknown, scale = 2): string {
  if (v === null || v === undefined || v === '') return '—';
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  // trailing zeros past what the value needs are dropped (12.5 stays "12.5" when scale is 4)
  return n.toLocaleString(loc(), { minimumFractionDigits: 0, maximumFractionDigits: scale });
}

/** A percent kept as its points (12.5 → "12.5%"). */
export function formatPercent(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—';
  const n = Number(v);
  return Number.isFinite(n) ? new Intl.NumberFormat(loc(), { style: 'percent', maximumFractionDigits: 2 }).format(n / 100) : '—';
}

/** A duration kept in seconds (5400 → "1 h 30 min"). */
export function formatDuration(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—';
  const s = Math.max(0, Math.round(Number(v)));
  if (!Number.isFinite(s)) return '—';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const parts: string[] = [];
  if (h) parts.push(t('kind.duration.h', { n: h.toLocaleString(loc()) }));
  if (m) parts.push(t('kind.duration.min', { n: String(m) }));
  if (sec && !h) parts.push(t('kind.duration.s', { n: String(sec) }));
  return parts.length ? parts.join(' ') : t('kind.duration.min', { n: '0' });
}

/** A time of day kept as "HH:MM", in the locale's clock ("14:30" → "2:30 PM" in en-US). */
export function formatClock(v: unknown): string {
  const m = /^(\d{2}):(\d{2})$/.exec(String(v ?? ''));
  if (!m) return v ? String(v) : '—';
  return new Date(Date.UTC(2000, 0, 1, Number(m[1]), Number(m[2]))).toLocaleTimeString(loc(), { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
}

export interface Address {
  line1?: string | null;
  line2?: string | null;
  city?: string | null;
  region?: string | null;
  postcode?: string | null;
  country?: string | null;
}

/** An address as the lines an envelope has. */
export function addressLines(a: Address | null | undefined): string[] {
  if (!a || typeof a !== 'object') return [];
  const cityLine = [a.city, a.region, a.postcode].filter(Boolean).join(', ');
  return [a.line1, a.line2, cityLine, a.country].filter((x): x is string => !!x && !!String(x).trim());
}

/** T3: how something repeats (the server's `recurrence` rule). */
export interface Recurrence {
  freq: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
  interval?: number;
  byDay?: ('MO' | 'TU' | 'WE' | 'TH' | 'FR' | 'SA' | 'SU')[];
  start?: string;
  until?: string;
  count?: number;
  except?: string[];
}

export const WEEKDAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'] as const;

/** A weekday's short name in the app's language ("Mon"), from a known Monday. */
export function weekdayName(code: string, locale: string, width: 'short' | 'long' = 'short'): string {
  const i = WEEKDAYS.indexOf(code as never);
  return new Intl.DateTimeFormat(locale, { weekday: width, timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, 1 + Math.max(i, 0))));
}

export interface GeoPoint {
  lat: number;
  lng: number;
}

export function formatGeo(p: GeoPoint | null | undefined): string {
  if (!p || typeof p.lat !== 'number' || typeof p.lng !== 'number') return '—';
  const f = (n: number) => n.toLocaleString(loc(), { maximumFractionDigits: 5 });
  return `${f(p.lat)}, ${f(p.lng)}`;
}

/** An OpenStreetMap link to a point (a plain link: no map service is called from the app). */
export function mapLink(p: GeoPoint): string {
  return `https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=16/${p.lat}/${p.lng}`;
}

export interface FileValue {
  id?: string;
  url: string;
  name?: string;
  size?: number;
  mime?: string | null;
  kind?: string;
  width?: number;
  height?: number;
}

/**
 * Where a file can be loaded from: an upload is the API's (checked against the record), a photo reference
 * (`unsplash:<id>`) its CDN address at `width`, anything else as it is.
 */
export function fileHref(f: FileValue | string | null | undefined, width?: number): string | null {
  const url = typeof f === 'string' ? f : f?.url;
  if (!url) return null;
  return imageUrl(url, url.startsWith('unsplash:') || /images\.unsplash\.com/.test(url) ? (width ?? 800) : undefined);
}

/** A file's value as a list item ("https://…/photo.jpg" or `{ url, … }`), or null. */
export function asFile(v: unknown): FileValue | null {
  if (!v) return null;
  if (typeof v === 'string') return { url: v, name: v.split('/').pop()?.split('?')[0] ?? 'file' };
  if (typeof v === 'object' && typeof (v as FileValue).url === 'string') return v as FileValue;
  return null;
}

export const isImage = (f: FileValue | null, field?: Pick<FieldSpec, 'kind'>): boolean =>
  !!f && (field?.kind === 'image' || field?.kind === 'signature' || f.kind === 'image' || /^image\//.test(f.mime ?? '') || /^unsplash:|^\/demo\/(photo|signature)\/|\.(png|jpe?g|gif|webp|avif)(\?|$)/i.test(f.url));

/** "2.4 MB" */
export function formatBytes(n: number | undefined): string {
  if (n === undefined || n === null) return '';
  const units = ['B', 'KB', 'MB', 'GB'];
  let v = n;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toLocaleString(loc(), { maximumFractionDigits: v < 10 && i > 0 ? 1 : 0 })} ${units[i]}`;
}

/** A web address shown without its scheme ("https://example.org/a" → "example.org/a"). */
export function shortUrl(u: string): string {
  return u.replace(/^https?:\/\//, '').replace(/\/$/, '');
}

/** The field types `KindValue` and `KindControl` draw (the rest keep their own components). */
export function isRichKind(f: Pick<FieldSpec, 'type' | 'kind' | 'many'> | undefined): boolean {
  if (!f) return false;
  if (['decimal', 'json', 'list', 'file', 'geo', 'secret'].includes(f.type)) return true;
  if (f.type === 'relation' && f.many) return true;
  return !!f.kind;
}

/**
 * A star score out of 5 from a stored number. `scale` is what the value was multiplied by when it was stored (10 for
 * 4.3 kept as 43, 100 for 4.83 kept as 483); a scale of 5 or less means "out of 5" and divides nothing. A score still
 * above 5 was stored scaled with nobody saying so (an average kept ×10 or ×100 by a workflow): it is brought back,
 * since no average of stars can pass 5.
 */
export function starScore(value: number, scale = 1, max = 5): number {
  let s = scale > 5 ? value / scale : value;
  if (s > max && s <= max * 10) s /= 10;
  else if (s > max * 10 && s <= max * 100) s /= 100;
  return s;
}
