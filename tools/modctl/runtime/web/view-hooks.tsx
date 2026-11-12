'use client';

/**
 * The shared half of the views runtime: the types a compiled view and a kit element (el-*.tsx) both use, the
 * data hooks (lists, numbers), running an action, and the formatters. The views runtime re-exports all of it;
 * the elements import it from here, so an app without views never loads the views runtime.
 */
import * as React from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { useAuthStore } from '@/lib/stores';
import { fromProcedure, fromTransition, useActionRunner, type UiAction } from './actions';
import { pollEvery } from './live';
import { api } from './api';
import { enumLabel, formatDate, formatDateTime, formatMoney, recordLabel, stateLabel, timeAgo } from './format';
import { entity, hasAny, SPEC } from './spec';
import { t } from './text';

/** The app's locale (dates, numbers, plural rules). */
export const locale = () => SPEC.app.locale || 'en-US';

// ── context ───────────────────────────────────────────────────────────────────

export type ViewRow = Record<string, any>;

export interface ViewUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  fullName: string;
  roles: string[];
}

/** What a view reads: the page's records, route values, and the session. */
export interface ViewCtx {
  pageId?: string;
  surface: string;
  params: Record<string, string>;
  query: Record<string, string>;
  page: Record<string, any>;
  /** undefined until the session is known (never during server rendering); null when signed out */
  user: ViewUser | null | undefined;
  roles: string[];
  audience: 'staff' | 'customer';
  loading: boolean;
  error: unknown;
  /** `$now`: undefined while rendering on the server and hydrating (so the two never differ), then the time, every minute */
  now: Date | undefined;
}

// ── data ──────────────────────────────────────────────────────────────────────

export interface ViewQuery {
  entity: string;
  public?: boolean;
  state?: string[];
  where?: Record<string, unknown>;
  sort?: string;
  limit?: number;
  /** from: an ISO date or undefined for today (local midnight); the window is `days` long */
  range?: {
    from?: string;
    days: number;
    /** the date field that places a row on the days (default: the table's `ui.dateField`) */
    by?: string;
    /** with an end field, rows that overlap the window (a task that began last month and runs into this one) */
    end?: string;
  };
  period?: 'today' | '7d' | '30d';
  /** list params from data (filters, facets, `q`, `page`, `sort`); an empty value is left out */
  query?: Record<string, unknown>;
  /** refetch every N seconds while the tab is visible */
  live?: number;
  /** A named read instead of a table's rows: nothing is fetched until its required inputs are known. */
  read?: { name: string; public: boolean; input: Record<string, unknown>; required: string[] };
}

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

/** The API params of a query; null while a filter value is still missing (the query waits instead of listing everything). */
function queryParams(q: ViewQuery): Record<string, unknown> | null {
  const out: Record<string, unknown> = {};
  if (q.read) {
    for (const k of q.read.required) if (q.read.input[k] === undefined || q.read.input[k] === null || q.read.input[k] === '') return null;
    for (const [k, v] of Object.entries(q.read.input)) if (v !== undefined && v !== null && v !== '') out[k] = v;
    return out;
  }
  if (q.state?.length) out.state = q.state.join(',');
  const e = entity(q.entity);
  for (const [k, v] of Object.entries(q.where ?? {})) {
    if (v === undefined || v === null || v === '') return null;
    const f = e.fields[k];
    out[f?.type === 'relation' ? f.fk! : k] = Array.isArray(v) ? v.join(',') : typeof v === 'object' ? String((v as ViewRow).id) : String(v);
  }
  if (q.sort) out.sort = q.sort;
  if (q.limit) out.limit = q.limit;
  if (q.range) {
    const from = q.range.from ? new Date(q.range.from) : startOfToday();
    if (Number.isNaN(from.getTime())) return null;
    out.from = from.toISOString();
    out.to = new Date(from.getTime() + q.range.days * 86_400_000).toISOString();
    if (q.range.by) out.rangeBy = q.range.by;
    if (q.range.end) out.rangeEnd = q.range.end;
  }
  if (q.period) out.period = q.period;
  for (const [k, v] of Object.entries(q.query ?? {})) {
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length) || (typeof v === 'number' && Number.isNaN(v))) continue;
    out[k] = Array.isArray(v) ? v.join(',') : typeof v === 'object' ? String((v as ViewRow).id) : String(v);
  }
  return out;
}

/** The rows of a query (`null`: no query, nothing is fetched). */
export function useViewList(q: ViewQuery | null): { rows: ViewRow[]; total: number; loading: boolean; error: unknown } {
  const params = q ? queryParams(q) : null;
  const res = useQuery({
    queryKey: ['view', q?.entity ?? '', q?.public ? 'public' : 'api', params],
    queryFn: () => (q!.read ? api.read(q!.read.name, params!, q!.read.public) : q!.public ? api.publicList(q!.entity, params!) : api.list(q!.entity, params!)),
    enabled: params !== null,
    // live lists refetch while visible; lists driven by the URL keep showing the last rows while the next load
    ...(q?.live ? { refetchInterval: pollEvery(q.live) } : {}),
    ...(q?.live || q?.query ? { placeholderData: keepPreviousData } : {}),
  });
  return { rows: (res.data?.data ?? []) as ViewRow[], total: res.data?.total ?? 0, loading: params !== null && res.isLoading, error: res.error };
}

/** A live number: `total`, `sum.<field>` or `avg.<field>` of a query. */
export function useStat(q: ViewQuery, metric = 'total'): number | undefined {
  const params = queryParams(q);
  const res = useQuery({
    queryKey: ['view-stat', q.entity, q.public ? 'public' : 'api', params],
    queryFn: async () => {
      if (q.public) return { total: (await api.publicList(q.entity, { ...params, limit: 1 })).total, sum: {}, avg: {} };
      return api.summary(q.entity, params!);
    },
    enabled: params !== null,
    ...(q.live ? { refetchInterval: pollEvery(q.live), placeholderData: keepPreviousData } : {}),
  });
  if (!res.data) return undefined;
  const [kind, field] = metric.split('.');
  if (kind === 'sum') return (res.data.sum as Record<string, number>)[field];
  if (kind === 'avg') return (res.data.avg as Record<string, number>)[field];
  return res.data.total;
}

// ── actions ───────────────────────────────────────────────────────────────────

/** A procedure (by name), or a transition (`workflow.action`). */
export type RunSpec = { procedure: string } | { transition: string };

interface Resolved {
  action: UiAction;
  roles: string[];
  states?: string[];
}

function resolveRun(spec: RunSpec): Resolved {
  if ('procedure' in spec) {
    const p = SPEC.procedures[spec.procedure];
    return { action: fromProcedure(p), roles: p.roles, states: p.when };
  }
  const [wf, name] = spec.transition.split('.');
  const w = SPEC.workflows[wf];
  const tr = w.transitions.find((x) => x.action === name)!;
  return { action: fromTransition(w.entity, tr), roles: tr.roles, states: tr.from };
}

export interface ViewRun {
  /** Run on a row, through the kit's dialog when the action asks for input or a confirmation. */
  start(row: ViewRow | null): void;
  /** Run directly with these inputs (a form or wizard step); throws on failure or a declined payment. */
  run(row: ViewRow | null, input?: Record<string, unknown>, note?: string | null): Promise<unknown>;
  /** The workflow's words for a finished run: the action's `successToast`, or the `message` a procedure returned. */
  wording(result: unknown): string | undefined;
  /** Roles and state allow it (the server re-checks every rule). */
  allowed(row: ViewRow | null): boolean;
  pending: boolean;
  dialog: React.ReactNode;
}

/** Where to go after an action: a URL, or one computed from the action's response (`$result`). */
export type DoneHref = string | ((result: ViewRow) => string);
export const hrefOf = (href: DoneHref | undefined, result: unknown) => (typeof href === 'function' ? href((result ?? {}) as ViewRow) : href);

/** An action's runner; `null` (an element whose action is optional and absent) gives one that is never allowed. */
export function useRun(spec: RunSpec | null, done?: { href?: DoneHref; toast?: string }): ViewRun {
  const router = useRouter();
  const qc = useQueryClient();
  const roles = useAuthStore((s) => s.user?.roles) ?? [];
  const key = JSON.stringify(spec);
  const r = React.useMemo(() => (key === 'null' ? null : resolveRun(JSON.parse(key) as RunSpec)), [key]);
  const runner = useActionRunner((_a, result) => {
    const href = hrefOf(done?.href, result);
    if (href) router.push(href);
  });
  const [pending, setPending] = React.useState(false);
  // the button's own `onDone.toast` wins over the workflow's wording
  const action = r ? (done?.toast ? { ...r.action, successToast: done.toast } : r.action) : null;
  return {
    start: (row) => {
      if (action) void runner.run(action, row);
    },
    run: async (row, input = {}, note = null) => {
      if (!r) throw new Error(t('error.generic'));
      setPending(true);
      try {
        const a = r.action;
        const res =
          a.kind === 'transition'
            ? await api.transition(a.entity!, row!.id, a.name, { note, input })
            : a.entity
              ? await api.runRow(a.entity, row!.id, a.kebab!, input)
              : await api.runCollection(a.kebab!, input);
        await qc.invalidateQueries();
        if (res && (res as ViewRow).approved === false) throw new Error((res as ViewRow).message ?? t('common.declined'));
        if (done?.toast) toast.success(done.toast);
        return res;
      } finally {
        setPending(false);
      }
    },
    wording: (res) => (r ? (r.action.successToast ?? (r.action.kind === 'procedure' && typeof (res as ViewRow | null)?.message === 'string' ? (res as ViewRow).message : undefined)) : undefined),
    allowed: (row) => !!r && hasAny(roles, r.roles) && (!r.states?.length || r.states.includes(row?.state)),
    pending: pending || runner.busy !== null,
    dialog: runner.element,
  };
}

// ── forms ─────────────────────────────────────────────────────────────────────

type Values = Record<string, any>;

export interface ViewForm {
  values: Values;
  set(name: string, value: unknown): void;
  id(name: string): string;
  input(name: string): { id: string; name: string; value: string; onChange(e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>): void };
  number(name: string): { id: string; name: string; value: string; onChange(e: React.ChangeEvent<HTMLInputElement>): void };
  /** A money input: typed in the currency's units ("180", "180.50"), held in cents. */
  money(name: string): { id: string; name: string; value: string; inputMode: 'decimal'; onChange(e: React.ChangeEvent<HTMLInputElement>): void };
  checkbox(name: string): { id: string; name: string; checked: boolean; onChange(e: React.ChangeEvent<HTMLInputElement>): void };
  datetime(name: string): { id: string; name: string; value: string; onChange(e: React.ChangeEvent<HTMLInputElement>): void };
  card(name: string, part: 'number' | 'expiry' | 'cvc' | 'name'): React.InputHTMLAttributes<HTMLInputElement>;
  option(name: string, value: unknown): {
    role: 'radio';
    'aria-checked': boolean;
    tabIndex: number;
    onClick(): void;
    onKeyDown(e: React.KeyboardEvent): void;
  };
  /** One of several values of a list input (a checkbox): adds or removes it. */
  toggle(name: string, value: unknown): {
    role: 'checkbox';
    'aria-checked': boolean;
    tabIndex: number;
    onClick(): void;
    onKeyDown(e: React.KeyboardEvent): void;
  };
  submit(e: React.FormEvent): void;
  pending: boolean;
  error?: string;
}

// ── formatting ────────────────────────────────────────────────────────────────

const date = (v: unknown) => (v ? new Date(v as string) : null);

/** The formatters compiled templates call (`{time:$s.startsAt}` → fmt.time(…)). Empty string for a missing value. */
export const fmt = {
  text: (v: unknown): string => (v === null || v === undefined ? '' : String(v)),
  number: (v: unknown): string => (v === null || v === undefined || v === '' ? '' : Number(v).toLocaleString(locale())),
  money: (v: unknown): string => (v === null || v === undefined || v === '' ? '' : formatMoney(Number(v))),
  /** a moment's calendar date, in the viewer's time zone */
  date: (v: unknown): string => date(v)?.toLocaleDateString(locale(), { dateStyle: 'medium' }) ?? '',
  /** a date-only field (stored as UTC midnight), so it never shifts a day */
  dateOnly: (v: unknown): string => (v ? formatDate(v) : ''),
  datetime: (v: unknown): string => (v ? formatDateTime(v) : ''),
  time: (v: unknown): string => date(v)?.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) ?? '',
  weekday: (v: unknown): string => date(v)?.toLocaleDateString(locale(), { weekday: 'long' }) ?? '',
  day: (v: unknown): string => date(v)?.toLocaleDateString(locale(), { day: 'numeric' }) ?? '',
  month: (v: unknown): string => date(v)?.toLocaleDateString(locale(), { month: 'short' }) ?? '',
  relative: (v: unknown): string => (v ? timeAgo(v as string) : ''),
  bool: (v: unknown): string => (v === null || v === undefined ? '' : v ? t('common.yes') : t('common.no')),
  /** a related record (`{ id, …label fields }`) as its label */
  label: (v: unknown, entityName: string): string =>
    v && typeof v === 'object' ? recordLabel(v as ViewRow, entity(entityName).labelFields) : v === null || v === undefined ? '' : String(v),
  enum: (entityName: string, field: string, v: unknown): string => (v ? enumLabel(entityName, field, String(v)).text : ''),
  state: (workflow: string, v: unknown, audience: ViewCtx['audience']): string => (v ? stateLabel(workflow, String(v), audience).text : ''),
  /** `{plural:$n|# night|# nights}`: the locale's form for the number, `#` replaced by the number */
  plural: (v: unknown, forms: Partial<Record<Intl.LDMLPluralRule, string>> & { other: string }): string => {
    if (v === null || v === undefined || v === '') return '';
    const n = Number(v);
    const exact = n === 0 && forms.zero !== undefined ? 'zero' : new Intl.PluralRules(locale()).select(n);
    return (forms[exact] ?? forms.other).replace(/#/g, n.toLocaleString(locale()));
  },
};

/** For compiled comparisons: a missing value compares false, like SQL NULL. */
export function num(x: unknown): number {
  return x === null || x === undefined || x === '' ? Number.NaN : Number(x);
}

export function ts(x: unknown): number {
  return x ? new Date(x as string).getTime() : Number.NaN;
}
