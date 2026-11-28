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
import { account, api, errorMessage, fieldErrors } from './api';
import { settleRegister, settleSignIn } from './account';
import { MINOR, interpolate } from './format';
import { Gate, SignedInAway, useSignOut } from './layouts';
import { BlockView as KitBlock, Problem, usePageLoads } from './page';
import { afterSignIn, hasAny, landingFor, pageForPath, pathFor, SPEC } from './spec';
import { t } from './text';
import type { PageCtx } from './types';
import { Spinner } from './ui';
import { fmt, hrefOf, num, toastOf, ts, useRun, useSave, useStat, useViewList, vx, type DoneHref, type DoneToast, type RunSpec, type ViewCtx, type ViewForm, type ViewQuery, type ViewRow, type ViewRun, type ViewSave, type ViewUser } from './view-hooks';
import { PageSkeleton } from './resilience';

export { cn, Gate, SPEC, useSignOut };
export { fmt, num, ts, useRun, useSave, useStat, useViewList, vx };
export { imageSet, imageUrl } from './image';
export type { DoneHref, DoneToast, RunSpec, ViewCtx, ViewForm, ViewQuery, ViewRow, ViewRun, ViewSave, ViewUser };

// ── context ───────────────────────────────────────────────────────────────────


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
  // V1: the page's own state, starting where the page says
  const [state, setStateRaw] = React.useState<Record<string, unknown>>(() => ({ ...(page.state ?? {}) }));
  const setState = React.useCallback((patch: Record<string, unknown>) => setStateRaw((s) => ({ ...s, ...patch })), []);
  const title = page.title.includes('{') ? interpolate(page.title, { page: records, params, query }) : '';
  React.useEffect(() => {
    // not while the records load: a half-filled template would flash in the tab
    if (title && !loading) document.title = t('page.documentTitle', { title });
  }, [title, loading]);
  return { pageId, surface: page.surface, params, query, page: records, user, roles: user?.roles ?? [], audience: audienceOf(page.surface), loading, error: failed, now, state, setState };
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

/** A declared query param, read as its type (`page.query`); undefined when absent or unreadable. */
export function qv(v: ViewCtx, name: string, kind: string): any {
  const raw = v.query[name];
  if (raw === undefined || raw === '') return kind === 'list' ? [] : undefined;
  if (kind === 'int' || kind === 'money') return /^-?\d+$/.test(raw) ? Number(raw) : undefined;
  if (kind === 'boolean') return raw === 'true' ? true : raw === 'false' ? false : undefined;
  if (kind === 'date') return /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : undefined;
  if (kind === 'list') return raw.split(',').filter(Boolean);
  return raw;
}

/**
 * A search form's submit: its values become the target page's query (empty ones dropped, lists comma-joined,
 * paging reset). On its own page, other params of the URL are kept.
 */
export function useQuerySubmit(page: string, kinds: Record<string, string>, params?: Record<string, unknown>): (values: Record<string, unknown>) => Promise<void> {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  return async (values) => {
    const target = pathFor(page, params ? Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v ?? '')])) : undefined);
    const query = new URLSearchParams(target === pathname ? search.toString() : '');
    query.delete('page');
    for (const name of Object.keys(kinds)) {
      query.delete(name);
      const value = values[name];
      if (value === undefined || value === null || value === '' || value === false || (Array.isArray(value) && !value.length)) continue;
      query.set(name, Array.isArray(value) ? value.join(',') : String(value));
    }
    const qs = query.toString();
    router.push(qs ? `${target}?${qs}` : target);
  };
}

// ── session ───────────────────────────────────────────────────────────────────

function nextOr(v: ViewCtx, href: string | undefined, roles: string[]): string {
  return afterSignIn(v.query.next, roles, href);
}

/** Sign in, then go to `?next`, else `href`, else the role's landing page. */
export function useSignIn(v: ViewCtx, done?: { href?: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  return async (email: string, password: string) => {
    // the answer may be the code step or "set up two-factor first", as on the kit's own form (settleSignIn)
    const answer = SPEC.account ? await account.signIn(email, password) : await authService.login({ email, password });
    const to = settleSignIn(answer, (roles) => nextOr(v, done?.href, roles));
    await qc.invalidateQueries();
    router.replace(to);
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
    // a role that confirms its address first gets no session yet: their inbox is the next step, wherever the form is
    if (res?.verify) return router.replace(settleRegister(res, String(values.email ?? ''), (roles) => nextOr(v, o.href, roles)));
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

// ── forms ─────────────────────────────────────────────────────────────────────

type Values = Record<string, any>;

const isEmpty = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
const sameOption = (a: unknown, b: unknown) =>
  a !== null && b !== null && typeof a === 'object' && typeof b === 'object' ? (a as ViewRow).id === (b as ViewRow).id : a === b;
/** "1,250.5" → 125050 (cents); empty or not a number → undefined. */
const toCents = (text: string): number | undefined => {
  const n = Number(text.replace(/[\s,]/g, ''));
  return text.trim() === '' || Number.isNaN(n) ? undefined : Math.round(n * MINOR);
};
const cardComplete = (c: ViewRow | undefined) => !!c && String(c.number ?? '').replace(/\D/g, '').length >= 12 && !!c.expMonth && !!c.expYear && String(c.cvc ?? '').length >= 3;

/** The field controls and submit handling shared by forms and wizard steps. */
function useFields(required: (values: Values) => Record<string, string>, onSubmit: (values: Values) => Promise<void>, initial?: Values, resetKey?: unknown) {
  const uid = React.useId();
  const start = () => Object.fromEntries(Object.entries(initial ?? {}).filter(([, v]) => v !== undefined));
  // the starting values are read once (a form's `initial`, e.g. dates from the URL) — and again for another record
  const [values, setValues] = React.useState<Values>(start);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string>();
  // V3: what is wrong with each field; changing a field clears its own
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const set = React.useCallback((name: string, value: unknown) => {
    setValues((s) => ({ ...s, [name]: value }));
    setErrors((e) => (name in e ? Object.fromEntries(Object.entries(e).filter(([k]) => k !== name)) : e));
  }, []);
  // V2: an edit form over a record that arrives (or changes) starts again from it
  const seen = React.useRef(resetKey);
  React.useEffect(() => {
    if (resetKey === seen.current) return;
    seen.current = resetKey;
    setValues(start());
    setErrors({});
    setError(undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);
  const id = (name: string) => `v${uid.replace(/:/g, '')}-${name}`;
  const setCard = (name: string, patch: Values) => setValues((s) => ({ ...s, [name]: { ...(s[name] ?? {}), ...patch } }));
  const [moneyText, setMoneyText] = React.useState<Record<string, string>>({});
  const form: ViewForm = {
    values,
    set,
    id,
    input: (name) => ({ id: id(name), name, value: values[name] ?? '', onChange: (e) => set(name, e.target.value) }),
    number: (name) => ({ id: id(name), name, value: values[name] ?? '', onChange: (e) => set(name, e.target.value === '' ? undefined : Number(e.target.value)) }),
    money: (name) => {
      // the typed text is kept while it still means the held amount ("180." mid-typing), else the amount is shown
      const typed = moneyText[name];
      const held = values[name];
      const shown = typed !== undefined && toCents(typed) === (held ?? undefined) ? typed : held === undefined || held === null || held === '' ? '' : String(Number(held) / MINOR);
      return {
        id: id(name),
        name,
        inputMode: 'decimal' as const,
        value: shown,
        onChange: (e) => {
          setMoneyText((m) => ({ ...m, [name]: e.target.value }));
          set(name, toCents(e.target.value));
        },
      };
    },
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
    toggle: (name, value) => {
      const list: unknown[] = Array.isArray(values[name]) ? values[name] : [];
      const on = list.some((x) => sameOption(x, value));
      const flip = () => set(name, on ? list.filter((x) => !sameOption(x, value)) : [...list, value]);
      return {
        role: 'checkbox',
        'aria-checked': on,
        tabIndex: 0,
        onClick: flip,
        onKeyDown: (e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            flip();
          }
        },
      };
    },
    submit: (e) => {
      e.preventDefault();
      if (pending) return;
      const missing: Record<string, string> = {};
      for (const [name, label] of Object.entries(required(values))) {
        const v = values[name];
        const isCard = v !== null && typeof v === 'object' && ('cvc' in v || 'number' in v || 'expiryText' in v);
        if (isCard ? !cardComplete(v) : isEmpty(v)) missing[name] = isCard || name === 'card' ? t('form.cardIncomplete') : t('form.required', { field: label });
      }
      const first = Object.keys(missing)[0];
      if (first) {
        setErrors(missing);
        setError(missing[first]);
        if (typeof document !== 'undefined') document.getElementById(id(first))?.focus();
        return;
      }
      setError(undefined);
      setErrors({});
      setPending(true);
      onSubmit(values)
        .catch((err) => {
          // the server's refusal, field by field when it says which (V3); else one line
          const byField = (err as { fields?: Record<string, string> } | undefined)?.fields ?? fieldErrors(err);
          const named = Object.keys(byField).filter((k) => k in values || k in required(values));
          if (named.length) {
            setErrors(Object.fromEntries(named.map((k) => [k, byField[k]])));
            setError(t('form.fixFields'));
          } else setError(errorMessage(err));
          // a declined or failed card: ask for the CVC again
          setValues((s) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v && typeof v === 'object' && 'cvc' in v ? { ...v, cvc: '' } : v])));
        })
        .finally(() => setPending(false));
    },
    pending,
    error,
    errors,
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
  /** the fields that must be filled, with their labels; a function when that depends on the answers (V20) */
  required: Record<string, string> | ((values: Values) => Record<string, string>);
  submit(values: Values): Promise<unknown>;
  /** the action's own words for the result, shown when the form has no `done.toast` */
  say?(result: unknown): string | undefined;
  done?: { href?: DoneHref; toast?: DoneToast };
  /** starting values (read once, and again when `resetKey` changes: an edit form's record arriving) */
  initial?: Values;
  resetKey?: unknown;
}): ViewForm {
  const router = useRouter();
  return useFields(
    (values) => (typeof s.required === 'function' ? s.required(values) : s.required),
    async (values) => {
      const res = await s.submit(values);
      const message = toastOf(s.done?.toast, res) ?? s.say?.(res);
      if (message) toast.success(message);
      const href = hrefOf(s.done?.href, res);
      if (href) router.push(href);
    },
    s.initial,
    s.resetKey,
  );
}

export interface ViewWizard extends ViewForm {
  /** the step shown, 1-based among all steps (a page draws step n's body when this is n) */
  step: number;
  /** where that step is among the steps taken (a branch passed over isn't counted) */
  position: number;
  /** the steps taken */
  count: number;
  ready: boolean;
  back(): void;
  /** V14: what was typed last time came back (a draft); start over forgets it */
  restored: boolean;
  discard(): void;
  steps: { id: string; title: string; index: number; state: 'done' | 'current' | 'todo' }[];
}

export interface WizardStepSpec {
  id: string;
  title: string;
  required: Record<string, string> | ((values: Values) => Record<string, string>);
  /** skip this step for a signed-in visitor (e.g. creating the account) */
  skip?: 'signedIn';
  /** V14: a branch: the step is taken only while this holds of the answers so far */
  when?(values: Values): boolean;
  run?(values: Values): Promise<unknown>;
  /** the run's own words for its result; the last ones are shown at the end when the wizard has no `onDone.toast` */
  say?(result: unknown): string | undefined;
}

const requiredOf = (st: WizardStepSpec | undefined, values: Values) => (!st ? {} : typeof st.required === 'function' ? st.required(values) : st.required);

/**
 * Steps sharing one set of values; each step checks its own required fields and may run an action before moving on.
 * V14: a step may be a branch (`when`); `draft` keeps the answers in this browser until the wizard is done (by this
 * key); `param` keeps the step in the URL, so the browser's Back and a shared link land on it.
 */
export function useWizard(
  v: ViewCtx,
  s: { steps: WizardStepSpec[]; onDone?: { href?: DoneHref; toast?: DoneToast }; initial?: Values; draft?: string; param?: string; resetKey?: unknown },
): ViewWizard {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const signedIn = useAuthStore((x) => x.isAuthenticated);
  const [at, setAt] = React.useState(0);
  const said = React.useRef<string | undefined>(undefined);
  const last = React.useRef<unknown>(undefined);
  const valuesRef = React.useRef<Values>({});
  const ready = v.user !== undefined;
  const draftKey = s.draft ? `cc-draft:${s.draft}:${v.user?.id ?? 'visitor'}` : undefined;
  const [restored, setRestored] = React.useState(false);
  /** a step not taken: an account step for a signed-in visitor, or a branch whose condition doesn't hold */
  const passed = React.useCallback(
    (i: number, values: Values = valuesRef.current, justRegistered = false) => {
      const st = s.steps[i];
      if (!st) return false;
      if (st.skip === 'signedIn' && (signedIn || justRegistered)) return true;
      return !!st.when && !st.when(values);
    },
    [s.steps, signedIn],
  );
  const firstOpen = React.useCallback(
    (from: number) => {
      let i = from;
      while (i < s.steps.length && passed(i)) i++;
      return i;
    },
    [s.steps, passed],
  );
  // the step in the URL: written on each move (a history entry, so Back steps back), read when it changes
  const go = React.useCallback(
    (i: number) => {
      setAt(i);
      setRestored(false);
      if (!s.param) return;
      const q = new URLSearchParams(search.toString());
      q.set(s.param, s.steps[i]?.id ?? '');
      router.push(`${pathname}?${q.toString()}`, { scroll: false });
    },
    [s.param, s.steps, search, pathname, router],
  );
  const finish = () => {
    if (draftKey) window.localStorage.removeItem(draftKey);
  };
  const form = useFields(
    (values) => requiredOf(s.steps[Math.min(at, s.steps.length - 1)], values),
    async (values) => {
      const current = s.steps[Math.min(at, s.steps.length - 1)];
      if (current.run) {
        const res = await current.run(values);
        said.current = current.say?.(res) ?? said.current;
        last.current = res;
      }
      let next = at + 1;
      // registering at this step signs the visitor in; later account steps no longer apply. Branches follow the answers.
      while (next < s.steps.length && passed(next, values, !!current.run)) next++;
      if (next < s.steps.length) {
        go(next);
        return;
      }
      finish();
      const message = toastOf(s.onDone?.toast, last.current) ?? said.current;
      if (message) toast.success(message);
      router.push(hrefOf(s.onDone?.href, last.current) ?? landingFor(useAuthStore.getState().user?.roles ?? []));
    },
    s.initial,
    s.resetKey,
  );
  valuesRef.current = form.values;
  // a signed-in visitor (or a reload after registering) starts past the account steps
  React.useEffect(() => {
    if (ready) setAt((cur) => (passed(cur) ? firstOpen(cur) : cur));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, signedIn]);
  // V14: a draft comes back once the session is known (a different person's never does: the key is theirs)
  React.useEffect(() => {
    if (!ready || !draftKey) return;
    try {
      const raw = window.localStorage.getItem(draftKey);
      if (!raw) return;
      const saved = JSON.parse(raw) as { values?: Values; at?: number };
      if (!saved.values || !Object.keys(saved.values).length) return;
      for (const [k, x] of Object.entries(saved.values)) form.set(k, x);
      // the URL's step is checked next, in this same pass: it must see the answers that came back
      valuesRef.current = { ...valuesRef.current, ...saved.values };
      if (!s.param && typeof saved.at === 'number' && saved.at > 0 && saved.at < s.steps.length) setAt(saved.at);
      setRestored(true);
    } catch {
      // a broken draft is forgotten
      window.localStorage.removeItem(draftKey);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, draftKey]);
  // …and is kept as the answers change (never a card: those are typed again)
  React.useEffect(() => {
    if (!draftKey || !ready) return;
    const keep = Object.fromEntries(Object.entries(form.values).filter(([, x]) => !isEmpty(x) && !(x && typeof x === 'object' && ('cvc' in x || 'number' in x))));
    if (Object.keys(keep).length) window.localStorage.setItem(draftKey, JSON.stringify({ values: keep, at }));
    else window.localStorage.removeItem(draftKey);
  }, [draftKey, ready, form.values, at]);
  // the URL's step (a reload, a shared link, the browser's Back): honoured when the steps before it are answered
  const wanted = s.param ? search.get(s.param) : null;
  React.useEffect(() => {
    if (!s.param || !ready) return;
    const i = wanted ? s.steps.findIndex((st) => st.id === wanted) : 0;
    if (i < 0 || i === at) return;
    for (let j = 0; j < i; j++) {
      if (passed(j)) continue;
      if (Object.entries(requiredOf(s.steps[j], valuesRef.current)).some(([k]) => isEmpty(valuesRef.current[k]))) {
        setAt(j);
        return;
      }
    }
    setAt(passed(i) ? firstOpen(i) : i);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, ready]);
  const taken = s.steps.map((st, i) => ({ st, i })).filter(({ i }) => !passed(i) || i === at);
  const position = Math.max(1, taken.findIndex(({ i }) => i === at) + 1);
  return {
    ...form,
    step: at + 1,
    position,
    count: taken.length,
    ready,
    restored,
    discard: () => {
      finish();
      for (const k of Object.keys(form.values)) form.set(k, undefined);
      for (const [k, x] of Object.entries(s.initial ?? {})) form.set(k, x);
      setRestored(false);
      go(firstOpen(0));
    },
    back: () => {
      let prev = at - 1;
      while (prev > 0 && passed(prev)) prev--;
      if (prev >= 0 && !passed(prev)) go(prev);
    },
    steps: taken.map(({ st, i }, k) => ({ id: st.id, title: st.title, index: k + 1, state: i < at ? 'done' : i === at ? 'current' : 'todo' })),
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
  studio,
  className,
  children,
}: {
  href: string;
  exact?: boolean;
  next?: boolean;
  label?: string;
  /** Its address in the manifest, written on the link as `data-studio`. */
  studio?: string;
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
    <Link href={target} aria-current={active ? 'page' : undefined} aria-label={label} data-studio={studio} className={className}>
      {children}
    </Link>
  );
}

/** A dropdown (popover) or a drawer (sheet) whose trigger and panel are the view's own markup. Closes on navigation. */
export function ViewMenu({
  kind = 'dropdown',
  side = 'right',
  label,
  studio,
  className,
  panelClassName,
  trigger,
  children,
}: {
  kind?: 'dropdown' | 'drawer';
  side?: 'left' | 'right';
  label: string;
  /** Its address in the manifest, written on the trigger (the panel is drawn outside the page) as `data-studio`. */
  studio?: string;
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
        <SheetTrigger data-studio={studio} className={className} aria-label={label}>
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
      <PopoverTrigger data-studio={studio} className={className} aria-label={label}>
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
  return (
    <AuthProvider>
      <SignedInAway />
      {!access || access === 'public' ? children : <Gate roles={access}>{children}</Gate>}
    </AuthProvider>
  );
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

/**
 * A box that stays scrolled to its newest content (a message thread): it follows new rows while the reader is
 * near the end, and leaves them alone once they scroll up to read history.
 */
export function ViewScroll({ watch, studio, className, children }: { watch: unknown; studio?: string; className?: string; children?: React.ReactNode }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const pinned = React.useRef(true);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (el && pinned.current) el.scrollTop = el.scrollHeight;
  }, [watch]);
  return (
    <div
      ref={ref}
      className={className}
      data-studio={studio}
      data-el="scroll"
      role="log"
      aria-live="polite"
      onScroll={(e) => {
        const el = e.currentTarget;
        pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
      }}
    >
      {children}
    </div>
  );
}

// ── placeholders ──────────────────────────────────────────────────────────────

/** V11: a page still loading shows the shape of a page, not a spinner. */
export function PageLoading() {
  return <PageSkeleton />;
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
