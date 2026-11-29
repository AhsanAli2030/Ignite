import { SPEC, readPath } from './spec';
import type { FieldSpec, StateLabel, Tone } from './types';
import { t, tn } from './text';

const money = new Intl.NumberFormat(SPEC.app.locale, { style: 'currency', currency: SPEC.app.currency });

/**
 * Money is held in the currency's minor unit: cents for USD (2 decimals), yen for JPY (0), fils for KWD (3).
 * MINOR is how many minor units make one major unit (S9: it used to be 100 for every currency).
 */
export const MONEY_DIGITS = new Intl.NumberFormat('en', { style: 'currency', currency: SPEC.app.currency }).resolvedOptions().maximumFractionDigits ?? 2;
export const MINOR = 10 ** MONEY_DIGITS;

export function formatMoney(cents: unknown): string {
  if (cents === null || cents === undefined || cents === '') return '—';
  return money.format(Number(cents) / MINOR);
}

/**
 * The zone a moment is shown in: the business's own (`app.timezone`) when it has one, so a booking at 19:00 in London
 * reads 19:00 on every page and for every viewer, as the slot picker and the server's labels already show it (QA
 * 2026-11-29: a guest five hours ahead saw "2 Dec, 00:00" for a 1 Dec 19:00 table, and staff saw two different times
 * for one booking). An app with no zone of its own (UTC) shows the viewer's.
 */
const ZONE: string | undefined = (() => {
  const z = SPEC.app.timezone;
  if (!z || z === 'UTC' || z === 'Etc/UTC') return undefined;
  try { new Intl.DateTimeFormat('en', { timeZone: z }); return z; } catch { return undefined; }
})();
export const APP_ZONE = ZONE;

/**
 * A date with no time is stored at midnight UTC and reads as that calendar day; any other moment reads as the day it
 * is in the business's zone, or where the viewer is when the app has none (T7: a visit at 02:00 on the 15th is on the
 * 15th, not the UTC 14th).
 */
export function formatDate(v: unknown): string {
  if (!v) return '—';
  const d = new Date(String(v));
  if (Number.isNaN(d.getTime())) return '—';
  const dayOnly = d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0 && d.getUTCMilliseconds() === 0;
  return d.toLocaleDateString(SPEC.app.locale, dayOnly ? { dateStyle: 'medium', timeZone: 'UTC' } : { dateStyle: 'medium', ...(ZONE ? { timeZone: ZONE } : {}) });
}

export function formatDateTime(v: unknown): string {
  if (!v) return '—';
  const d = new Date(String(v));
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(SPEC.app.locale, { dateStyle: 'medium', timeStyle: 'short', ...(ZONE ? { timeZone: ZONE } : {}) });
}

export function timeAgo(v: unknown): string {
  if (!v) return '';
  const ms = Date.now() - new Date(String(v)).getTime();
  const m = Math.round(ms / 60_000);
  if (Math.abs(m) < 1) return t('time.justNow');
  if (Math.abs(m) < 60) return m > 0 ? tn('time.minutesAgo', m) : tn('time.inMinutes', -m);
  const h = Math.round(m / 60);
  if (Math.abs(h) < 24) return h > 0 ? tn('time.hoursAgo', h) : tn('time.inHours', -h);
  const d = Math.round(h / 24);
  if (Math.abs(d) < 30) return d > 0 ? tn('time.daysAgo', d) : tn('time.inDays', -d);
  return formatDate(v);
}

export const humanize = (s: string) =>
  s
    .replace(/Cents$/, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());

/** Workflow state → label + tone (customer wording when the audience is a customer). */
export function stateLabel(workflow: string | undefined, state: string, audience: 'staff' | 'customer' = 'staff'): StateLabel {
  const l = workflow ? SPEC.labels.states[workflow]?.[state] : undefined;
  if (!l) return { text: humanize(state), tone: 'neutral' };
  return { ...l, text: audience === 'customer' && l.customerText ? l.customerText : l.text };
}

export function enumLabel(entity: string, field: string, value: string): { text: string; tone?: Tone; icon?: string } {
  const l = SPEC.labels.enums[`${entity}.${field}`]?.[value];
  return { text: l?.text ?? humanize(value), tone: l?.tone, icon: l?.icon };
}

/** Thumbnail / avatar presentation for a field (`labels.formats`). */
export function fieldFormat(entity: string, field: string) {
  return SPEC.labels.formats[`${entity}.${field}`];
}

/** Lower-case plural label of an entity ("payment methods" style wording for filters and counts). */
export function pluralOf(entity: string): string {
  return SPEC.labels.entities[entity]?.plural ?? SPEC.entities[entity]?.plural ?? humanize(entity);
}

export function bandLabel(entity: string, field: string, value: number): { text: string; tone: Tone; showsValue: boolean } | undefined {
  const bands = SPEC.labels.bands[`${entity}.${field}`];
  if (!bands) return undefined;
  const b = bands.find((x) => x.lt === undefined || value < x.lt) ?? bands[bands.length - 1];
  return { text: b.text.replace('{value}', String(value)), tone: b.tone, showsValue: b.text.includes('{value}') };
}

export function ratingScale(entity: string, field: string): number | undefined {
  return SPEC.labels.formats[`${entity}.${field}`]?.rating?.scale;
}

export function fieldLabel(f: FieldSpec | undefined, name: string): string {
  if (name === 'state') return t('field.state');
  if (name === 'createdAt') return t('field.createdAt');
  if (name === 'updatedAt') return t('field.updatedAt');
  return f?.label ?? humanize(name);
}

/** The display label of a record (its `_label`, or its label fields). */
export function recordLabel(row: any, labelFields: string[] = []): string {
  if (!row) return '';
  if (row._label) return String(row._label);
  const text = labelFields.map((f) => row[f]).filter((v) => v !== null && v !== undefined && v !== '').map(labelPart).join(' ');
  return text || String(row.name ?? row.title ?? row.email ?? row.id ?? '');
}

/** A date in a record's name reads as a date. Midnight UTC is how a date with no time is stored. */
function labelPart(v: unknown): unknown {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(v)) return v;
  return v.includes('T00:00:00') ? formatDate(v) : formatDateTime(v);
}

/**
 * Templates: "{$page.order.orderNumber}", "{orderNumber}" (from `row`),
 * "{money:refundCents}", "{date:placedAt}".
 */
export function interpolate(text: string | undefined, ctx: Record<string, any>, row?: Record<string, any>): string {
  if (!text) return '';
  return text.replace(/\{([^{}]+)\}/g, (_, raw: string) => {
    let token = raw.trim();
    let fmt = '';
    const colon = token.indexOf(':');
    if (colon > 0 && ['money', 'date', 'datetime'].includes(token.slice(0, colon))) {
      fmt = token.slice(0, colon);
      token = token.slice(colon + 1).trim();
    }
    const v = token.startsWith('$') ? readPath(ctx, token.slice(1)) : row?.[token];
    if (v === undefined || v === null) return '';
    if (fmt === 'money') return formatMoney(v);
    if (fmt === 'date') return formatDate(v);
    if (fmt === 'datetime') return formatDateTime(v);
    return String(v);
  });
}

/** Client-side evaluation of the spec's JSON expressions (used for UI hints only — the server decides). */
export function evalExpr(e: unknown, vars: Record<string, any>): any {
  if (e === null || typeof e === 'number' || typeof e === 'boolean') return e;
  if (typeof e === 'string') return e.startsWith('$') ? readPath(vars, e.slice(1)) : e;
  if (typeof e !== 'object') return undefined;
  const o = e as Record<string, any>;
  const n = (x: unknown) => Number(evalExpr(x, vars) ?? 0);
  if ('add' in o) return (o.add as unknown[]).reduce<number>((s, x) => s + n(x), 0);
  if ('sub' in o) return n(o.sub[0]) - n(o.sub[1]);
  if ('mul' in o) return n(o.mul[0]) * n(o.mul[1]);
  if ('neg' in o) return -n(o.neg);
  if ('min' in o) return Math.min(...(o.min as unknown[]).map(n));
  if ('max' in o) return Math.max(...(o.max as unknown[]).map(n));
  if ('coalesce' in o) return (o.coalesce as unknown[]).map((x) => evalExpr(x, vars)).find((x) => x !== null && x !== undefined);
  if ('lit' in o) return o.lit;
  return undefined;
}

/** Solid icon-chip colours per tone (KPI chips, timeline markers, tracker steps). */
export const TONE_CHIP: Record<Tone, string> = {
  neutral: 'bg-muted text-foreground',
  muted: 'bg-muted text-muted-foreground',
  primary: 'bg-primary-soft text-primary',
  info: 'bg-info-soft text-info',
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  danger: 'bg-danger-soft text-danger',
};

export const TONE_CLASS: Record<Tone, string> = {
  neutral: 'bg-muted text-foreground border-border',
  muted: 'bg-muted text-muted-foreground border-transparent',
  primary: 'bg-primary-soft text-primary border-transparent',
  info: 'bg-info-soft text-info border-transparent',
  success: 'bg-success-soft text-success border-transparent',
  warning: 'bg-warning-soft text-warning border-transparent',
  danger: 'bg-danger-soft text-danger border-transparent',
};

export function centsFromInput(v: string): number | null {
  const cleaned = v.replace(/[^0-9.\-]/g, '');
  if (cleaned === '' || cleaned === '-' || cleaned === '.') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? Math.round(n * MINOR) : null;
}

export function inputFromCents(c: unknown): string {
  if (c === null || c === undefined || c === '') return '';
  return (Number(c) / MINOR).toFixed(MONEY_DIGITS);
}
