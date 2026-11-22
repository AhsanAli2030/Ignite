'use client';

/**
 * Kit elements for workspaces (`backend.tenancy`):
 *
 *   `workspaceSwitcher` (A1): which workspace the session works in, and the way to another (or a new one). `menu` is a
 *     button that opens the list; `rail` is a column of workspace tiles (the active one ringed), for a side bar.
 *   `members` (A1, U3, A11, KH3): who belongs to the active workspace and in what role; invitations (with the plan's
 *     seats); changing a role or a custom role; removing someone or leaving; and, for owners, the workspace's own
 *     roles (a built-in role less some abilities). `table` is rows; `cards` tiles.
 */
import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Check, ChevronsUpDown, Crown, LogOut, Mail, Plus, Settings2, ShieldPlus, Trash2, UserPlus, Users, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAuthStore } from '@/lib/stores';
import { cn } from '@/lib/utils';
import { AccountInput, useSwitchWorkspace } from './account';
import { errorCode, errorMessage, fieldErrors, workspaces, type MyWorkspace, type WorkspaceMembers } from './api';
import { initials, part, type ElBase } from './el-kit';
import { timeAgo } from './format';
import { SPEC } from './spec';
import { t } from './text';
import { Spinner } from './ui';
import { useWorkspace } from './workspace-state';

type Parts = Record<string, string> | undefined;

/** A workspace's tile: its initials on a colour of its own (the same every time, from its id). */
function Tile({ w, size = 'md', active }: { w: { id: string; name: string }; size?: 'sm' | 'md'; active?: boolean }) {
  const hue = [...w.id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  return (
    <span
      aria-hidden
      style={{ background: `oklch(0.92 0.05 ${hue})`, color: `oklch(0.38 0.1 ${hue})` }}
      className={cn('flex shrink-0 items-center justify-center rounded-lg font-semibold', size === 'sm' ? 'h-7 w-7 text-[11px]' : 'h-10 w-10 text-sm', active && 'ring-2 ring-primary ring-offset-2 ring-offset-background')}
    >
      {initials(w.name)}
    </span>
  );
}

function useMine() {
  const id = useAuthStore((s) => s.user?.id);
  return useQuery({ queryKey: ['workspace', 'mine', id], queryFn: () => workspaces.mine(), enabled: !!id });
}

function NewWorkspace({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const [name, setName] = React.useState('');
  const [problem, setProblem] = React.useState<string>();
  const switchTo = useSwitchWorkspace();
  const qc = useQueryClient();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>{t('workspace.new.title')}</DialogTitle>
        <DialogDescription>{t('workspace.new.lead')}</DialogDescription>
        <form
          className="grid gap-4"
          onSubmit={async (ev) => {
            ev.preventDefault();
            try {
              const w = await workspaces.create(name);
              await qc.invalidateQueries({ queryKey: ['workspace'] });
              onOpenChange(false);
              setName('');
              toast.success(t('workspace.new.done', { name: w.name }));
              await switchTo(w.id);
            } catch (err) {
              setProblem(fieldErrors(err).name ?? errorMessage(err));
            }
          }}
        >
          <AccountInput id="ws-new" label={t('workspace.new.name')} autoComplete="organization" value={name} onChange={(e) => setName(e.target.value)} required error={problem} autoFocus />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit">{t('workspace.new.create')}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export interface WorkspaceSwitcherProps extends ElBase {
  /** the page with the workspace's members and settings */
  settings?: string;
}

/** The switcher outside a view (the console shell puts it under the brand in a workspace app). */
export function WorkspaceSwitcher(props: Omit<WorkspaceSwitcherProps, 'v'>) {
  return <ElWorkspaceSwitcher {...(props as WorkspaceSwitcherProps)} />;
}

export function ElWorkspaceSwitcher({ variant = 'menu', studio, parts, className, settings }: WorkspaceSwitcherProps) {
  const mine = useMine();
  const switchTo = useSwitchWorkspace();
  const active = useWorkspace((s) => s.id);
  const [creating, setCreating] = React.useState(false);
  const list: MyWorkspace[] = mine.data?.data ?? [];
  const current = list.find((w) => w.id === active) ?? list.find((w) => w.current) ?? list[0];
  const go = async (id: string) => {
    if (id === current?.id) return;
    try {
      await switchTo(id);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
  if (mine.isLoading) return <span {...part('workspaceSwitcher', 'root', parts, cn('inline-block h-10 w-40 animate-pulse rounded-xl bg-muted', className), 'loading')} data-studio={studio} />;
  if (variant === 'rail') {
    return (
      <nav aria-label={t('workspace.switcher.label')} {...part('workspaceSwitcher', 'root', parts, cn('flex flex-col items-center gap-2.5', className))} data-studio={studio}>
        <ul {...part('workspaceSwitcher', 'list', parts, 'flex flex-col items-center gap-2.5')}>
          {list.map((w) => (
            <li key={w.id}>
              <button
                type="button"
                title={`${w.name} · ${w.roleLabel}`}
                aria-label={t('workspace.switcher.to', { name: w.name, role: w.roleLabel })}
                aria-current={w.id === current?.id ? 'true' : undefined}
                onClick={() => go(w.id)}
                {...part('workspaceSwitcher', 'item', parts, 'rounded-lg outline-none transition-transform hover:scale-105 focus-visible:ring-2 focus-visible:ring-ring motion-reduce:hover:scale-100', w.id === current?.id ? 'active' : undefined)}
              >
                <Tile w={w} active={w.id === current?.id} />
              </button>
            </li>
          ))}
        </ul>
        {mine.data?.canCreate && (
          <button
            type="button"
            aria-label={t('workspace.new.title')}
            title={t('workspace.new.title')}
            onClick={() => setCreating(true)}
            {...part('workspaceSwitcher', 'add', parts, 'flex h-10 w-10 items-center justify-center rounded-lg border border-dashed border-border text-muted-foreground outline-none hover:border-primary hover:text-primary focus-visible:ring-2 focus-visible:ring-ring')}
          >
            <Plus className="h-4 w-4" aria-hidden />
          </button>
        )}
        <NewWorkspace open={creating} onOpenChange={setCreating} />
      </nav>
    );
  }
  return (
    <div {...part('workspaceSwitcher', 'root', parts, cn('min-w-0', className))} data-studio={studio}>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={current ? t('workspace.switcher.current', { name: current.name, role: current.roleLabel }) : t('workspace.switcher.label')}
            {...part('workspaceSwitcher', 'trigger', parts, 'flex w-full min-w-0 items-center gap-2.5 rounded-xl border border-border bg-card px-2.5 py-1.5 text-left outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring')}
          >
            {current ? <Tile w={current} size="sm" /> : <Users className="h-5 w-5 text-muted-foreground" aria-hidden />}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{current?.name ?? t('workspace.switcher.none')}</span>
              {current && <span className="block truncate text-[11px] text-muted-foreground">{current.roleLabel}</span>}
            </span>
            <ChevronsUpDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-64">
          <DropdownMenuLabel>{t('workspace.switcher.label')}</DropdownMenuLabel>
          {list.map((w) => (
            <DropdownMenuItem key={w.id} onSelect={() => go(w.id)} className="gap-2.5">
              <Tile w={w} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{w.name}</span>
                <span className="block truncate text-[11px] text-muted-foreground">
                  {w.roleLabel}
                  {w.plan ? ` · ${w.plan}` : ''}
                </span>
              </span>
              {w.id === current?.id && <Check className="h-4 w-4 text-primary" aria-label={t('workspace.switcher.active')} />}
            </DropdownMenuItem>
          ))}
          {(mine.data?.canCreate || settings) && <DropdownMenuSeparator />}
          {settings && (
            <DropdownMenuItem asChild>
              <a href={settings}>
                <Settings2 className="mr-2 h-4 w-4" aria-hidden /> {t('workspace.switcher.settings')}
              </a>
            </DropdownMenuItem>
          )}
          {mine.data?.canCreate && (
            <DropdownMenuItem onSelect={() => setCreating(true)}>
              <Plus className="mr-2 h-4 w-4" aria-hidden /> {t('workspace.new.title')}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <NewWorkspace open={creating} onOpenChange={setCreating} />
    </div>
  );
}

// ── members ─────────────────────────────────────────────────────────────────────

function Seats({ seats, parts }: { seats: WorkspaceMembers['seats']; parts: Parts }) {
  if (seats.limit === null) return null;
  const pct = Math.min(100, Math.round((seats.used / seats.limit) * 100));
  const full = seats.used >= seats.limit;
  return (
    <div {...part('members', 'seats', parts, 'grid gap-1.5')}>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium">{seats.plan ? t('workspace.members.plan', { plan: seats.plan }) : t('workspace.members.seats')}</span>
        <span className={cn('tabular-nums', full ? 'font-semibold text-warning' : 'text-muted-foreground')}>{t('workspace.members.seatsUsed', { used: String(seats.used), limit: String(seats.limit) })}</span>
      </div>
      <div role="meter" aria-valuemin={0} aria-valuemax={seats.limit} aria-valuenow={seats.used} aria-label={t('workspace.members.seats')} className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div className={cn('h-full rounded-full transition-[width]', full ? 'bg-warning' : 'bg-primary')} style={{ width: `${pct}%` }} />
      </div>
      {full && <p className="text-xs text-muted-foreground">{t('workspace.members.full')}</p>}
    </div>
  );
}

function RolesEditor({ ws, parts }: { ws: string; parts: Parts }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['workspace', 'roles', ws], queryFn: () => workspaces.roles(ws) });
  const [draft, setDraft] = React.useState<{ id?: string; name: string; base: string; allowed: Set<string> } | null>(null);
  if (q.isLoading) return <Spinner />;
  if (!q.data) return null;
  const bases = q.data.bases;
  const abilities = (base: string) => bases.find((b) => b.value === base)?.abilities ?? [];
  const startNew = () => {
    const base = bases[bases.length > 1 ? 1 : 0]?.value ?? '';
    setDraft({ name: '', base, allowed: new Set(abilities(base).map((a) => a.ability)) });
  };
  const save = async () => {
    if (!draft) return;
    const deny = abilities(draft.base)
      .map((a) => a.ability)
      .filter((a) => !draft.allowed.has(a));
    try {
      if (draft.id) await workspaces.editRole(ws, draft.id, { name: draft.name, base: draft.base, deny });
      else await workspaces.addRole(ws, { name: draft.name, base: draft.base, deny });
      toast.success(t('workspace.roles.saved'));
      setDraft(null);
      await qc.invalidateQueries({ queryKey: ['workspace'] });
    } catch (err) {
      toast.error(fieldErrors(err).name ?? errorMessage(err));
    }
  };
  const byEntity = (base: string) => {
    const m = new Map<string, { ability: string; verb: string }[]>();
    for (const a of abilities(base)) m.set(a.entity, [...(m.get(a.entity) ?? []), a]);
    return [...m];
  };
  return (
    <section aria-labelledby="ws-roles" {...part('members', 'roles', parts, 'grid gap-3')}>
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 id="ws-roles" className="text-sm font-semibold">
            {t('workspace.roles.title')}
          </h3>
          <p className="text-xs text-muted-foreground">{t('workspace.roles.lead')}</p>
        </div>
        {!draft && (
          <Button type="button" size="sm" variant="outline" onClick={startNew}>
            <ShieldPlus className="mr-1.5 h-4 w-4" aria-hidden /> {t('workspace.roles.new')}
          </Button>
        )}
      </div>
      {q.data.data.length > 0 && !draft && (
        <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
          {q.data.data.map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{r.name}</span>
                <span className="block text-xs text-muted-foreground">
                  {t('workspace.roles.summary', { base: bases.find((b) => b.value === r.base)?.label ?? r.base, n: String(r.deny.length) })}
                </span>
              </span>
              <Button type="button" size="sm" variant="ghost" onClick={() => setDraft({ id: r.id, name: r.name, base: r.base, allowed: new Set(abilities(r.base).map((a) => a.ability).filter((a) => !r.deny.includes(a))) })}>
                {t('workspace.roles.edit')}
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label={t('workspace.roles.remove', { name: r.name })}
                onClick={async () => {
                  try {
                    await workspaces.removeRole(ws, r.id);
                    await qc.invalidateQueries({ queryKey: ['workspace'] });
                  } catch (err) {
                    toast.error(errorMessage(err));
                  }
                }}
              >
                <Trash2 className="h-4 w-4" aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {draft && (
        <div className="grid gap-4 rounded-2xl border border-border bg-card p-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <AccountInput id="wr-name" label={t('workspace.roles.name')} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} required autoFocus />
            <div className="grid gap-1.5">
              <label htmlFor="wr-base" className="text-[13px] font-medium">
                {t('workspace.roles.base')}
              </label>
              <Select value={draft.base} onValueChange={(v) => setDraft({ ...draft, base: v, allowed: new Set(abilities(v).map((a) => a.ability)) })}>
                <SelectTrigger id="wr-base" className="h-11 rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {bases.map((b) => (
                    <SelectItem key={b.value} value={b.value}>
                      {b.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-[13px] font-medium">{t('workspace.roles.abilities')}</legend>
            {byEntity(draft.base).map(([entity, list]) => (
              <div key={entity} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl bg-muted/40 px-3 py-2">
                <span className="w-32 shrink-0 text-sm font-medium">{SPEC.labels.entities[entity]?.plural ?? entity}</span>
                {list.map((a) => (
                  <label key={a.ability} className="inline-flex items-center gap-1.5 text-sm">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-[var(--primary)]"
                      checked={draft.allowed.has(a.ability)}
                      onChange={(e) => {
                        const next = new Set(draft.allowed);
                        if (e.target.checked) next.add(a.ability);
                        else next.delete(a.ability);
                        setDraft({ ...draft, allowed: next });
                      }}
                    />
                    {t(`workspace.ability.${a.verb}` as never)}
                  </label>
                ))}
              </div>
            ))}
          </fieldset>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setDraft(null)}>
              {t('common.cancel')}
            </Button>
            <Button type="button" onClick={save} disabled={!draft.name.trim()}>
              {t('workspace.roles.save')}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

export function ElMembers({ variant = 'table', studio, parts, className }: ElBase) {
  const qc = useQueryClient();
  const ws = useWorkspace((s) => s.id);
  const switchTo = useSwitchWorkspace();
  const q = useQuery({ queryKey: ['workspace', 'members', ws], queryFn: () => workspaces.members(ws!), enabled: !!ws });
  const [invite, setInvite] = React.useState({ email: '', role: '' });
  const [inviteError, setInviteError] = React.useState<string>();
  const [leaving, setLeaving] = React.useState<{ userId: string; name: string; self: boolean } | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ['workspace'] });
  const act = async (fn: () => Promise<unknown>, done: string) => {
    try {
      await fn();
      toast.success(done);
      await refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
  if (!ws || q.isLoading) return <Spinner />;
  if (q.error) return <p className="text-sm text-danger">{errorMessage(q.error)}</p>;
  const m = q.data!;
  const manage = m.you.manage;
  const owner = SPEC.tenancy?.roles[0]?.name;
  const cards = variant === 'cards';
  const roleControl = (x: WorkspaceMembers['data'][number]) => {
    const canChange = manage && !x.you && (x.role !== owner || m.you.owner);
    if (!canChange) return <span {...part('members', 'role', parts, 'inline-flex items-center gap-1 text-sm')}>{x.role === owner && <Crown className="h-3.5 w-3.5 text-warning" aria-hidden />}{x.customRole ?? x.roleLabel}</span>;
    const value = x.customRoleId ? `custom:${x.customRoleId}` : x.role;
    return (
      <Select
        value={value}
        onValueChange={(v) =>
          act(() => workspaces.changeMember(ws, x.userId, v.startsWith('custom:') ? { customRoleId: v.slice(7) } : { role: v }), t('workspace.members.roleChanged', { name: x.name }))
        }
      >
        <SelectTrigger className="h-8 w-[11rem] rounded-lg text-xs" aria-label={t('workspace.members.roleOf', { name: x.name })}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {m.roles
            .filter((r) => r.value !== owner || m.you.owner)
            .map((r) => (
              <SelectItem key={r.value} value={r.value}>
                {r.label}
              </SelectItem>
            ))}
          {m.customRoles.map((c) => (
            <SelectItem key={c.value} value={`custom:${c.value}`}>
              {c.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  };
  const remove = (x: WorkspaceMembers['data'][number]) =>
    (manage && !x.you && (x.role !== owner || m.you.owner)) || x.you ? (
      <Button type="button" size="sm" variant="ghost" className={cn(!x.you && 'text-danger')} onClick={() => setLeaving({ userId: x.userId, name: x.name, self: x.you })} aria-label={x.you ? t('workspace.members.leave') : t('workspace.members.removeOne', { name: x.name })}>
        {x.you ? <LogOut className="h-4 w-4" aria-hidden /> : <Trash2 className="h-4 w-4" aria-hidden />}
        <span className={cn(cards ? 'sr-only' : 'ml-1.5 hidden sm:inline')}>{x.you ? t('workspace.members.leave') : t('workspace.members.remove')}</span>
      </Button>
    ) : null;
  return (
    <div {...part('members', 'root', parts, cn('grid gap-6', className))} data-studio={studio}>
      {(manage || m.seats.limit !== null) && (
        <div {...part('members', 'header', parts, 'grid gap-4 rounded-2xl border border-border bg-card p-5')}>
          <Seats seats={m.seats} parts={parts} />
          {manage && (
            <form
              className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_11rem_auto] sm:items-start"
              onSubmit={async (ev) => {
                ev.preventDefault();
                try {
                  await workspaces.invite(ws, { email: invite.email, role: invite.role || m.roles[m.roles.length > 2 ? 2 : m.roles.length - 1].value });
                  toast.success(t('workspace.members.invited', { email: invite.email }));
                  setInvite({ email: '', role: invite.role });
                  setInviteError(undefined);
                  await refresh();
                } catch (err) {
                  setInviteError(errorCode(err) === 'PLAN_LIMIT' ? errorMessage(err) : (fieldErrors(err).email ?? fieldErrors(err).role ?? errorMessage(err)));
                }
              }}
            >
              <AccountInput id="wm-email" label={t('workspace.members.inviteEmail')} icon={Mail} type="email" value={invite.email} onChange={(e) => setInvite({ ...invite, email: e.target.value })} required error={inviteError} />
              <div className="grid gap-1.5">
                <label htmlFor="wm-role" className="text-[13px] font-medium">
                  {t('workspace.members.role')}
                </label>
                <Select value={invite.role || m.roles[m.roles.length > 2 ? 2 : m.roles.length - 1].value} onValueChange={(v) => setInvite({ ...invite, role: v })}>
                  <SelectTrigger id="wm-role" className="h-11 rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {m.roles
                      .filter((r) => r.value !== owner || m.you.owner)
                      .map((r) => (
                        <SelectItem key={r.value} value={r.value}>
                          {r.label}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
              <Button type="submit" className="h-11 sm:mt-[1.6rem]">
                <UserPlus className="mr-2 h-4 w-4" aria-hidden /> {t('workspace.members.invite')}
              </Button>
            </form>
          )}
        </div>
      )}

      {m.invites.length > 0 && (
        <section aria-labelledby="wm-pending" {...part('members', 'invites', parts, 'grid gap-2')}>
          <h3 id="wm-pending" className="text-sm font-semibold">
            {t('workspace.members.pending')}
          </h3>
          <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
            {m.invites.map((i) => (
              <li key={i.id} {...part('members', 'invite', parts, 'flex items-center gap-3 px-4 py-2.5 text-sm')}>
                <Mail className="h-4 w-4 text-muted-foreground" aria-hidden />
                <span className="min-w-0 flex-1 truncate">{i.email}</span>
                <span className="text-xs text-muted-foreground">{i.roleLabel}</span>
                <span className="hidden text-xs text-muted-foreground sm:inline">{t('workspace.members.sent', { when: timeAgo(i.createdAt) })}</span>
                <Button type="button" size="icon" variant="ghost" aria-label={t('workspace.members.revoke', { email: i.email })} onClick={() => act(() => workspaces.revokeInvite(ws, i.id), t('workspace.members.revoked'))}>
                  <X className="h-4 w-4" aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="wm-list" className="grid gap-2">
        <h3 id="wm-list" className="text-sm font-semibold">
          {t('workspace.members.title', { n: String(m.data.length) })}
        </h3>
        <ul {...part('members', 'list', parts, cn(cards ? 'grid gap-3 sm:grid-cols-2 xl:grid-cols-3' : 'divide-y divide-border rounded-2xl border border-border bg-card'))}>
          {m.data.map((x) => (
            <li key={x.userId} {...part('members', 'member', parts, cn(cards ? 'grid gap-3 rounded-2xl border border-border bg-card p-4' : 'flex flex-wrap items-center gap-3 px-4 py-3'), x.you ? 'you' : undefined)}>
              <span className="flex min-w-0 flex-1 items-center gap-3">
                <span className={cn('flex shrink-0 items-center justify-center rounded-full bg-primary-soft font-semibold text-primary', cards ? 'h-11 w-11 text-sm' : 'h-9 w-9 text-xs')}>{initials(x.name || x.email || '?')}</span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">
                    {x.name || x.email}
                    {x.you && <span className="ml-1.5 text-xs font-normal text-muted-foreground">{t('workspace.members.you')}</span>}
                  </span>
                  {x.email && <span className="block truncate text-xs text-muted-foreground">{x.email}</span>}
                </span>
              </span>
              <span className={cn('flex items-center gap-1', cards && 'justify-between')}>
                {roleControl(x)}
                {remove(x)}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {SPEC.tenancy?.customRoles && m.you.owner && <RolesEditor ws={ws} parts={parts} />}

      <Dialog open={!!leaving} onOpenChange={(o) => !o && setLeaving(null)}>
        <DialogContent>
          <DialogTitle>{leaving?.self ? t('workspace.members.leaveTitle') : t('workspace.members.removeTitle', { name: leaving?.name ?? '' })}</DialogTitle>
          <DialogDescription>{leaving?.self ? t('workspace.members.leaveLead') : t('workspace.members.removeLead')}</DialogDescription>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setLeaving(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={async () => {
                const l = leaving!;
                setLeaving(null);
                try {
                  await workspaces.removeMember(ws, l.userId);
                  if (l.self) {
                    const next = (await workspaces.mine()).data[0];
                    if (next) await switchTo(next.id);
                    else window.location.href = '/';
                  } else {
                    toast.success(t('workspace.members.removed', { name: l.name }));
                    await refresh();
                  }
                } catch (err) {
                  toast.error(errorMessage(err));
                }
              }}
            >
              {leaving?.self ? t('workspace.members.leave') : t('workspace.members.remove')}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
