'use client';

/**
 * Kit elements for the account lifecycle (`backend.auth`):
 *
 *   `accountSettings` (U4–U9): the signed-in person's own account — profile and address, password, two-factor sign-in,
 *     signed-in devices, preferences, the security log, and their data (export, close). `tabs` puts the sections behind
 *     a list of tabs (down the side on a wide screen); `stacked` shows them as one page of panels.
 *   `sessions` (U6): the signed-in devices — this one marked — with "sign out" per device and "everywhere else".
 *     `list` is rows; `cards` a grid of device tiles.
 *   `userAdmin` (A9): the admin's account list — search, filter, invite, change a role, deactivate, send a reset link,
 *     sign out everywhere, view as (read-only), and each account's security log. `table` is rows; `cards` tiles.
 */
import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import { toast } from 'sonner';
import {
  Activity,
  Ban,
  CheckCircle2,
  Download,
  Eye,
  KeyRound,
  Laptop,
  LogOut,
  Mail,
  MoreHorizontal,
  Palette,
  Search,
  ShieldCheck,
  ShieldOff,
  Smartphone,
  Trash2,
  UserPlus,
  UserRound,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { transformUser } from '@/lib/services/auth.types';
import { useAuthStore } from '@/lib/stores';
import { cn } from '@/lib/utils';
import { AccountInput, RecoveryCodes, TwoFactorEnrol } from './account';
import { account, errorMessage, fieldErrors, type AdminUser, type DeviceSession, type SecurityEvent } from './api';
import { initials, part, type ElBase } from './el-kit';
import { formatDateTime, timeAgo } from './format';
import { landingFor, SPEC } from './spec';
import { t } from './text';
import { Spinner } from './ui';

type Parts = Record<string, string> | undefined;

/** A device, from its browser's own description: "Chrome on macOS". */
function deviceOf(ua: string | null): { name: string; phone: boolean } {
  const s = ua ?? '';
  const browser = /Edg\//.test(s) ? 'Edge' : /OPR\//.test(s) ? 'Opera' : /Firefox\//.test(s) ? 'Firefox' : /Chrome\//.test(s) ? 'Chrome' : /Safari\//.test(s) ? 'Safari' : /bun|node|curl/i.test(s) ? t('account.devices.script') : t('account.devices.browser');
  const os = /iPhone|iPad/.test(s) ? 'iOS' : /Android/.test(s) ? 'Android' : /Mac OS X|Macintosh/.test(s) ? 'macOS' : /Windows/.test(s) ? 'Windows' : /Linux/.test(s) ? 'Linux' : '';
  return { name: os ? t('account.devices.on', { browser, os }) : browser, phone: /iPhone|Android.+Mobile/.test(s) };
}

const EVENT_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  signIn: LogOut,
  passwordReset: KeyRound,
  passwordChanged: KeyRound,
  twoFactorOn: ShieldCheck,
  twoFactorOff: ShieldOff,
  twoFactorFailed: ShieldOff,
  viewedAs: Eye,
  roleChanged: UserRound,
  deactivated: Ban,
};

function Section({ id, title, lead, parts, children, className }: { id: string; title: string; lead?: string; parts: Parts; children: React.ReactNode; className?: string }) {
  return (
    <section aria-labelledby={`${id}-title`} {...part('accountSettings', 'section', parts, cn('grid gap-4', className))}>
      <header>
        <h2 id={`${id}-title`} {...part('accountSettings', 'sectionTitle', parts, 'ds-display text-lg font-semibold tracking-tight')}>
          {title}
        </h2>
        {lead && <p className="mt-0.5 text-sm text-muted-foreground">{lead}</p>}
      </header>
      {children}
    </section>
  );
}

function Panel({ children, parts, className }: { children: React.ReactNode; parts: Parts; className?: string }) {
  return <div {...part('accountSettings', 'panel', parts, cn('grid gap-4 rounded-2xl border border-border bg-card p-5', className))}>{children}</div>;
}

function useMe() {
  const id = useAuthStore((s) => s.user?.id);
  return useQuery({ queryKey: ['account', 'me', id], queryFn: () => account.me(), enabled: !!id });
}

function ProfileSection({ parts }: { parts: Parts }) {
  const me = useMe();
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const [name, setName] = React.useState<{ firstName: string; lastName: string } | null>(null);
  const [email, setEmail] = React.useState({ email: '', password: '' });
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  if (!me.data) return <Spinner />;
  const n = name ?? { firstName: me.data.firstName, lastName: me.data.lastName };
  const saveName = async (ev: React.FormEvent) => {
    ev.preventDefault();
    try {
      await account.update(n);
      if (user) setUser({ ...user, firstName: n.firstName, lastName: n.lastName, fullName: `${n.firstName} ${n.lastName}`.trim() });
      await qc.invalidateQueries({ queryKey: ['account'] });
      setName(null);
      toast.success(t('account.saved'));
    } catch (err) {
      setErrors(fieldErrors(err));
    }
  };
  const changeEmail = async (ev: React.FormEvent) => {
    ev.preventDefault();
    try {
      await account.email(email.email, email.password);
      setEmail({ email: '', password: '' });
      await qc.invalidateQueries({ queryKey: ['account'] });
      toast.success(t('account.email.sent'));
    } catch (err) {
      const f = fieldErrors(err);
      setErrors(Object.keys(f).length ? Object.fromEntries(Object.entries(f).map(([k, v]) => [k === 'password' ? 'emailPassword' : k, v])) : { email: errorMessage(err) });
    }
  };
  return (
    <Section id="acct-profile" title={t('account.profile.title')} lead={t('account.profile.lead')} parts={parts}>
      <Panel parts={parts}>
        <form onSubmit={saveName} className="grid gap-4 sm:grid-cols-2">
          <AccountInput id="ap-first" label={t('account.profile.firstName')} autoComplete="given-name" value={n.firstName} onChange={(e) => setName({ ...n, firstName: e.target.value })} required error={errors.firstName} />
          <AccountInput id="ap-last" label={t('account.profile.lastName')} autoComplete="family-name" value={n.lastName} onChange={(e) => setName({ ...n, lastName: e.target.value })} error={errors.lastName} />
          <div className="sm:col-span-2">
            <Button type="submit" disabled={!name}>
              {t('account.save')}
            </Button>
          </div>
        </form>
      </Panel>
      <Panel parts={parts}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-medium">{t('account.email.title')}</p>
            <p className="text-sm text-muted-foreground">{me.data.email}</p>
          </div>
          {me.data.pendingEmail && <span className="rounded-full bg-warning-soft px-2.5 py-0.5 text-xs font-medium text-warning">{t('account.email.pending', { email: me.data.pendingEmail })}</span>}
        </div>
        <form onSubmit={changeEmail} className="grid gap-4 sm:grid-cols-2">
          <AccountInput id="ae-new" label={t('account.email.new')} icon={Mail} type="email" autoComplete="email" value={email.email} onChange={(e) => setEmail({ ...email, email: e.target.value })} required error={errors.email} />
          <AccountInput id="ae-pw" label={t('account.password.current')} password autoComplete="current-password" value={email.password} onChange={(e) => setEmail({ ...email, password: e.target.value })} required error={errors.emailPassword} />
          <div className="sm:col-span-2">
            <Button type="submit" variant="outline">
              {t('account.email.change')}
            </Button>
            <p className="mt-2 text-xs text-muted-foreground">{t('account.email.hint')}</p>
          </div>
        </form>
      </Panel>
    </Section>
  );
}

function SecuritySection({ parts }: { parts: Parts }) {
  const me = useMe();
  const qc = useQueryClient();
  const login = useAuthStore((s) => s.login);
  const [pw, setPw] = React.useState({ current: '', password: '' });
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [enrolling, setEnrolling] = React.useState(false);
  const [off, setOff] = React.useState<{ password: string; code: string } | null>(null);
  const [codes, setCodes] = React.useState<string[] | null>(null);
  const [renew, setRenew] = React.useState<string | null>(null);
  if (!me.data) return <Spinner />;
  const tf = me.data.twoFactor;
  const changePassword = async (ev: React.FormEvent) => {
    ev.preventDefault();
    try {
      const a = await account.password(pw.current, pw.password);
      if (a.user) login(transformUser(a.user));
      setPw({ current: '', password: '' });
      setErrors({});
      await qc.invalidateQueries({ queryKey: ['account'] });
      toast.success(t('account.password.changed'));
    } catch (err) {
      setErrors(fieldErrors(err));
    }
  };
  return (
    <Section id="acct-security" title={t('account.security.title')} lead={t('account.security.lead')} parts={parts}>
      <Panel parts={parts}>
        <p className="text-sm font-medium">{t('account.password.title')}</p>
        <form onSubmit={changePassword} className="grid gap-4 sm:grid-cols-2">
          <AccountInput id="as-cur" label={t('account.password.current')} password autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} required error={errors.current} />
          <AccountInput id="as-new" label={t('account.password.new')} password autoComplete="new-password" minLength={8} value={pw.password} onChange={(e) => setPw({ ...pw, password: e.target.value })} required hint={t('account.password.hint')} error={errors.password} />
          <div className="sm:col-span-2">
            <Button type="submit">{t('account.password.change')}</Button>
            <p className="mt-2 text-xs text-muted-foreground">{t('account.password.signsOutOthers')}</p>
          </div>
        </form>
      </Panel>
      {tf.offered && (
        <Panel parts={parts}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className={cn('flex h-10 w-10 items-center justify-center rounded-xl', tf.enabled ? 'bg-success-soft text-success' : 'bg-muted text-muted-foreground')}>
                {tf.enabled ? <ShieldCheck className="h-5 w-5" aria-hidden /> : <ShieldOff className="h-5 w-5" aria-hidden />}
              </span>
              <div>
                <p className="text-sm font-medium">{t('account.twoFactor.title')}</p>
                <p className="text-sm text-muted-foreground">
                  {tf.enabled ? t('account.twoFactor.onLead', { left: String(tf.recoveryLeft) }) : tf.required ? t('account.twoFactor.requiredLead') : t('account.twoFactor.offLead')}
                </p>
              </div>
            </div>
            <span {...part('accountSettings', 'badge', parts, cn('rounded-full px-2.5 py-0.5 text-xs font-semibold', tf.enabled ? 'bg-success-soft text-success' : 'bg-muted text-muted-foreground'))}>
              {tf.enabled ? t('account.twoFactor.on') : t('account.twoFactor.off')}
            </span>
          </div>
          {codes ? (
            <RecoveryCodes codes={codes} onDone={() => setCodes(null)} />
          ) : !tf.enabled ? (
            enrolling ? (
              <TwoFactorEnrol onDone={() => setEnrolling(false)} />
            ) : (
              <Button type="button" className="justify-self-start" onClick={() => setEnrolling(true)}>
                <ShieldCheck className="mr-2 h-4 w-4" aria-hidden /> {t('account.twoFactor.start')}
              </Button>
            )
          ) : (
            <div className="flex flex-wrap gap-2">
              {renew === null ? (
                <Button type="button" variant="outline" onClick={() => setRenew('')}>
                  <KeyRound className="mr-2 h-4 w-4" aria-hidden /> {t('account.twoFactor.newCodes')}
                </Button>
              ) : (
                <form
                  className="flex w-full flex-wrap items-end gap-2"
                  onSubmit={async (ev) => {
                    ev.preventDefault();
                    try {
                      setCodes((await account.recoveryCodes(renew)).recoveryCodes);
                      setRenew(null);
                      await qc.invalidateQueries({ queryKey: ['account'] });
                    } catch (err) {
                      toast.error(errorMessage(err));
                    }
                  }}
                >
                  <div className="min-w-[14rem] flex-1">
                    <AccountInput id="as-renew" label={t('account.password.current')} password autoComplete="current-password" value={renew} onChange={(e) => setRenew(e.target.value)} required />
                  </div>
                  <Button type="submit">{t('account.twoFactor.newCodes')}</Button>
                  <Button type="button" variant="ghost" onClick={() => setRenew(null)}>
                    {t('common.cancel')}
                  </Button>
                </form>
              )}
              {!tf.required &&
                (off === null ? (
                  <Button type="button" variant="outline" className="text-danger" onClick={() => setOff({ password: '', code: '' })}>
                    <ShieldOff className="mr-2 h-4 w-4" aria-hidden /> {t('account.twoFactor.turnOff')}
                  </Button>
                ) : (
                  <form
                    className="grid w-full gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
                    onSubmit={async (ev) => {
                      ev.preventDefault();
                      try {
                        await account.disableTwoFactor(off.password, off.code.replace(/\s/g, ''));
                        setOff(null);
                        await qc.invalidateQueries({ queryKey: ['account'] });
                        toast.success(t('account.twoFactor.turnedOff'));
                      } catch (err) {
                        const f = fieldErrors(err);
                        toast.error(f.code ?? f.password ?? errorMessage(err));
                      }
                    }}
                  >
                    <AccountInput id="as-off-pw" label={t('account.password.current')} password autoComplete="current-password" value={off.password} onChange={(e) => setOff({ ...off, password: e.target.value })} required />
                    <AccountInput id="as-off-code" label={t('account.twoFactor.codeLabel')} inputMode="numeric" autoComplete="one-time-code" value={off.code} onChange={(e) => setOff({ ...off, code: e.target.value })} required />
                    <Button type="submit" variant="destructive">
                      {t('account.twoFactor.turnOff')}
                    </Button>
                  </form>
                ))}
            </div>
          )}
        </Panel>
      )}
    </Section>
  );
}

/** U6: the signed-in devices, shared by `sessions` and the settings' devices section. */
function DeviceList({ variant = 'list', parts, el }: { variant?: string; parts: Parts; el: 'sessions' | 'accountSettings' }) {
  const qc = useQueryClient();
  const login = useAuthStore((s) => s.login);
  const q = useQuery({ queryKey: ['account', 'sessions'], queryFn: () => account.sessions() });
  const end = useMutation({
    mutationFn: (id: string) => account.endSession(id),
    onSuccess: () => {
      toast.success(t('account.devices.ended'));
      return qc.invalidateQueries({ queryKey: ['account', 'sessions'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const others = useMutation({
    mutationFn: () => account.signOutOthers(),
    onSuccess: (a) => {
      if (a.user) login(transformUser(a.user));
      toast.success(t('account.devices.othersEnded'));
      return qc.invalidateQueries({ queryKey: ['account', 'sessions'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  if (q.isLoading) return <Spinner />;
  if (q.error) return <p className="text-sm text-danger">{errorMessage(q.error)}</p>;
  const rows: DeviceSession[] = q.data?.data ?? [];
  const cards = variant === 'cards';
  return (
    <div {...part(el, el === 'sessions' ? 'root' : 'devices', parts, 'grid gap-3')}>
      <ul aria-label={t('account.devices.title')} {...part(el, 'list', parts, cn(cards ? 'grid gap-3 sm:grid-cols-2' : 'divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card'))}>
        {rows.map((r) => {
          const d = deviceOf(r.userAgent);
          const I = d.phone ? Smartphone : Laptop;
          return (
            <li key={r.id} {...part(el, 'device', parts, cn('flex items-center gap-3', cards ? 'rounded-2xl border border-border bg-card p-4' : 'px-4 py-3'), r.current ? 'current' : undefined)}>
              <span className={cn('flex shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground', cards ? 'h-12 w-12' : 'h-10 w-10')}>
                <I className="h-5 w-5" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  {d.name}
                  {r.current && <span className="rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-semibold text-success">{t('account.devices.this')}</span>}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {[r.ip, t('account.devices.seen', { when: timeAgo(r.lastSeenAt) })].filter(Boolean).join(' · ')}
                </span>
              </span>
              {!r.current && (
                <Button type="button" size="sm" variant="ghost" aria-label={t('account.devices.endOne', { name: d.name })} onClick={() => end.mutate(r.id)} disabled={end.isPending}>
                  <LogOut className="h-4 w-4" aria-hidden />
                  <span className={cn(cards ? 'sr-only' : 'ml-1.5 hidden sm:inline')}>{t('account.devices.end')}</span>
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {rows.length > 1 && (
        <Button type="button" variant="outline" className="justify-self-start" onClick={() => others.mutate()} disabled={others.isPending}>
          <LogOut className="mr-2 h-4 w-4" aria-hidden /> {t('account.devices.endOthers')}
        </Button>
      )}
    </div>
  );
}

function PreferencesSection({ parts }: { parts: Parts }) {
  const me = useMe();
  const qc = useQueryClient();
  const { setTheme } = useTheme();
  const zones = React.useMemo(() => {
    try {
      return (Intl as unknown as { supportedValuesOf(k: string): string[] }).supportedValuesOf('timeZone');
    } catch {
      return [SPEC.app.timezone ?? 'UTC'];
    }
  }, []);
  if (!me.data) return <Spinner />;
  const p = me.data.preferences;
  const save = async (patch: Record<string, string | null>) => {
    try {
      await account.update(patch);
      await qc.invalidateQueries({ queryKey: ['account'] });
      toast.success(t('account.saved'));
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
  return (
    <Section id="acct-prefs" title={t('account.prefs.title')} lead={t('account.prefs.lead')} parts={parts}>
      <Panel parts={parts} className="sm:grid-cols-2">
        <div className="grid gap-1.5">
          <label htmlFor="pref-theme" className="text-[13px] font-medium">
            {t('account.prefs.theme')}
          </label>
          <Select
            value={p.theme ?? 'system'}
            onValueChange={(v) => {
              setTheme(v);
              void save({ theme: v });
            }}
          >
            <SelectTrigger id="pref-theme" className="h-11 rounded-xl">
              <Palette className="mr-2 h-4 w-4 text-muted-foreground" aria-hidden />
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(['system', 'light', 'dark'] as const).map((m) => (
                <SelectItem key={m} value={m}>
                  {t(`account.prefs.theme.${m}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="pref-zone" className="text-[13px] font-medium">
            {t('account.prefs.timeZone')}
          </label>
          <Select value={p.timeZone ?? SPEC.app.timezone ?? 'UTC'} onValueChange={(v) => void save({ timeZone: v })}>
            <SelectTrigger id="pref-zone" className="h-11 rounded-xl">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="max-h-72">
              {zones.map((z) => (
                <SelectItem key={z} value={z}>
                  {z.replace(/_/g, ' ')}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">{t('account.prefs.timeZoneHint', { zone: SPEC.app.timezone })}</p>
        </div>
      </Panel>
    </Section>
  );
}

/** The security log: what happened to an account, newest first. */
function EventList({ events, parts, el }: { events: SecurityEvent[]; parts: Parts; el: 'accountSettings' | 'userAdmin' }) {
  if (!events.length) return <p className="text-sm text-muted-foreground">{t('account.activity.empty')}</p>;
  return (
    <ol {...part(el, 'events', parts, 'grid gap-0.5')}>
      {events.map((e) => {
        const I = EVENT_ICON[e.kind] ?? Activity;
        const key = `account.event.${e.kind}` as const;
        const said = t(key as never);
        return (
          <li key={e.id} {...part(el, 'event', parts, 'flex items-start gap-3 rounded-xl px-2 py-2 hover:bg-muted/50')}>
            <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
              <I className="h-4 w-4" aria-hidden />
            </span>
            <span className="min-w-0 flex-1 text-sm">
              <span className="block font-medium">{said === key ? e.kind : said}</span>
              <span className="block text-xs text-muted-foreground">
                <time dateTime={e.at} title={formatDateTime(e.at)}>
                  {timeAgo(e.at)}
                </time>
                {e.by ? ` · ${t('account.activity.by', { name: e.by })}` : ''}
                {e.ip ? ` · ${e.ip}` : ''}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function ActivitySection({ parts }: { parts: Parts }) {
  const q = useQuery({ queryKey: ['account', 'events'], queryFn: () => account.events() });
  return (
    <Section id="acct-activity" title={t('account.activity.title')} lead={t('account.activity.lead')} parts={parts}>
      <Panel parts={parts}>{q.isLoading ? <Spinner /> : <EventList events={q.data?.data ?? []} parts={parts} el="accountSettings" />}</Panel>
    </Section>
  );
}

function DataSection({ parts }: { parts: Parts }) {
  const me = useMe();
  const router = useRouter();
  const logout = useAuthStore((s) => s.logout);
  const [closing, setClosing] = React.useState(false);
  const [password, setPassword] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const exportData = async () => {
    try {
      const data = await account.exportData();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      a.download = `${SPEC.app.name}-my-data.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
  return (
    <Section id="acct-data" title={t('account.data.title')} lead={t('account.data.lead')} parts={parts}>
      <Panel parts={parts}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium">{t('account.data.export')}</p>
            <p className="text-sm text-muted-foreground">{t('account.data.exportLead')}</p>
          </div>
          <Button type="button" variant="outline" onClick={exportData}>
            <Download className="mr-2 h-4 w-4" aria-hidden /> {t('account.data.download')}
          </Button>
        </div>
      </Panel>
      {me.data?.features.deleteAccount && (
        <Panel parts={parts} className="border-danger/30">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-danger">{t('account.data.close')}</p>
              <p className="text-sm text-muted-foreground">{t('account.data.closeLead')}</p>
            </div>
            <Button type="button" variant="outline" className="text-danger" onClick={() => setClosing(true)}>
              <Trash2 className="mr-2 h-4 w-4" aria-hidden /> {t('account.data.close')}
            </Button>
          </div>
          <Dialog open={closing} onOpenChange={setClosing}>
            <DialogContent>
              <DialogTitle>{t('account.data.closeTitle')}</DialogTitle>
              <DialogDescription>{t('account.data.closeWarning')}</DialogDescription>
              <form
                className="grid gap-4"
                onSubmit={async (ev) => {
                  ev.preventDefault();
                  setBusy(true);
                  try {
                    await account.close(password);
                    logout();
                    router.replace('/');
                    toast.success(t('account.data.closed'));
                  } catch (err) {
                    toast.error(fieldErrors(err).password ?? errorMessage(err));
                    setBusy(false);
                  }
                }}
              >
                <AccountInput id="ad-pw" label={t('account.password.current')} password autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="ghost" onClick={() => setClosing(false)}>
                    {t('common.cancel')}
                  </Button>
                  <Button type="submit" variant="destructive" disabled={busy || !password}>
                    {t('account.data.closeConfirm')}
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        </Panel>
      )}
    </Section>
  );
}

const SECTIONS = ['profile', 'security', 'devices', 'preferences', 'activity', 'data'] as const;
type SectionKey = (typeof SECTIONS)[number];

export interface AccountSettingsProps extends ElBase {
  sections?: SectionKey[];
}

export function ElAccountSettings({ variant = 'tabs', studio, parts, className, sections }: AccountSettingsProps) {
  const list = (sections?.length ? sections : SECTIONS).filter((s) => SECTIONS.includes(s));
  const [tab, setTab] = React.useState<SectionKey>(list[0] ?? 'profile');
  const tabRefs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const body = (s: SectionKey) =>
    s === 'profile' ? (
      <ProfileSection parts={parts} />
    ) : s === 'security' ? (
      <SecuritySection parts={parts} />
    ) : s === 'devices' ? (
      <Section id="acct-devices" title={t('account.devices.title')} lead={t('account.devices.lead')} parts={parts}>
        <DeviceList parts={parts} el="accountSettings" />
      </Section>
    ) : s === 'preferences' ? (
      <PreferencesSection parts={parts} />
    ) : s === 'activity' ? (
      <ActivitySection parts={parts} />
    ) : (
      <DataSection parts={parts} />
    );
  if (variant === 'stacked') {
    return (
      <div {...part('accountSettings', 'root', parts, cn('mx-auto grid w-full max-w-3xl gap-10', className))} data-studio={studio}>
        {list.map((s) => (
          <React.Fragment key={s}>{body(s)}</React.Fragment>
        ))}
      </div>
    );
  }
  const move = (i: number) => {
    const n = (i + list.length) % list.length;
    setTab(list[n]);
    tabRefs.current[n]?.focus();
  };
  return (
    <div {...part('accountSettings', 'root', parts, cn('grid gap-6 md:grid-cols-[13rem_minmax(0,1fr)] md:gap-10', className))} data-studio={studio}>
      <div role="tablist" aria-orientation="vertical" aria-label={t('account.settings.title')} {...part('accountSettings', 'tabs', parts, 'flex gap-1 overflow-x-auto md:flex-col md:overflow-visible')}>
        {list.map((s, i) => (
          <button
            key={s}
            ref={(el) => {
              tabRefs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`acct-tab-${s}`}
            aria-selected={tab === s}
            aria-controls={`acct-panel-${s}`}
            tabIndex={tab === s ? 0 : -1}
            onClick={() => setTab(s)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' || e.key === 'ArrowRight') (e.preventDefault(), move(i + 1));
              else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') (e.preventDefault(), move(i - 1));
              else if (e.key === 'Home') (e.preventDefault(), move(0));
              else if (e.key === 'End') (e.preventDefault(), move(list.length - 1));
            }}
            {...part(
              'accountSettings',
              'tab',
              parts,
              cn(
                'relative shrink-0 rounded-xl px-3.5 py-2 text-left text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                // the chosen tab reads as chosen in every look: a raised surface and a bar in the accent beside it
                tab === s
                  ? 'bg-card text-foreground shadow-sm ring-1 ring-border before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:bg-primary max-md:before:hidden'
                  : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground',
              ),
              tab === s ? 'active' : undefined,
            )}
          >
            {t(`account.tab.${s}`)}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`acct-panel-${tab}`} aria-labelledby={`acct-tab-${tab}`} {...part('accountSettings', 'body', parts, 'min-w-0')}>
        {body(tab)}
      </div>
    </div>
  );
}

export function ElSessions({ variant = 'list', studio, parts, className }: ElBase) {
  return (
    <div data-studio={studio} className={className}>
      <DeviceList variant={variant} parts={parts} el="sessions" />
    </div>
  );
}

// ── userAdmin (A9) ──────────────────────────────────────────────────────────────

function UserBadges({ u }: { u: AdminUser }) {
  return (
    <span className="flex flex-wrap gap-1">
      {!u.isActive && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">{t('account.users.inactive')}</span>}
      {u.isActive && !u.verified && <span className="rounded-full bg-warning-soft px-2 py-0.5 text-[11px] font-semibold text-warning">{t('account.users.unconfirmed')}</span>}
      {u.twoFactor && (
        <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-semibold text-success">
          <ShieldCheck className="h-3 w-3" aria-hidden /> {t('account.users.twoFactor')}
        </span>
      )}
    </span>
  );
}

export function ElUserAdmin({ variant = 'table', studio, parts, className }: ElBase) {
  const qc = useQueryClient();
  const router = useRouter();
  const login = useAuthStore((s) => s.login);
  const me = useAuthStore((s) => s.user);
  const [q, setQ] = React.useState('');
  const [role, setRole] = React.useState('');
  const [status, setStatus] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [inviting, setInviting] = React.useState(false);
  const [invite, setInvite] = React.useState({ email: '', role: '', firstName: '' });
  const [inviteErrors, setInviteErrors] = React.useState<Record<string, string>>({});
  const [log, setLog] = React.useState<AdminUser | null>(null);
  const users = useQuery({ queryKey: ['admin', 'users', q, role, status, page], queryFn: () => account.users({ q, role, active: status, page, limit: 25 }), placeholderData: (p) => p });
  const invites = useQuery({ queryKey: ['admin', 'invites'], queryFn: () => account.invites() });
  const events = useQuery({ queryKey: ['admin', 'events', log?.id], queryFn: () => account.userEvents(log!.id), enabled: !!log });
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin'] });
  const act = async (fn: () => Promise<unknown>, done: string) => {
    try {
      await fn();
      toast.success(done);
      await refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
  const viewAs = async (u: AdminUser) => {
    try {
      const r = await account.viewAs(u.id);
      const them = transformUser(r.user);
      login(them);
      await qc.invalidateQueries();
      router.replace(landingFor(them.roles));
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
  const data = users.data;
  const rows = data?.data ?? [];
  const pages = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;
  const cards = variant === 'cards';
  const actions = (u: AdminUser) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" size="icon" variant="ghost" aria-label={t('account.users.actionsFor', { name: `${u.firstName} ${u.lastName}`.trim() || u.email })}>
          <MoreHorizontal className="h-4 w-4" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {u.isActive && u.id !== me?.id && !SPEC.account?.admin.includes(u.role) && (
          <DropdownMenuItem onSelect={() => viewAs(u)}>
            <Eye className="mr-2 h-4 w-4" aria-hidden /> {t('account.users.viewAs')}
          </DropdownMenuItem>
        )}
        {u.isActive && SPEC.account?.reset && (
          <DropdownMenuItem onSelect={() => act(() => account.resetUser(u.id), t('account.users.resetSent', { email: u.email }))}>
            <KeyRound className="mr-2 h-4 w-4" aria-hidden /> {t('account.users.sendReset')}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={() => act(() => account.signOutUser(u.id), t('account.users.signedOut'))}>
          <LogOut className="mr-2 h-4 w-4" aria-hidden /> {t('account.users.signOut')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setLog(u)}>
          <Activity className="mr-2 h-4 w-4" aria-hidden /> {t('account.users.activity')}
        </DropdownMenuItem>
        {u.id !== me?.id && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem className={u.isActive ? 'text-danger' : undefined} onSelect={() => act(() => account.updateUser(u.id, { isActive: !u.isActive }), u.isActive ? t('account.users.deactivated') : t('account.users.reactivated'))}>
              {u.isActive ? <Ban className="mr-2 h-4 w-4" aria-hidden /> : <CheckCircle2 className="mr-2 h-4 w-4" aria-hidden />}
              {u.isActive ? t('account.users.deactivate') : t('account.users.reactivate')}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
  const roleCell = (u: AdminUser) =>
    u.canChangeRole && u.id !== me?.id && data ? (
      <Select value={u.role} onValueChange={(v) => act(() => account.updateUser(u.id, { role: v }), t('account.users.roleChanged'))}>
        <SelectTrigger className="h-8 w-[10rem] rounded-lg text-xs" aria-label={t('account.users.roleOf', { name: u.email })}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {data.roles.map((r) => (
            <SelectItem key={r.value} value={r.value}>
              {r.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    ) : (
      <span className="text-sm">{u.roleLabel}</span>
    );
  return (
    <div {...part('userAdmin', 'root', parts, cn('grid gap-5', className))} data-studio={studio}>
      <div {...part('userAdmin', 'toolbar', parts, 'flex flex-wrap items-center gap-2')}>
        <label className="relative min-w-[14rem] flex-1">
          <span className="sr-only">{t('account.users.search')}</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            type="search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder={t('account.users.search')}
            className="h-10 w-full rounded-xl border border-input bg-background pl-9 pr-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </label>
        <Select value={role || 'all'} onValueChange={(v) => (setRole(v === 'all' ? '' : v), setPage(1))}>
          <SelectTrigger className="h-10 w-[10rem] rounded-xl" aria-label={t('account.users.filterRole')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('account.users.allRoles')}</SelectItem>
            {(data?.roles ?? []).map((r) => (
              <SelectItem key={r.value} value={r.value}>
                {r.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={status || 'all'} onValueChange={(v) => (setStatus(v === 'all' ? '' : v), setPage(1))}>
          <SelectTrigger className="h-10 w-[9rem] rounded-xl" aria-label={t('account.users.filterStatus')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('account.users.anyStatus')}</SelectItem>
            <SelectItem value="true">{t('account.users.active')}</SelectItem>
            <SelectItem value="false">{t('account.users.inactive')}</SelectItem>
          </SelectContent>
        </Select>
        {(data?.inviteRoles.length ?? 0) > 0 && (
          <Button type="button" onClick={() => setInviting(true)} className="ml-auto">
            <UserPlus className="mr-2 h-4 w-4" aria-hidden /> {t('account.users.invite')}
          </Button>
        )}
      </div>

      {users.isLoading ? (
        <Spinner />
      ) : !rows.length ? (
        <p className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">{t('account.users.none')}</p>
      ) : cards ? (
        <ul {...part('userAdmin', 'list', parts, 'grid gap-3 sm:grid-cols-2 xl:grid-cols-3')}>
          {rows.map((u) => (
            <li key={u.id} {...part('userAdmin', 'card', parts, cn('grid gap-3 rounded-2xl border border-border bg-card p-4', !u.isActive && 'opacity-70'))}>
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-semibold text-primary">{initials(`${u.firstName} ${u.lastName}`)}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{`${u.firstName} ${u.lastName}`.trim()}</span>
                  <span className="block truncate text-xs text-muted-foreground">{u.email}</span>
                </span>
                {actions(u)}
              </div>
              <UserBadges u={u} />
              <div className="flex items-center justify-between gap-2">
                {roleCell(u)}
                <span className="text-xs text-muted-foreground">{u.lastSeenAt ? t('account.devices.seen', { when: timeAgo(u.lastSeenAt) }) : t('account.users.never')}</span>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div {...part('userAdmin', 'table', parts, 'relative overflow-x-auto rounded-2xl border border-border bg-card')}>
          <table className="w-full min-w-[42rem] text-sm">
            <thead className="border-b border-border bg-muted/40 text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-medium">
                  {t('account.users.person')}
                </th>
                <th scope="col" className="px-4 py-2.5 font-medium">
                  {t('account.users.role')}
                </th>
                <th scope="col" className="px-4 py-2.5 font-medium">
                  {t('account.users.status')}
                </th>
                <th scope="col" className="px-4 py-2.5 font-medium">
                  {t('account.users.lastSeen')}
                </th>
                <th scope="col" className="w-12 px-2 py-2.5">
                  <span className="sr-only">{t('account.users.actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((u) => (
                <tr key={u.id} {...part('userAdmin', 'row', parts, cn(!u.isActive && 'text-muted-foreground'))}>
                  <td className="px-4 py-3">
                    <span className="flex items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary">{initials(`${u.firstName} ${u.lastName}`)}</span>
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-foreground">{`${u.firstName} ${u.lastName}`.trim()}</span>
                        <span className="block truncate text-xs text-muted-foreground">{u.email}</span>
                      </span>
                    </span>
                  </td>
                  <td className="px-4 py-3">{roleCell(u)}</td>
                  <td className="px-4 py-3">
                    <span className="flex flex-wrap items-center gap-1.5">
                      {u.isActive && <span className="text-xs text-muted-foreground">{t('account.users.active')}</span>}
                      <UserBadges u={u} />
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">{u.lastSeenAt ? timeAgo(u.lastSeenAt) : t('account.users.never')}</td>
                  <td className="px-2 py-3 text-right">{actions(u)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pages > 1 && (
        <nav aria-label={t('account.users.pages')} className="flex items-center justify-end gap-2 text-sm">
          <Button type="button" size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            {t('common.previous')}
          </Button>
          <span className="tabular-nums text-muted-foreground">
            {page} / {pages}
          </span>
          <Button type="button" size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>
            {t('common.next')}
          </Button>
        </nav>
      )}

      {(invites.data?.data.length ?? 0) > 0 && (
        <section aria-labelledby="ua-invites" {...part('userAdmin', 'invites', parts, 'grid gap-2')}>
          <h3 id="ua-invites" className="text-sm font-semibold">
            {t('account.users.pending')}
          </h3>
          <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
            {invites.data!.data.map((i) => (
              <li key={i.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <Mail className="h-4 w-4 text-muted-foreground" aria-hidden />
                <span className="min-w-0 flex-1 truncate">{i.email}</span>
                <span className="text-xs text-muted-foreground">{i.roleLabel}</span>
                <Button type="button" size="sm" variant="ghost" aria-label={t('account.users.revokeFor', { email: i.email })} onClick={() => act(() => account.revokeInvite(i.id), t('account.users.revoked'))}>
                  <X className="h-4 w-4" aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Dialog open={inviting} onOpenChange={setInviting}>
        <DialogContent>
          <DialogTitle>{t('account.users.inviteTitle')}</DialogTitle>
          <DialogDescription>{t('account.users.inviteLead')}</DialogDescription>
          <form
            className="grid gap-4"
            onSubmit={async (ev) => {
              ev.preventDefault();
              try {
                await account.invite({ email: invite.email, role: invite.role || data!.inviteRoles[0].value, firstName: invite.firstName || undefined });
                toast.success(t('account.users.invited', { email: invite.email }));
                setInvite({ email: '', role: '', firstName: '' });
                setInviteErrors({});
                setInviting(false);
                await refresh();
              } catch (err) {
                const f = fieldErrors(err);
                setInviteErrors(Object.keys(f).length ? f : { email: errorMessage(err) });
              }
            }}
          >
            <AccountInput id="ui-email" label={t('auth.email')} icon={Mail} type="email" value={invite.email} onChange={(e) => setInvite({ ...invite, email: e.target.value })} required error={inviteErrors.email} />
            <AccountInput id="ui-first" label={t('account.profile.firstName')} icon={UserRound} value={invite.firstName} onChange={(e) => setInvite({ ...invite, firstName: e.target.value })} />
            <div className="grid gap-1.5">
              <label htmlFor="ui-role" className="text-[13px] font-medium">
                {t('account.users.role')}
              </label>
              <Select value={invite.role || data?.inviteRoles[0]?.value} onValueChange={(v) => setInvite({ ...invite, role: v })}>
                <SelectTrigger id="ui-role" className="h-11 rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(data?.inviteRoles ?? []).map((r) => (
                    <SelectItem key={r.value} value={r.value}>
                      {r.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {inviteErrors.role && <p className="text-xs text-danger">{inviteErrors.role}</p>}
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setInviting(false)}>
                {t('common.cancel')}
              </Button>
              <Button type="submit">{t('account.users.sendInvite')}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!log} onOpenChange={(o) => !o && setLog(null)}>
        <DialogContent className="max-h-[80vh] overflow-y-auto">
          <DialogTitle>{t('account.users.activityOf', { name: log ? `${log.firstName} ${log.lastName}`.trim() || log.email : '' })}</DialogTitle>
          <DialogDescription>{log?.email}</DialogDescription>
          {events.isLoading ? <Spinner /> : <EventList events={events.data?.data ?? []} parts={parts} el="userAdmin" />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
