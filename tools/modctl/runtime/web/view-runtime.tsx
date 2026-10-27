'use client';

/**
 * The runtime of app-owned views: behaviour only — page data, lists, the session, sign-in and
 * registration, actions, forms, wizards, links and menus.
 *
 * An app's screens are compiled from its manifest's `view` trees (tools/modctl/src/app/views) into
 * web/src/app-gen/views; those files hold the app's own markup and call into this module. Nothing
 * here renders an app's HTML, and every word it shows itself (loading, errors) comes from t().
 */
import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTheme } from 'next-themes';
import { toast } from 'sonner';
import { AuthProvider } from '@/components/auth';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { authService } from '@/lib/services/auth.service';
import { transformUser } from '@/lib/services/auth.types';
import { useAuthStore } from '@/lib/stores';
import { cn } from '@/lib/utils';
import { fromProcedure, fromTransition, useActionRunner, type UiAction } from './actions';
import { api, errorMessage } from './api';
import { enumLabel, formatDate, formatDateTime, formatMoney, interpolate, recordLabel, stateLabel, timeAgo } from './format';
import { Gate, useSignOut } from './layouts';
import { BlockView as KitBlock, Problem, usePageLoads } from './page';
import { entity, hasAny, landingFor, pageForPath, pathFor, SPEC } from './spec';
import { t } from './text';
import type { PageCtx } from './types';
import { Spinner } from './ui';

export { cn, Gate, SPEC, useSignOut };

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

const locale = () => SPEC.app.locale || 'en-US';

function useMounted(): boolean {
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);
  return mounted;
}

function useSessionUser(): ViewUser | null | undefined {
  const mounted = useMounted();
  const { user, isAuthenticated, isLoading, hasHydrated } = useAuthStore();
  if (!mounted || !hasHydrated || isLoading) return undefined;
  if (!isAuthenticated || !user) return null;
  return { id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName, fullName: user.fullName, roles: user.roles ?? [] };
}

const audienceOf = (surface: string): ViewCtx['audience'] => (SPEC.surfaces[surface]?.layout === 'console' ? 'staff' : 'customer');

/** A view page's context: its `load` records, params, query string and the session. */
/** The current time, from the first client effect on, refreshed every minute; undefined before (see ViewCtx.now). */
function useNow(): Date | undefined {
  const [now, setNow] = React.useState<Date | undefined>(undefined);
  React.useEffect(() => {
    setNow(new Date());
    const tick = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(tick);
  }, []);
  return now;
}

export function usePage(pageId: string, params: Record<string, string>): ViewCtx {
  const page = SPEC.pages[pageId];
  const search = useSearchParams();
  const query = React.useMemo(() => Object.fromEntries(search.entries()), [search]);
  const user = useSessionUser();
  const now = useNow();
  const { records, loading, failed } = usePageLoads(page, params, query, { user });
  const title = page.title.includes('{') ? interpolate(page.title, { page: records, params, query }) : '';
  React.useEffect(() => {
    // not while the records load: a half-filled template would flash in the tab
    if (title && !loading) document.title = t('page.documentTitle', { title });
  }, [title, loading]);
  return { pageId, surface: page.surface, params, query, page: records, user, roles: user?.roles ?? [], audience: audienceOf(page.surface), loading, error: failed, now };
}

/** A surface chrome's context (header, footer): the session only. */
export function useChrome(surface: string): ViewCtx {
  const user = useSessionUser();
  const now = useNow();
  return { surface, params: {}, query: {}, page: {}, user, roles: user?.roles ?? [], audience: audienceOf(surface), loading: false, error: undefined, now };
}

/** May the viewer see a node limited to `roles`? (An empty list means anyone.) */
export function can(v: ViewCtx, roles: readonly string[]): boolean {
  return roles.length === 0 || hasAny(v.roles, roles);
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
  range?: { from?: string; days: number };
  period?: 'today' | '7d' | '30d';
}

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

/** The API params of a query; null while a filter value is still missing (the query waits instead of listing everything). */
function queryParams(q: ViewQuery): Record<string, unknown> | null {
  const out: Record<string, unknown> = {};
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
  }
  if (q.period) out.period = q.period;
  return out;
}

export function useViewList(q: ViewQuery): { rows: ViewRow[]; total: number; loading: boolean; error: unknown } {
  const params = queryParams(q);
  const res = useQuery({
    queryKey: ['view', q.entity, q.public ? 'public' : 'api', params],
    queryFn: () => (q.public ? api.publicList(q.entity, params!) : api.list(q.entity, params!)),
    enabled: params !== null,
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
  });
  if (!res.data) return undefined;
  const [kind, field] = metric.split('.');
  if (kind === 'sum') return (res.data.sum as Record<string, number>)[field];
  if (kind === 'avg') return (res.data.avg as Record<string, number>)[field];
  return res.data.total;
}

/** The signed-in person's unread notifications (shares the bell's query). */
export function useUnread(): number {
  const user = useSessionUser();
  const res = useQuery({ queryKey: ['unread'], queryFn: () => api.unreadCount(), refetchInterval: 30_000, enabled: !!user });
  return res.data?.count ?? 0;
}

export interface ViewDay {
  key: string;
  date: string;
  items: ViewRow[];
}

/** Rows grouped by the local calendar day of `field`, in their order. */
export function byDay(rows: ViewRow[], field: string): ViewDay[] {
  const days: ViewDay[] = [];
  for (const row of rows) {
    const at = row[field] ? new Date(row[field]) : null;
    if (!at) continue;
    const key = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
    const last = days[days.length - 1];
    if (last?.key === key) last.items.push(row);
    else days.push({ key, date: at.toISOString(), items: [row] });
  }
  return days;
}

// ── session ───────────────────────────────────────────────────────────────────

function nextOr(v: ViewCtx, href: string | undefined, roles: string[]): string {
  const next = v.query.next;
  if (next && next.startsWith('/') && !next.startsWith('//')) return next;
  return href ?? landingFor(roles);
}

/** Sign in, then go to `?next`, else `href`, else the role's landing page. */
export function useSignIn(v: ViewCtx, done?: { href?: string }) {
  const router = useRouter();
  const login = useAuthStore((s) => s.login);
  const qc = useQueryClient();
  return async (email: string, password: string) => {
    const res = await authService.login({ email, password });
    login(res.user);
    await qc.invalidateQueries();
    router.replace(nextOr(v, done?.href, res.user.roles));
  };
}

/**
 * Create an account with the registration capability; signed in afterwards. `stay` keeps a wizard on its page;
 * `route` names one of several sign-ups (its `account/register/<route>` segment).
 */
export function useRegister(v: ViewCtx, o: { href?: string; toast?: string; stay?: boolean; route?: string } = {}) {
  const router = useRouter();
  const login = useAuthStore((s) => s.login);
  const qc = useQueryClient();
  return async (values: Record<string, unknown>) => {
    const res = await api.register(values, o.route);
    const user = transformUser(res.user);
    login(user);
    await qc.invalidateQueries();
    if (o.toast) toast.success(o.toast);
    if (!o.stay) router.replace(nextOr(v, o.href, user.roles));
  };
}

/** One-click sign-in as a demo account (the manifest's `auth.demoAccounts`); a failure shows a toast. */
export function useSignInAs(v: ViewCtx): { start(email: string, password: string): void; pending: boolean } {
  const signIn = useSignIn(v);
  const [pending, setPending] = React.useState(false);
  return {
    start: (email, password) => {
      setPending(true);
      signIn(email, password)
        .catch((err) => toast.error(errorMessage(err, t('auth.signIn.failed'))))
        .finally(() => setPending(false));
    },
    pending,
  };
}

export function useThemeToggle(): () => void {
  const { resolvedTheme, setTheme } = useTheme();
  return () => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark');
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

export function useRun(spec: RunSpec, done?: { href?: string; toast?: string }): ViewRun {
  const router = useRouter();
  const qc = useQueryClient();
  const roles = useAuthStore((s) => s.user?.roles) ?? [];
  const key = JSON.stringify(spec);
  const r = React.useMemo(() => resolveRun(JSON.parse(key) as RunSpec), [key]);
  const runner = useActionRunner(() => {
    if (done?.href) router.push(done.href);
  });
  const [pending, setPending] = React.useState(false);
  // the button's own `onDone.toast` wins over the workflow's wording
  const action = done?.toast ? { ...r.action, successToast: done.toast } : r.action;
  return {
    start: (row) => void runner.run(action, row),
    run: async (row, input = {}, note = null) => {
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
    wording: (res) => r.action.successToast ?? (r.action.kind === 'procedure' && typeof (res as ViewRow | null)?.message === 'string' ? (res as ViewRow).message : undefined),
    allowed: (row) => hasAny(roles, r.roles) && (!r.states?.length || r.states.includes(row?.state)),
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
  submit(e: React.FormEvent): void;
  pending: boolean;
  error?: string;
}

const isEmpty = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
const sameOption = (a: unknown, b: unknown) =>
  a !== null && b !== null && typeof a === 'object' && typeof b === 'object' ? (a as ViewRow).id === (b as ViewRow).id : a === b;
const cardComplete = (c: ViewRow | undefined) => !!c && String(c.number ?? '').replace(/\D/g, '').length >= 12 && !!c.expMonth && !!c.expYear && String(c.cvc ?? '').length >= 3;

/** The field controls and submit handling shared by forms and wizard steps. */
function useFields(required: () => Record<string, string>, onSubmit: (values: Values) => Promise<void>) {
  const uid = React.useId();
  const [values, setValues] = React.useState<Values>({});
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string>();
  const set = React.useCallback((name: string, value: unknown) => setValues((s) => ({ ...s, [name]: value })), []);
  const id = (name: string) => `v${uid.replace(/:/g, '')}-${name}`;
  const setCard = (name: string, patch: Values) => setValues((s) => ({ ...s, [name]: { ...(s[name] ?? {}), ...patch } }));
  const form: ViewForm = {
    values,
    set,
    id,
    input: (name) => ({ id: id(name), name, value: values[name] ?? '', onChange: (e) => set(name, e.target.value) }),
    number: (name) => ({ id: id(name), name, value: values[name] ?? '', onChange: (e) => set(name, e.target.value === '' ? undefined : Number(e.target.value)) }),
    checkbox: (name) => ({ id: id(name), name, checked: !!values[name], onChange: (e) => set(name, e.target.checked) }),
    datetime: (name) => ({
      id: id(name),
      name,
      value: values[name] ? toLocalInput(values[name]) : '',
      onChange: (e) => set(name, e.target.value ? new Date(e.target.value).toISOString() : undefined),
    }),
    card: (name, part) => {
      const c: Values = values[name] ?? {};
      if (part === 'number') {
        return {
          id: id(`${name}-number`),
          inputMode: 'numeric',
          autoComplete: 'cc-number',
          value: String(c.number ?? '').replace(/(\d{4})(?=\d)/g, '$1 '),
          onChange: (e) => setCard(name, { number: e.target.value.replace(/\D/g, '').slice(0, 19) }),
        };
      }
      if (part === 'expiry') {
        return {
          id: id(`${name}-expiry`),
          inputMode: 'numeric',
          autoComplete: 'cc-exp',
          placeholder: 'MM/YY',
          value: c.expMonth ? `${String(c.expMonth).padStart(2, '0')}/${String(c.expYear ?? '').slice(-2)}` : (c.expiryText ?? ''),
          onChange: (e) => {
            const digits = e.target.value.replace(/\D/g, '').slice(0, 4);
            const text = digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
            const done = digits.length === 4;
            setCard(name, { expiryText: text, expMonth: done ? Number(digits.slice(0, 2)) : undefined, expYear: done ? 2000 + Number(digits.slice(2)) : undefined });
          },
        };
      }
      if (part === 'cvc') {
        return { id: id(`${name}-cvc`), inputMode: 'numeric', autoComplete: 'cc-csc', value: c.cvc ?? '', onChange: (e) => setCard(name, { cvc: e.target.value.replace(/\D/g, '').slice(0, 4) }) };
      }
      return { id: id(`${name}-name`), autoComplete: 'cc-name', value: c.name ?? '', onChange: (e) => setCard(name, { name: e.target.value }) };
    },
    option: (name, value) => {
      const pick = () => set(name, value);
      return {
        role: 'radio',
        'aria-checked': sameOption(values[name], value),
        tabIndex: 0,
        onClick: pick,
        onKeyDown: (e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            pick();
          }
        },
      };
    },
    submit: (e) => {
      e.preventDefault();
      if (pending) return;
      for (const [name, label] of Object.entries(required())) {
        const v = values[name];
        const isCard = v !== null && typeof v === 'object' && ('cvc' in v || 'number' in v || 'expiryText' in v);
        if (isCard ? !cardComplete(v) : isEmpty(v)) {
          setError(isCard || name === 'card' ? t('form.cardIncomplete') : t('form.required', { field: label }));
          return;
        }
      }
      setError(undefined);
      setPending(true);
      onSubmit(values)
        .catch((err) => {
          setError(errorMessage(err));
          // a declined or failed card: ask for the CVC again
          setValues((s) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v && typeof v === 'object' && 'cvc' in v ? { ...v, cvc: '' } : v])));
        })
        .finally(() => setPending(false));
    },
    pending,
    error,
  };
  return form;
}

function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** A single-step form: checks the required fields, runs `submit`, then shows `done.toast` and goes to `done.href`. */
export function useViewForm(s: {
  required: Record<string, string>;
  submit(values: Values): Promise<unknown>;
  /** the action's own words for the result, shown when the form has no `done.toast` */
  say?(result: unknown): string | undefined;
  done?: { href?: string; toast?: string };
}): ViewForm {
  const router = useRouter();
  return useFields(
    () => s.required,
    async (values) => {
      const res = await s.submit(values);
      const message = s.done?.toast ?? s.say?.(res);
      if (message) toast.success(message);
      if (s.done?.href) router.push(s.done.href);
    },
  );
}

export interface ViewWizard extends ViewForm {
  /** 1-based */
  step: number;
  count: number;
  ready: boolean;
  back(): void;
  steps: { id: string; title: string; index: number; state: 'done' | 'current' | 'todo' }[];
}

export interface WizardStepSpec {
  id: string;
  title: string;
  required: Record<string, string>;
  /** skip this step for a signed-in visitor (e.g. creating the account) */
  skip?: 'signedIn';
  run?(values: Values): Promise<unknown>;
  /** the run's own words for its result; the last ones are shown at the end when the wizard has no `onDone.toast` */
  say?(result: unknown): string | undefined;
}

/** Steps sharing one set of values; each step checks its own required fields and may run an action before moving on. */
export function useWizard(v: ViewCtx, s: { steps: WizardStepSpec[]; onDone?: { href?: string; toast?: string } }): ViewWizard {
  const router = useRouter();
  const signedIn = useAuthStore((x) => x.isAuthenticated);
  const [at, setAt] = React.useState(0);
  const said = React.useRef<string | undefined>(undefined);
  const ready = v.user !== undefined;
  const skipped = (i: number) => s.steps[i]?.skip === 'signedIn' && signedIn;
  const firstOpen = React.useCallback(
    (from: number) => {
      let i = from;
      while (i < s.steps.length && s.steps[i]?.skip === 'signedIn' && signedIn) i++;
      return i;
    },
    [s.steps, signedIn],
  );
  // a signed-in visitor (or a reload after registering) starts past the account steps
  React.useEffect(() => {
    if (ready) setAt((cur) => (skipped(cur) ? firstOpen(cur) : cur));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, signedIn]);
  const current = s.steps[Math.min(at, s.steps.length - 1)];
  const form = useFields(
    () => current.required,
    async (values) => {
      if (current.run) {
        const res = await current.run(values);
        said.current = current.say?.(res) ?? said.current;
      }
      let next = at + 1;
      // registering at this step signs the visitor in; later account steps no longer apply
      while (next < s.steps.length && s.steps[next].skip === 'signedIn' && (signedIn || current.run)) next++;
      if (next < s.steps.length) {
        setAt(next);
        return;
      }
      const message = s.onDone?.toast ?? said.current;
      if (message) toast.success(message);
      router.push(s.onDone?.href ?? landingFor(useAuthStore.getState().user?.roles ?? []));
    },
  );
  return {
    ...form,
    step: at + 1,
    count: s.steps.length,
    ready,
    back: () => {
      let prev = at - 1;
      while (prev > 0 && skipped(prev)) prev--;
      if (prev >= 0 && !skipped(prev)) setAt(prev);
    },
    steps: s.steps.map((st, i) => ({ id: st.id, title: st.title, index: i + 1, state: i < at || skipped(i) ? 'done' : i === at ? 'current' : 'todo' })),
  };
}

// ── navigation ────────────────────────────────────────────────────────────────

/** A page's URL (same rules as the kit's links). */
export const pathTo = pathFor;

/** An in-app link; `aria-current="page"` when it's the current page (style with aria-[current=page]:…). `next` returns here after sign-in. */
export function ViewLink({
  href,
  exact,
  next,
  label,
  className,
  children,
}: {
  href: string;
  exact?: boolean;
  next?: boolean;
  label?: string;
  className?: string;
  children?: React.ReactNode;
}) {
  const pathname = usePathname();
  const [target, setTarget] = React.useState(href);
  React.useEffect(() => {
    if (!next) return setTarget(href);
    const here = new URLSearchParams(window.location.search).get('next') ?? `${window.location.pathname}${window.location.search}`;
    setTarget(`${href}${href.includes('?') ? '&' : '?'}next=${encodeURIComponent(here)}`);
  }, [href, next, pathname]);
  const base = href.split('?')[0];
  const active = exact || base === '/' ? pathname === base : pathname === base || pathname.startsWith(`${base}/`);
  return (
    <Link href={target} aria-current={active ? 'page' : undefined} aria-label={label} className={className}>
      {children}
    </Link>
  );
}

/** A dropdown (popover) or a drawer (sheet) whose trigger and panel are the view's own markup. Closes on navigation. */
export function ViewMenu({
  kind = 'dropdown',
  side = 'right',
  label,
  className,
  panelClassName,
  trigger,
  children,
}: {
  kind?: 'dropdown' | 'drawer';
  side?: 'left' | 'right';
  label: string;
  className?: string;
  panelClassName?: string;
  trigger: React.ReactNode;
  children: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);
  const pathname = usePathname();
  React.useEffect(() => setOpen(false), [pathname]);
  if (kind === 'drawer') {
    return (
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger className={className} aria-label={label}>
          {trigger}
        </SheetTrigger>
        <SheetContent side={side} className={panelClassName}>
          <SheetHeader className="sr-only">
            <SheetTitle>{label}</SheetTitle>
          </SheetHeader>
          {children}
        </SheetContent>
      </Sheet>
    );
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className={className} aria-label={label}>
        {trigger}
      </PopoverTrigger>
      <PopoverContent align="end" className={panelClassName}>
        {children}
      </PopoverContent>
    </Popover>
  );
}

/** A surface's session and access gate, around the app's own chrome. */
export function SurfaceGuard({ surface, children }: { surface: string; children: React.ReactNode }) {
  const access = SPEC.surfaces[surface]?.access;
  return <AuthProvider>{!access || access === 'public' ? children : <Gate roles={access}>{children}</Gate>}</AuthProvider>;
}

/** Is the current page a bare one (layout "auth": no surface chrome)? */
export function useBare(): boolean {
  return pageForPath(usePathname()).page?.layout === 'auth';
}

/** A kit block embedded in a view (the page's `blocks`, in document order). */
export function BlockView({ v, index }: { v: ViewCtx; index: number }) {
  const block = v.pageId ? SPEC.pages[v.pageId]?.blocks[index] : undefined;
  if (!block) return null;
  const ctx: PageCtx = { pageId: v.pageId!, surface: v.surface, params: v.params, query: v.query, records: v.page, roles: v.roles, audience: v.audience };
  return <KitBlock block={block} ctx={ctx} />;
}

// ── placeholders ──────────────────────────────────────────────────────────────

export function PageLoading() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center">
      <Spinner />
    </div>
  );
}

export function PageProblem({ error }: { error: unknown }) {
  return <Problem error={error} />;
}

export function ListLoading() {
  return (
    <div className="flex justify-center py-8">
      <Spinner />
    </div>
  );
}

export function ListProblem({ error }: { error: unknown }) {
  return (
    <p role="alert" className="py-6 text-sm text-danger">
      {errorMessage(error)}
    </p>
  );
}

export function NotFoundBody() {
  return <Problem error={{ status: 404 }} />;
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
};

/** For compiled comparisons: a missing value compares false, like SQL NULL. */
export function num(x: unknown): number {
  return x === null || x === undefined || x === '' ? Number.NaN : Number(x);
}

export function ts(x: unknown): number {
  return x ? new Date(x as string).getTime() : Number.NaN;
}
