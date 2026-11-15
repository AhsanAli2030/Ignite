'use client';

/**
 * V16: the automatic back office at /console. Every entity the signed-in person may list gets a list (the
 * professional table: search, filters, sort, saved views, export, select + bulk work, pages), a record page (every
 * field, its moves, edit, delete, its child rows, comments and history), import when the entity takes one, and its
 * trash. Nothing here is written per app: it reads the entities, their access and their workflows from SPEC, and the
 * server's rules (scopes, workspaces, hidden fields) decide what each person sees and may do.
 */
import * as React from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowLeft, ExternalLink, LayoutGrid, Loader2, Pencil, Plus, RotateCcw, Trash2, Upload } from 'lucide-react';
import { AuthProvider } from '@/components/auth';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { ActionButtons, useActionRunner, useRecordActions } from './actions';
import { api, errorMessage, records } from './api';
import { ElActivityLog } from './el-activity';
import { ElComments } from './el-comments';
import { ElImportWizard } from './el-import';
import { ElTable, type BulkAction, type Column } from './el-table';
import { formatDate, timeAgo } from './format';
import { EntityFormDialog } from './forms';
import { ConsoleShell, Gate } from './layouts';
import { hasAny, landingFor, SPEC } from './spec';
import { t, tn } from './text';
import type { EntitySpec, MenuSection } from './types';
import { EmptyState, FieldValue, Icon, Spinner, useRoles } from './ui';
import { useAuthStore } from '@/lib/stores';
import type { ViewCtx } from './view-hooks';

export const CONSOLE_PATH = '/console';

const consoleRoles = (): string[] => SPEC.console?.roles ?? [];

/** The entities the console offers: every one the console's people may list, but the workspace itself. */
function consoleEntities(): EntitySpec[] {
  const roles = consoleRoles();
  return Object.values(SPEC.entities).filter((e) => e.name !== SPEC.tenancy?.entity && hasAny(roles, e.access.list));
}

const byPath = (path: string): EntitySpec | undefined => consoleEntities().find((e) => e.path === path);
const iconOf = (e: EntitySpec) => SPEC.labels.entities[e.name]?.icon;
const labelOf = (e: EntitySpec, row: any): string => {
  const parts = e.labelFields.map((f) => row?.[f]).filter((x) => x !== null && x !== undefined && x !== '');
  return parts.length ? parts.join(' · ') : String(row?.name ?? row?.title ?? row?.id ?? '');
};
/** The workspace a record belongs to goes without saying inside the workspace. */
const shown = (e: EntitySpec, n: string): boolean => n === 'state' || (!!e.fields[n] && !(SPEC.tenancy && e.fields[n].target === SPEC.tenancy.entity));
const recordHref = (e: EntitySpec, id: string) => `${CONSOLE_PATH}/${e.path}/${encodeURIComponent(id)}`;

/** The console's chrome: the side menu lists the entities, each shown only to who may list it. */
/** Every console page sits in the same frame as a console page the spec writes. */
const FRAME = 'mx-auto grid w-full min-w-0 max-w-[1440px] gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8';

export function ConsoleLayout({ children }: { children: React.ReactNode }) {
  const roles = useRoles();
  const home = roles.length ? landingFor(roles) : '/';
  const menu: MenuSection[] = React.useMemo(
    () => [
      {
        label: t('console.title'),
        items: [
          { label: t('console.overview'), href: CONSOLE_PATH, icon: 'LayoutGrid' },
          // back to where these people work every day (a console-only app has nowhere else to go)
          ...(home !== CONSOLE_PATH && home !== '/' ? [{ label: t('console.backToApp'), href: home, icon: 'ArrowLeft' }] : []),
        ],
      },
      { label: t('console.records'), items: consoleEntities().map((e) => ({ label: e.plural, href: `${CONSOLE_PATH}/${e.path}`, icon: iconOf(e), roles: e.access.list })) },
    ],
    [home],
  );
  return (
    <AuthProvider>
      <Gate roles={consoleRoles()}>
        <ConsoleShell surface="console" menu={menu} workspace={!!SPEC.console?.workspace}>
          {children}
        </ConsoleShell>
      </Gate>
    </AuthProvider>
  );
}

/** What the kit elements on a console page read of it: the session (the console has no page records of its own). */
function useConsoleCtx(): ViewCtx {
  const { user, isAuthenticated, isLoading, hasHydrated } = useAuthStore();
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);
  const viewer = !mounted || !hasHydrated || isLoading ? undefined : !isAuthenticated || !user ? null : { id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName, fullName: user.fullName, roles: user.roles ?? [] };
  return React.useMemo(
    () => ({ surface: 'console', params: {}, query: {}, page: {}, user: viewer, roles: viewer?.roles ?? [], audience: 'staff' as const, loading: false, error: undefined, now: mounted ? new Date() : undefined }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [viewer?.id, viewer?.roles.join(','), mounted],
  );
}

function Heading({ title, lead, back, actions }: { title: React.ReactNode; lead?: React.ReactNode; back?: { href: string; label: string }; actions?: React.ReactNode }) {
  return (
    <header className="grid gap-3">
      {back && (
        <Link href={back.href} className="inline-flex w-fit items-center gap-1.5 rounded text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
          <ArrowLeft className="h-4 w-4" aria-hidden /> {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="grid min-w-0 gap-1">
          <h1 className="ds-display truncate text-2xl font-semibold tracking-tight">{title}</h1>
          {lead && <p className="text-sm text-muted-foreground">{lead}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}

// ── /console ─────────────────────────────────────────────────────────────────────

export function ConsoleHome() {
  const roles = useRoles();
  const list = consoleEntities().filter((e) => hasAny(roles, e.access.list));
  return (
    <div className={FRAME}>
      <Heading title={t('console.title')} lead={t('console.lead', { brand: SPEC.brand.name })} />
      {list.length === 0 ? (
        <EmptyState icon="LayoutGrid" title={t('console.none')} />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((e) => (
            <li key={e.name}>
              <EntityCard e={e} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function EntityCard({ e }: { e: EntitySpec }) {
  const q = useQuery({ queryKey: ['summary', e.name, { console: true }], queryFn: () => api.summary(e.name, {}), retry: false });
  return (
    <Link
      href={`${CONSOLE_PATH}/${e.path}`}
      className="group flex items-center gap-4 rounded-2xl border border-border bg-card p-4 outline-none transition-colors hover:border-primary/40 hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
        <Icon name={iconOf(e)} fallback={LayoutGrid} className="h-5 w-5" />
      </span>
      <span className="grid min-w-0 gap-0.5">
        <span className="truncate font-medium text-foreground">{e.plural}</span>
        <span className="text-sm tabular-nums text-muted-foreground">{q.data ? tn('console.count', q.data.total) : q.isError ? '—' : '…'}</span>
      </span>
    </Link>
  );
}

// ── /console/<entity> ────────────────────────────────────────────────────────────

export function ConsoleList() {
  const { entity: path } = useParams<{ entity: string }>();
  const e = byPath(path);
  if (!e) return <EmptyState icon="SearchX" title={t('console.unknown')} />;
  return <EntityList key={e.name} e={e} />;
}

function EntityList({ e }: { e: EntitySpec }) {
  const v = useConsoleCtx();
  const roles = useRoles();
  const router = useRouter();
  const [creating, setCreating] = React.useState(false);
  const [importing, setImporting] = React.useState(false);
  const [trash, setTrash] = React.useState(false);
  const canCreate = hasAny(roles, e.access.create);
  const canDelete = hasAny(roles, e.access.delete);
  if (!hasAny(roles, e.access.list)) return <EmptyState icon="Lock" title={t('query.forbidden')} />;

  const fields = e.list.filter((n) => shown(e, n)).slice(0, 6);
  const columns: Column[] = fields.map((n, i) => ({
    label: n === 'state' ? t('el.table.state') : (e.fields[n]?.label ?? n),
    ...(n === 'state' ? { status: (r) => r.state } : { value: (r) => (i === 0 ? labelOf(e, r) : String(r[n] ?? '')), node: (r) => <FieldValue entity={e} name={n} row={r} compact /> }),
    ...(e.sortable.includes(n) ? { sort: n } : {}),
    ...(i >= 3 ? { hide: 'md' as const } : {}),
    ...(['money', 'int', 'decimal'].includes(e.fields[n]?.type ?? '') ? { align: 'end' as const } : {}),
  }));
  const filters = [...(e.workflow ? ['state'] : []), ...e.facets.enums, ...e.facets.booleans].slice(0, 4);
  // what chosen rows can have done at once: the moves anyone here may make without a note or inputs, and deleting
  const bulk: BulkAction[] = [
    ...Object.values(SPEC.workflows)
      .filter((w) => w.entity === e.name)
      .flatMap((w) => w.transitions)
      .filter((x) => x.http && x.note !== 'required' && x.input.length === 0 && hasAny(roles, x.roles))
      .slice(0, 4)
      .map((x) => ({ label: x.label, transition: x.action, ...(x.danger ? { tone: 'danger' as const } : {}) })),
    ...(canDelete ? [{ label: t('common.delete'), delete: true }] : []),
  ];

  return (
    <div className={FRAME}>
      <Heading
        title={trash ? t('console.trashOf', { things: e.plural }) : e.plural}
        back={{ href: CONSOLE_PATH, label: t('console.title') }}
        actions={
          <>
            {e.trash && canDelete && (
              <Button variant={trash ? 'default' : 'outline'} size="sm" aria-pressed={trash} onClick={() => setTrash((x) => !x)} className="gap-1.5">
                <Trash2 className="h-4 w-4" aria-hidden /> {t('console.trash')}
              </Button>
            )}
            {e.import && canCreate && !trash && (
              <Button variant="outline" size="sm" onClick={() => setImporting(true)} className="gap-1.5">
                <Upload className="h-4 w-4" aria-hidden /> {t('console.import')}
              </Button>
            )}
            {canCreate && !trash && (
              <Button size="sm" onClick={() => setCreating(true)} className="gap-1.5">
                <Plus className="h-4 w-4" aria-hidden /> {t('record.new', { entity: e.label })}
              </Button>
            )}
          </>
        }
      />
      {trash ? (
        <TrashList e={e} />
      ) : (
        <ElTable
          v={v}
          source={{ entity: e.name, sort: e.sortable.includes('createdAt') ? 'createdAt:desc' : undefined }}
          columns={columns}
          to={(r) => recordHref(e, String(r.id))}
          workflow={e.workflow}
          caption={e.plural}
          empty={t('el.table.empty')}
          search={e.search}
          filters={filters}
          views={!!SPEC.account}
          export
          select={bulk.length > 0}
          bulk={bulk}
          pageSize={25}
        />
      )}
      <EntityFormDialog entity={e} open={creating} onOpenChange={setCreating} onSaved={(row) => row?.id && router.push(recordHref(e, String(row.id)))} />
      <Dialog open={importing} onOpenChange={setImporting}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{t('console.importOf', { things: e.plural })}</DialogTitle>
            <DialogDescription className="sr-only">{t('console.importOf', { things: e.plural })}</DialogDescription>
          </DialogHeader>
          {importing && <ElImportWizard v={v} entity={e.name} variant="panel" />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** A two-step button: the first press asks, the second does it (nothing modal in the way). */
function SureButton({ label, sure, onConfirm, busy, className, icon }: { label: string; sure: string; onConfirm: () => void; busy?: boolean; className?: string; icon?: React.ReactNode }) {
  const [asking, setAsking] = React.useState(false);
  React.useEffect(() => {
    if (!asking) return;
    const off = setTimeout(() => setAsking(false), 4000);
    return () => clearTimeout(off);
  }, [asking]);
  return (
    <Button
      type="button"
      size="sm"
      variant={asking ? 'destructive' : 'outline'}
      disabled={busy}
      onClick={() => (asking ? (setAsking(false), onConfirm()) : setAsking(true))}
      className={cn('gap-1.5', !asking && 'text-danger', className)}
    >
      {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : icon}
      <span aria-live="polite">{asking ? sure : label}</span>
    </Button>
  );
}

function TrashList({ e }: { e: EntitySpec }) {
  const qc = useQueryClient();
  const key = ['trash', e.name];
  const q = useQuery({ queryKey: key, queryFn: () => records.trash(e.name) });
  const [busy, setBusy] = React.useState<string | null>(null);
  const act = async (id: string, what: 'restore' | 'purge') => {
    setBusy(id);
    try {
      if (what === 'restore') await records.restore(e.name, id);
      else await records.purge(e.name, id);
      toast.success(t(what === 'restore' ? 'console.restored' : 'console.purged', { thing: e.label }));
      await qc.invalidateQueries({ queryKey: key });
      // the list behind the trash is read afresh when it shows again
      await qc.resetQueries({ queryKey: ['view', e.name] });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };
  if (q.isLoading) return <Spinner />;
  if (q.error) return <p role="alert" className="text-sm text-danger">{errorMessage(q.error)}</p>;
  const rows = q.data?.data ?? [];
  return (
    <section aria-label={t('console.trash')} className="grid gap-3">
      {q.data?.keepDays ? <p className="text-sm text-muted-foreground">{t('console.trashKeep', { days: String(q.data.keepDays) })}</p> : null}
      {rows.length === 0 ? (
        <EmptyState icon="Trash2" title={t('console.trashEmpty')} />
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="truncate font-medium">{labelOf(e, r)}</span>
                <span className="text-xs text-muted-foreground" title={formatDate(r.trashedAt)}>
                  {t('console.removedAgo', { when: timeAgo(r.trashedAt) })}
                </span>
              </span>
              <Button size="sm" variant="outline" disabled={busy === r.id} onClick={() => void act(String(r.id), 'restore')} className="gap-1.5">
                <RotateCcw className="h-4 w-4" aria-hidden /> {t('console.restore')}
              </Button>
              <SureButton label={t('console.purge')} sure={t('console.sure')} busy={busy === r.id} icon={<Trash2 className="h-4 w-4" aria-hidden />} onConfirm={() => void act(String(r.id), 'purge')} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ── /console/<entity>/<id> ───────────────────────────────────────────────────────

export function ConsoleRecord() {
  const { entity: path, id } = useParams<{ entity: string; id: string }>();
  const e = byPath(path);
  if (!e) return <EmptyState icon="SearchX" title={t('console.unknown')} />;
  return <RecordView key={`${e.name}:${id}`} e={e} id={decodeURIComponent(id)} />;
}

/** The fields a record page shows: its own (each relation once, by its name), then when it was made and changed. */
function shownFields(e: EntitySpec): string[] {
  const fks = new Set(Object.values(e.fields).map((f) => f.fk).filter(Boolean));
  const own = Object.keys(e.fields).filter((n) => !fks.has(n) && e.fields[n].type !== 'secret' && shown(e, n));
  return [...(e.workflow && !own.includes('state') ? ['state'] : []), ...own, 'createdAt', 'updatedAt'];
}

function RecordView({ e, id }: { e: EntitySpec; id: string }) {
  const v = useConsoleCtx();
  const roles = useRoles();
  const router = useRouter();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['console-record', e.name, id], queryFn: () => api.detail(e.name, id), retry: false });
  const row = q.data;
  const runner = useActionRunner();
  const { actions } = useRecordActions(e.name, row);
  const [editing, setEditing] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const back = { href: `${CONSOLE_PATH}/${e.path}`, label: t('console.all', { things: e.plural }) };
  if (q.isLoading) return <Spinner />;
  if (q.error || !row)
    return (
      <div className={FRAME}>
        <Heading title={e.label} back={back} />
        <p role="alert" className="text-sm text-danger">{q.error ? errorMessage(q.error) : t('console.unknown')}</p>
      </div>
    );
  const canUpdate = hasAny(roles, e.access.update);
  const canDelete = hasAny(roles, e.access.delete);
  const own = SPEC.recordPages?.[e.name];
  const children = Object.entries(SPEC.includes[e.name] ?? {}).filter(([k]) => Array.isArray(row[k]));
  const remove = async () => {
    setDeleting(true);
    try {
      await api.remove(e.name, id);
      toast.success(e.trash ? t('console.trashed', { thing: e.label }) : t('record.deleted', { entity: e.label }));
      // the list is read afresh, never shown for a moment with the row that is gone (a list page the router kept
      // alive still holds its rows: resetting tells it to load again)
      await qc.resetQueries({ queryKey: ['view', e.name] });
      router.push(back.href);
    } catch (err) {
      toast.error(errorMessage(err));
      setDeleting(false);
    }
  };
  const enabled = actions.filter((a) => a.enabled);
  return (
    <div className={FRAME}>
      <Heading
        title={labelOf(e, row) || e.label}
        lead={e.label}
        back={back}
        actions={
          <>
            {own && (
              <Button asChild variant="ghost" size="sm" className="gap-1.5">
                <Link href={own.replace('[id]', encodeURIComponent(id))}>
                  <ExternalLink className="h-4 w-4" aria-hidden /> {t('console.openPage')}
                </Link>
              </Button>
            )}
            {canUpdate && (
              <Button variant="outline" size="sm" onClick={() => setEditing(true)} className="gap-1.5">
                <Pencil className="h-4 w-4" aria-hidden /> {t('common.edit')}
              </Button>
            )}
            {canDelete && <SureButton label={t('common.delete')} sure={t('console.sure')} busy={deleting} icon={<Trash2 className="h-4 w-4" aria-hidden />} onConfirm={() => void remove()} />}
          </>
        }
      />
      {enabled.length > 0 && (
        <section aria-label={t('console.actions')} className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-card p-3">
          <span className="px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t('console.actions')}</span>
          <ActionButtons actions={enabled} row={row} runner={runner} />
        </section>
      )}
      <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="grid min-w-0 content-start gap-6">
          <section aria-labelledby="console-details" className="rounded-2xl border border-border bg-card p-5">
            <h2 id="console-details" className="mb-4 text-sm font-semibold">
              {t('console.details')}
            </h2>
            <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
              {shownFields(e).map((n) => (
                <div key={n} className={cn('grid min-w-0 gap-1', ['text', 'json'].includes(e.fields[n]?.type ?? '') || e.fields[n]?.kind === 'richtext' || e.fields[n]?.kind === 'markdown' ? 'sm:col-span-2' : '')}>
                  <dt className="text-xs font-medium text-muted-foreground">{n === 'state' ? t('el.table.state') : n === 'createdAt' ? t('console.created') : n === 'updatedAt' ? t('console.updated') : (e.fields[n]?.label ?? n)}</dt>
                  <dd className="min-w-0 break-words text-sm">
                    <FieldValue entity={e} name={n} row={row} />
                  </dd>
                </div>
              ))}
            </dl>
          </section>
          {children.map(([key, child]) => (
            <ChildRows key={key} title={SPEC.entities[child]?.plural ?? key} child={SPEC.entities[child]} rows={row[key] as any[]} parent={e.name} />
          ))}
          {e.comments && (
            <section aria-label={t('console.comments')} className="rounded-2xl border border-border bg-card p-5">
              <ElComments v={v} entity={e.name} record={row} />
            </section>
          )}
        </div>
        <aside className="grid min-w-0 content-start gap-6">
          <section className="rounded-2xl border border-border bg-card p-5">
            <ElActivityLog v={v} entity={e.name} record={row} variant="compact" comments={false} title={t('console.history')} />
          </section>
        </aside>
      </div>
      {runner.element}
      <EntityFormDialog
        entity={e}
        open={editing}
        onOpenChange={setEditing}
        record={row}
        onSaved={() => {
          void qc.invalidateQueries({ queryKey: ['console-record', e.name, id] });
          void qc.invalidateQueries({ queryKey: ['activity'] });
        }}
      />
    </div>
  );
}

/** A record's child rows (an invoice's lines), with the child's own list columns; each opens in the console. */
function ChildRows({ title, child, rows, parent }: { title: string; child: EntitySpec | undefined; rows: any[]; parent: string }) {
  if (!child) return null;
  // the child's own columns, never the record they belong to (that is the page they are on)
  const cols = child.list.filter((n) => (n !== 'state' || !!child.workflow) && shown(child, n) && child.fields[n]?.target !== parent).slice(0, 5);
  const listed = consoleEntities().some((x) => x.name === child.name);
  return (
    <section aria-label={title} className="min-w-0 rounded-2xl border border-border bg-card p-5">
      <h2 className="mb-3 text-sm font-semibold">
        {title} <span className="font-normal tabular-nums text-muted-foreground">({rows.length})</span>
      </h2>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('el.table.empty')}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                {cols.map((n) => (
                  <th key={n} scope="col" className={cn('py-2 pr-3 font-medium', ['money', 'int', 'decimal'].includes(child.fields[n]?.type ?? '') && 'text-right')}>
                    {n === 'state' ? t('el.table.state') : (child.fields[n]?.label ?? n)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-border/60 last:border-0">
                  {cols.map((n, i) => (
                    <td key={n} className={cn('py-2 pr-3 align-top', ['money', 'int', 'decimal'].includes(child.fields[n]?.type ?? '') && 'text-right tabular-nums')}>
                      {i === 0 && listed ? (
                        <Link href={recordHref(child, String(r.id))} className="font-medium underline-offset-4 hover:underline">
                          <FieldValue entity={child} name={n} row={r} compact />
                        </Link>
                      ) : (
                        <FieldValue entity={child} name={n} row={r} compact />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
