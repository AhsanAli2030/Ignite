'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowDown, ArrowRight, ArrowUp, Bell, CheckCheck, ChevronLeft, ChevronRight, CircleCheck, CircleDot, History, Lock, Pencil, Plus, Search, ShieldCheck, Trash2, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DonutChart } from '@/components/charts/donut-chart';
import { BarList } from '@/components/charts/bar-list';
// the diagrams lay themselves out with elkjs (over a megabyte): loaded only on a page that draws one
const diagramSkeleton = () => <div aria-busy className="h-96 animate-pulse rounded-xl border border-border bg-muted/40" />;
const WorkflowDiagram = dynamic(() => import('@/components/workflow/workflow-diagram').then((m) => m.WorkflowDiagram), { ssr: false, loading: diagramSkeleton });
const ErdDiagram = dynamic(() => import('@/components/erd/erd-diagram').then((m) => m.ErdDiagram), { ssr: false, loading: diagramSkeleton });
import { cn } from '@/lib/utils';
import { ActionButtons, rowActions, RowActionsMenu, useActionRunner, useRecordActions, fromProcedure } from './actions';
import { api, errorMessage, type StaffUser } from './api';
import { enumLabel, fieldLabel, formatDate, formatDateTime, formatMoney, interpolate, recordLabel, stateLabel, timeAgo, humanize, TONE_CHIP } from './format';
import { EntityForm, EntityFormDialog, type FormLayout } from './forms';
import { controlFromInput, FieldInput, initialValue, missingRequired, RelationSelect } from './inputs';
import { entity as entityOf, hasAny, linkFor, readPath, recordEntity, relatedLabel, roleLabel, SPEC } from './spec';
import type { BlockSpec, EffectSpec, EntitySpec, PageCtx, TransitionSpec } from './types';
import { Avatar, EmptyNote, FieldValue, Icon, ImageBox, Panel, QueryState, Spinner, StateBadge, ToneBadge, useRoles } from './ui';
import { t, tn } from './text';

/** A row's first cell as a real link: a click on the row reaches neither a keyboard, nor a screen reader, nor "open in a new tab". */
function RowLink({ href, children }: { href?: string | null; children: React.ReactNode }) {
  if (!href) return <>{children}</>;
  return (
    <Link href={href} onClick={(ev) => ev.stopPropagation()} className="rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
      {children}
    </Link>
  );
}

export interface BlockProps {
  block: BlockSpec;
  ctx: PageCtx;
}

/** Resolve `$page.x.id` / `$query.x` / `$params.x` style values in filters. */
function resolveValue(v: unknown, ctx: PageCtx): unknown {
  if (typeof v === 'string' && v.startsWith('$')) return readPath({ page: ctx.records, query: ctx.query, params: ctx.params }, v.slice(1));
  return v;
}

/** `{ field: value }` filter → list query params (relations → FK params). */
function filterParams(e: EntitySpec, where: Record<string, unknown> | undefined, ctx: PageCtx): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, raw] of Object.entries(where ?? {})) {
    const v = resolveValue(raw, ctx);
    if (v === undefined || v === null || v === '') continue;
    const f = e.fields[k];
    out[f?.type === 'relation' ? f.fk! : k] = Array.isArray(v) ? v.join(',') : String(v);
  }
  return out;
}

// ── tables ────────────────────────────────────────────────────────────────────

interface TableOpts {
  entityName: string;
  columns?: string[];
  baseParams?: Record<string, unknown>;
  tabs?: { label: string; state?: string[]; where?: Record<string, unknown> }[];
  search?: boolean;
  facets?: string[];
  sort?: string;
  pageSize?: number;
  limit?: number;
  rowLink?: BlockSpec['rowLink'];
  rowActions?: BlockSpec['rowActions'];
  create?: boolean;
  edit?: boolean;
  remove?: boolean;
  empty?: string;
  ctx: PageCtx;
  title?: string;
  description?: string;
  bare?: boolean;
}

/** A list's parts as design.css sees them (emit/house-details.ts deals each Studio app its own heads, frame and search). */
const lp = (part: string) => ({ 'data-el': 'entityTable', 'data-part': part }) as const;

export function EntityTable(o: TableOpts) {
  const e = entityOf(o.entityName);
  const roles = useRoles();
  const router = useRouter();
  const qc = useQueryClient();
  const runner = useActionRunner();
  const [tab, setTab] = React.useState(0);
  const [q, setQ] = React.useState('');
  const [dq, setDq] = React.useState('');
  const [facetValues, setFacetValues] = React.useState<Record<string, string>>({});
  const [page, setPage] = React.useState(1);
  const [sort, setSort] = React.useState(o.sort);
  const [editing, setEditing] = React.useState<any | null>(null);
  const [creating, setCreating] = React.useState(false);
  React.useEffect(() => {
    const t = setTimeout(() => setDq(q), 300);
    return () => clearTimeout(t);
  }, [q]);
  const activeTab = o.tabs?.[tab];
  const limit = o.limit ?? o.pageSize ?? 20;
  const params: Record<string, unknown> = {
    ...o.baseParams,
    ...(activeTab?.state ? { state: activeTab.state.join(',') } : {}),
    ...filterParams(e, activeTab?.where, o.ctx),
    ...(dq ? { q: dq } : {}),
    ...facetValues,
    sort,
    page: o.limit ? 1 : page,
    limit,
  };
  const query = useQuery({ queryKey: ['list', e.name, params], queryFn: () => api.list(e.name, params) });
  // a column, facet or tab is marked by its place in the manifest's list, taken before any is left out (the entity's own default list is not in the manifest)
  const listed = (o.columns ?? e.list).map((c, k) => ({ c, k: o.columns ? k : undefined })).filter(({ c }) => c === 'state' || c === 'createdAt' || c === 'updatedAt' || e.fields[c]);
  const columns = listed.map((x) => x.c);
  const mark = (kind: 'columns' | 'facets' | 'tabs', k?: number) => (o.ctx.lists && k !== undefined ? `${o.ctx.lists}/${kind}/${k}` : undefined);
  const canCreate = o.create && hasAny(roles, e.access.create);
  const canEdit = o.edit && hasAny(roles, e.access.update);
  const canRemove = o.remove && hasAny(roles, e.access.delete);
  const rows = query.data?.data ?? [];
  const total = query.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / limit));
  const sortBy = (c: string) => {
    if (!e.sortable.includes(c)) return;
    const [f, d] = (sort ?? '').split(':');
    setSort(f === c && d === 'asc' ? `${c}:desc` : `${c}:asc`);
    setPage(1);
  };
  const remove = async (row: any) => {
    if (!window.confirm(t('record.confirmDelete', { entity: e.label }))) return;
    try {
      await api.remove(e.name, row.id);
      toast.success(t('record.deleted', { entity: e.label }));
      await qc.invalidateQueries();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
  const hasRowMenu = !!o.rowActions || canEdit || canRemove;
  // Live counts on state tabs (one summary call for the whole tab bar).
  const tabStates = (o.tabs ?? []).some((tb) => tb.state?.length);
  const counts = useQuery({
    queryKey: ['summary', e.name, 'tabs', o.baseParams],
    queryFn: () => api.summary(e.name, { ...o.baseParams }),
    enabled: tabStates && hasAny(roles, e.access.list),
  });
  const tabCount = (tb: NonNullable<TableOpts['tabs']>[number]) => {
    const by = counts.data?.by?.state;
    if (!counts.data) return undefined;
    if (!tb.state?.length) return tb.where ? undefined : counts.data.total;
    return tb.state.reduce((n, st) => n + (by?.[st] ?? 0), 0);
  };
  const plural = (label: string) => label.toLowerCase().replace(/(?<!s)$/, 's');
  const toolbar = (
    <div {...lp('toolbar')} className="flex flex-wrap items-center gap-2">
      {o.search && e.search && (
        <div {...lp('search')} className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(ev) => (setQ(ev.target.value), setPage(1))} placeholder={t('table.search.placeholder', { entities: e.plural })} className="h-9 w-56 rounded-lg pl-9" aria-label={t('table.search.label', { entities: e.plural })} />
        </div>
      )}
      {(o.facets ?? []).map((name, fi) => {
        const f = e.fields[name];
        if (!f) return null;
        const key = f.type === 'relation' ? f.fk! : name;
        if (f.type === 'relation') {
          return (
            <div key={name} data-studio={mark('facets', fi)} className="w-52">
              <RelationSelect
                c={{ name: key, label: f.label, type: 'ref', required: false, entity: f.target }}
                value={facetValues[key] ?? null}
                onChange={(v) => (setFacetValues((s) => ({ ...s, [key]: v ?? '' })), setPage(1))}
              />
            </div>
          );
        }
        const values = f.type === 'boolean' ? ['true', 'false'] : (f.values ?? []);
        return (
          <Select key={name} value={facetValues[key] || '__all__'} onValueChange={(v) => (setFacetValues((s) => ({ ...s, [key]: v === '__all__' ? '' : v })), setPage(1))}>
            <SelectTrigger data-studio={mark('facets', fi)} className="h-9 w-auto min-w-44 gap-2 rounded-lg" aria-label={f.label}>
              <SelectValue placeholder={f.label} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">{f.type === 'boolean' ? t('table.facet.any', { field: f.label }) : t('table.facet.all', { fields: plural(f.label) })}</SelectItem>
              {values.map((v) => (
                <SelectItem key={v} value={v}>
                  {f.type === 'boolean' ? t(v === 'true' ? 'table.facet.yes' : 'table.facet.no', { field: f.label }) : enumLabel(e.name, name, v).text}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        );
      })}
      {canCreate && (
        <Button size="sm" className="h-9 rounded-lg" onClick={() => setCreating(true)}>
          <Plus className="mr-1.5 h-4 w-4" /> {t('record.new', { entity: e.label })}
        </Button>
      )}
    </div>
  );
  const hasToolbar = (o.search && e.search) || !!o.facets?.length || canCreate;
  return (
    <Panel attrs={lp('frame')} title={o.title} description={o.description} actions={o.title && hasToolbar ? toolbar : undefined} bodyClassName="p-0">
      {(!o.title && hasToolbar) || o.tabs ? (
        <div {...lp('bar')} className={cn('flex flex-wrap items-center justify-between gap-3 px-5 pt-4', !o.tabs && 'pb-1')}>
          {o.tabs ? (
            <Tabs value={String(tab)} onValueChange={(v) => (setTab(Number(v)), setPage(1))}>
              <TabsList className="flex h-auto flex-wrap justify-start rounded-xl">
                {o.tabs.map((tb, i) => {
                  const n = tabCount(tb);
                  return (
                    <TabsTrigger key={tb.label} value={String(i)} data-studio={mark('tabs', i)} className="gap-1.5 rounded-lg">
                      {tb.label}
                      {n !== undefined && <span className="rounded-full bg-muted-foreground/10 px-1.5 text-[11px] tabular-nums text-muted-foreground">{n}</span>}
                    </TabsTrigger>
                  );
                })}
              </TabsList>
            </Tabs>
          ) : (
            <span />
          )}
          {!o.title && hasToolbar && toolbar}
        </div>
      ) : null}
      <QueryState query={query}>
        {rows.length === 0 ? (
          <div className="p-5">
            <EmptyNote icon={SPEC.labels.entities[e.name]?.icon}>{o.empty ?? t('table.empty', { entities: e.plural })}</EmptyNote>
          </div>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <Table>
              <TableHeader {...lp('head')}>
                <TableRow className="border-y border-border/70 bg-muted/40 hover:bg-muted/40">
                  {columns.map((c, ci) => {
                    const [sf, sd] = (sort ?? '').split(':');
                    const sortable = e.sortable.includes(c);
                    return (
                      <TableHead
                        key={c}
                        data-studio={mark('columns', listed[ci].k)}
                        className={cn('h-10 whitespace-nowrap text-xs font-medium uppercase tracking-wide text-muted-foreground', ci === 0 && 'pl-5', sortable && 'cursor-pointer select-none hover:text-foreground')}
                        onClick={() => sortBy(c)}
                        aria-sort={sf === c ? (sd === 'asc' ? 'ascending' : 'descending') : undefined}
                      >
                        <span className="inline-flex items-center gap-1">
                          {fieldLabel(e.fields[c], c)}
                          {sf === c && (sd === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
                        </span>
                      </TableHead>
                    );
                  })}
                  {hasRowMenu && <TableHead className="w-12 pr-5" />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row: any) => {
                  const href = linkFor(o.rowLink, row, { params: o.ctx.params });
                  const acts = rowActions(e.name, row, roles, o.rowActions);
                  return (
                    <TableRow key={row.id} className={cn('h-14 border-border/60', href && 'cursor-pointer')} onClick={() => href && router.push(href)}>
                      {columns.map((c, ci) => (
                        <TableCell key={c} className={cn('max-w-[280px] truncate', ci === 0 && 'pl-5 font-medium')}>
                          <RowLink href={ci === 0 ? href : undefined}>
                            <FieldValue entity={e} name={c} row={row} audience={o.ctx.audience} compact />
                          </RowLink>
                        </TableCell>
                      ))}
                      {hasRowMenu && (
                        <TableCell onClick={(ev) => ev.stopPropagation()} className="pr-5 text-right">
                          <div className="flex items-center justify-end gap-1">
                            {canEdit && (
                              <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={t('common.edit')} onClick={() => setEditing(row)}>
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                            )}
                            {canRemove && (
                              <Button size="icon" variant="ghost" className="h-8 w-8 text-danger" aria-label={t('common.delete')} onClick={() => remove(row)}>
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            )}
                            <RowActionsMenu actions={acts} row={row} runner={runner} />
                          </div>
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
        {!o.limit && total > limit && (
          <div className="flex items-center justify-between border-t border-border/70 px-5 py-3 text-xs text-muted-foreground">
            <span>
              {t('table.showing', { from: (page - 1) * limit + 1, to: Math.min(page * limit, total), total })}
            </span>
            <div className="flex gap-1.5">
              <Button size="sm" variant="outline" className="h-8 rounded-lg" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label={t('table.prevPage')}>
                <ChevronLeft className="h-4 w-4" /> {t('table.prev')}
              </Button>
              <Button size="sm" variant="outline" className="h-8 rounded-lg" disabled={page >= pages} onClick={() => setPage((p) => p + 1)} aria-label={t('table.nextPage')}>
                {t('table.next')} <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}
      </QueryState>
      {runner.element}
      <EntityFormDialog entity={e} open={creating} onOpenChange={setCreating} />
      <EntityFormDialog entity={e} open={!!editing} onOpenChange={(v) => !v && setEditing(null)} record={editing} />
    </Panel>
  );
}

export function TableBlock({ block, ctx }: BlockProps) {
  const e = entityOf(block.entity);
  return (
    <EntityTable
      entityName={block.entity}
      columns={block.columns}
      baseParams={{ ...(block.filter?.state ? { state: block.filter.state.join(',') } : {}), ...filterParams(e, block.filter?.where, ctx) }}
      tabs={block.tabs}
      search={block.search}
      facets={block.facets}
      sort={block.sort}
      pageSize={block.pageSize}
      limit={block.limit}
      rowLink={block.rowLink}
      rowActions={block.rowActions}
      create={block.create}
      empty={block.empty}
      ctx={ctx}
      title={block.title}
      description={block.description}
    />
  );
}

export function CrudBlock({ block, ctx }: BlockProps) {
  return (
    <EntityTable
      entityName={block.entity}
      columns={block.columns}
      tabs={block.tabs}
      search={block.search ?? true}
      facets={block.facets}
      sort={block.sort}
      rowLink={block.rowLink}
      rowActions={block.rowActions}
      create={block.create ?? true}
      edit={block.edit ?? true}
      remove={block.remove}
      ctx={ctx}
      title={block.title}
      description={block.description}
      bare={!block.title}
    />
  );
}

// ── cards ─────────────────────────────────────────────────────────────────────

export function CardsBlock({ block, ctx }: BlockProps) {
  const e = entityOf(block.entity);
  const roles = useRoles();
  const qc = useQueryClient();
  const runner = useActionRunner();
  const [editing, setEditing] = React.useState<any | null>(null);
  const [creating, setCreating] = React.useState(false);
  const params = { ...(block.filter?.state ? { state: block.filter.state.join(',') } : {}), ...filterParams(e, block.filter?.where, ctx), sort: block.sort, limit: block.limit ?? 50 };
  const query = useQuery({ queryKey: ['list', e.name, params], queryFn: () => api.list(e.name, params) });
  const canCreate = block.create && hasAny(roles, e.access.create);
  const canEdit = block.edit && hasAny(roles, e.access.update);
  const canRemove = block.remove && hasAny(roles, e.access.delete);
  const rows = query.data?.data ?? [];
  const remove = async (row: any) => {
    if (!window.confirm(t('record.confirmDelete', { entity: e.label }))) return;
    try {
      await api.remove(e.name, row.id);
      toast.success(t('record.deleted', { entity: e.label }));
      await qc.invalidateQueries();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
  return (
    <Panel
      title={block.title}
      actions={
        canCreate ? (
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus className="mr-1.5 h-4 w-4" /> {t('record.new', { entity: e.label })}
          </Button>
        ) : undefined
      }
      bare={!block.title && !canCreate}
    >
      <QueryState query={query}>
        {rows.length === 0 ? (
          <EmptyNote icon={SPEC.labels.entities[e.name]?.icon}>{block.empty ?? t('table.empty', { entities: e.plural })}</EmptyNote>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((row: any) => {
              const href = linkFor(block.rowLink, row, { params: ctx.params });
              const acts = rowActions(e.name, row, roles, block.rowActions);
              const iconValue = block.iconField ? enumLabel(e.name, block.iconField, String(row[block.iconField] ?? '')) : undefined;
              // a relation as the title (a quiz attempt's lesson) reads as that row's label, never an object React can't draw
              const rawTitle = row[block.titleField];
              const title = rawTitle && typeof rawTitle === 'object' ? relatedLabel(e, block.titleField, rawTitle) || recordLabel(row, e.labelFields) : rawTitle ?? recordLabel(row, e.labelFields);
              return (
                <div key={row.id} className="flex flex-col gap-3 overflow-hidden rounded-2xl border border-border/70 bg-card p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-shadow hover:shadow-[0_12px_32px_-20px_rgba(16,24,40,0.35)]">
                  {block.image && row[block.image] && <ImageBox src={row[block.image]} alt={String(title)} width={480} className="-mx-5 -mt-5 mb-1 aspect-[16/9] w-[calc(100%+2.5rem)] max-w-none" />}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      {iconValue && (
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                          <Icon name={iconValue.icon ?? SPEC.labels.entities[e.name]?.icon} className="h-[18px] w-[18px]" />
                        </span>
                      )}
                      <div className="min-w-0">
                        {href ? (
                          <Link href={href} className="block truncate font-semibold hover:text-primary">
                            {title}
                          </Link>
                        ) : (
                          <p className="truncate font-semibold">{title}</p>
                        )}
                        {iconValue && <p className="text-xs text-muted-foreground">{iconValue.text}</p>}
                      </div>
                    </div>
                    {e.workflow && <StateBadge workflow={e.workflow} state={row.state} audience={ctx.audience} />}
                  </div>
                  <dl className="grid gap-1.5 text-sm">
                    {(block.fields ?? []).filter((f: string) => f !== block.iconField).map((f: string) => (
                      <div key={f} className="flex items-center justify-between gap-3">
                        <dt className="text-muted-foreground">{fieldLabel(e.fields[f], f)}</dt>
                        <dd className="truncate text-right">
                          <FieldValue entity={e} name={f} row={row} audience={ctx.audience} />
                        </dd>
                      </div>
                    ))}
                  </dl>
                  {(canEdit || canRemove || acts.length > 0) && (
                    <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-border/70 pt-3">
                      {canEdit && (
                        <Button size="sm" variant="outline" className="rounded-lg" onClick={() => setEditing(row)}>
                          <Pencil className="mr-1.5 h-3.5 w-3.5" /> {t('common.edit')}
                        </Button>
                      )}
                      {canRemove && (
                        <Button size="sm" variant="ghost" className="text-danger" onClick={() => remove(row)}>
                          <Trash2 className="mr-1.5 h-3.5 w-3.5" /> {t('common.delete')}
                        </Button>
                      )}
                      <ActionButtons actions={acts} row={row} runner={runner} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </QueryState>
      {runner.element}
      <EntityFormDialog entity={e} open={creating} onOpenChange={setCreating} />
      <EntityFormDialog entity={e} open={!!editing} onOpenChange={(v) => !v && setEditing(null)} record={editing} />
    </Panel>
  );
}

// ── one record ────────────────────────────────────────────────────────────────

export function RecordBlock({ block, ctx }: BlockProps) {
  const e = recordEntity(ctx, block.record);
  const row = ctx.records[block.record];
  const roles = useRoles();
  const [editing, setEditing] = React.useState(false);
  if (!e || !row) return null;
  const canEdit = block.edit && hasAny(roles, e.access.update);
  const sections: { title?: string; icon?: string; fields: string[] }[] = block.sections ?? [{ fields: e.list }];
  const header = block.header;
  const facts: string[] = header?.facts ?? [];
  return (
    <Panel
      title={header ? <span className="text-lg">{interpolate(`{${header.title}}`, {}, row) || recordLabel(row, e.labelFields)}</span> : block.title}
      description={header?.subtitle ? <FieldValue entity={e} name={header.subtitle} row={row} audience={ctx.audience} /> : undefined}
      icon={header ? SPEC.labels.entities[e.name]?.icon : undefined}
      actions={
        (header?.state && e.workflow) || canEdit ? (
          <>
            {header?.state && e.workflow && <StateBadge workflow={e.workflow} state={row.state} audience={ctx.audience} />}
            {canEdit && (
              <Button size="sm" variant="outline" className="rounded-lg" onClick={() => setEditing(true)}>
                <Pencil className="mr-1.5 h-3.5 w-3.5" /> {t('common.edit')}
              </Button>
            )}
          </>
        ) : undefined
      }
    >
      {facts.length > 0 && (
        <dl className={cn('-mx-5 -mt-5 mb-6 grid divide-border/70 border-b border-border/70 bg-muted/30', facts.length > 2 ? 'grid-cols-2 sm:grid-cols-4 sm:divide-x' : 'grid-cols-2 divide-x')}>
          {facts.map((f) => (
            <div key={f} className="min-w-0 px-5 py-4">
              <dt className="text-xs text-muted-foreground">{fieldLabel(e.fields[f], f)}</dt>
              <dd className="mt-1 truncate text-base font-semibold">
                <FieldValue entity={e} name={f} row={row} audience={ctx.audience} />
              </dd>
            </div>
          ))}
        </dl>
      )}
      <div className="grid gap-7">
        {sections.map((s, i) => (
          <div key={i}>
            {s.title && (
              <h3 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                {s.icon && <Icon name={s.icon} className="h-3.5 w-3.5" />}
                {s.title}
              </h3>
            )}
            <dl className="grid gap-x-8 gap-y-3.5 sm:grid-cols-2">
              {s.fields.map((f) => (
                <div key={f} className="min-w-0">
                  <dt className="text-xs text-muted-foreground">{fieldLabel(e.fields[f], f)}</dt>
                  <dd className="mt-0.5 text-sm">
                    <FieldValue entity={e} name={f} row={row} audience={ctx.audience} />
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
      <EntityFormDialog entity={e} open={editing} onOpenChange={setEditing} record={row} />
    </Panel>
  );
}

export function RelatedBlock({ block, ctx }: BlockProps) {
  const parent = ctx.records[block.record];
  const parentEntity = recordEntity(ctx, block.record);
  const roles = useRoles();
  const runner = useActionRunner();
  const router = useRouter();
  if (!parent || !parentEntity) return null;
  if (block.entity && block.via) {
    const child = entityOf(block.entity);
    const via = child.fields[block.via];
    return (
      <EntityTable
        entityName={block.entity}
        columns={block.columns}
        baseParams={{ [via?.fk ?? `${block.via}Id`]: parent.id }}
        rowLink={block.rowLink}
        rowActions={block.rowActions}
        create={block.create}
        empty={block.empty}
        ctx={ctx}
        title={block.title}
      />
    );
  }
  // include mode: rows already came with the parent's detail
  const rows: any[] = Array.isArray(parent[block.include]) ? parent[block.include] : parent[block.include] ? [parent[block.include]] : [];
  const child = SPEC.entities[SPEC.includes[parentEntity.name]?.[block.include] ?? ''];
  if (!child) return null;
  return (
    <Panel attrs={lp('frame')} title={block.title} bodyClassName="p-0">
      {rows.length === 0 ? (
        <div className="p-5">
          <EmptyNote icon={SPEC.labels.entities[child.name]?.icon}>{block.empty ?? t('related.empty')}</EmptyNote>
        </div>
      ) : (
        // Flush in the card, styled like EntityTable's rows.
        <div className="overflow-x-auto">
          <Table>
            <TableHeader {...lp('head')}>
              <TableRow className="border-b border-border/70 bg-muted/40 hover:bg-muted/40">
                {block.columns.map((c: string, ci: number) => (
                  <TableHead key={c} data-studio={ctx.lists && `${ctx.lists}/columns/${ci}`} className={cn('h-10 whitespace-nowrap text-xs font-medium uppercase tracking-wide text-muted-foreground', ci === 0 && 'pl-5')}>
                    {fieldLabel(child.fields[c], c)}
                  </TableHead>
                ))}
                {block.rowActions && <TableHead className="w-10 pr-5" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => {
                const href = linkFor(block.rowLink, row, { params: ctx.params });
                const acts = rowActions(child.name, row, roles, block.rowActions);
                return (
                  <TableRow key={row.id} className={cn('h-14 border-border/60 last:border-0', href && 'cursor-pointer')} onClick={() => href && router.push(href)}>
                    {block.columns.map((c: string, ci: number) => (
                      <TableCell key={c} className={cn(ci === 0 && 'pl-5')}>
                        <RowLink href={ci === 0 ? href : undefined}>
                          <FieldValue entity={child} name={c} row={row} audience={ctx.audience} />
                        </RowLink>
                      </TableCell>
                    ))}
                    {block.rowActions && (
                      <TableCell onClick={(ev) => ev.stopPropagation()} className="pr-5">
                        <ActionButtons actions={acts} row={row} runner={runner} />
                      </TableCell>
                    )}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
      {runner.element}
    </Panel>
  );
}

export function FormBlock({ block, ctx }: BlockProps) {
  const e = entityOf(block.entity);
  const router = useRouter();
  const record = block.mode === 'edit' && block.record ? ctx.records[block.record] : undefined;
  // `sections` and `aside` draw their own structure: no card around them
  const layout = (block.layout ?? 'columns') as FormLayout;
  return (
    <Panel bare={layout === 'sections' || layout === 'aside'} title={block.title ?? (record ? t('record.edit', { entity: e.label }) : t('record.new', { entity: e.label }))}>
      <EntityForm
        layout={layout}
        key={record ? undefined : JSON.stringify(ctx.query)}
        entity={e}
        record={record}
        fields={block.fields}
        studio={ctx.lists}
        given={record ? undefined : ctx.query}
        onSaved={(row) => {
          if (block.onSuccess?.toast) toast.success(block.onSuccess.toast);
          const href = block.onSuccess?.page ? linkFor({ page: block.onSuccess.page }, row, { params: ctx.params }) : undefined;
          if (href) router.push(href);
        }}
      />
    </Panel>
  );
}

// ── dashboards ────────────────────────────────────────────────────────────────

function useSummary(entityName: string, params: Record<string, unknown>, enabled = true) {
  return useQuery({ queryKey: ['summary', entityName, params], queryFn: () => api.summary(entityName, params), enabled });
}

function metricValue(data: any, metric: string): number {
  if (!data) return 0;
  if (metric === 'total') return data.total ?? 0;
  const [kind, field, value] = metric.split('.');
  if (kind === 'sum') return data.sum?.[field] ?? 0;
  if (kind === 'avg') return data.avg?.[field] ?? 0;
  if (kind === 'by') return value ? (data.by?.[field]?.[value] ?? 0) : Object.values(data.by?.[field] ?? {}).reduce((s: number, n: any) => s + Number(n), 0);
  return 0;
}

export function KpiBlock({ block }: BlockProps) {
  const e = entityOf(block.entity);
  const compare = !!block.compare && !!block.period && block.period !== 'all';
  const params = { period: block.period, ...(block.filter?.state ? { state: block.filter.state.join(',') } : {}), ...(compare ? { compare: '1' } : {}) };
  const q = useSummary(e.name, params);
  const v = metricValue(q.data, block.metric);
  const prev = compare && q.data?.previous ? metricValue({ ...q.data.previous, by: {}, avg: {} }, block.metric) : undefined;
  const delta = prev !== undefined && prev > 0 ? Math.round(((v - prev) / prev) * 100) : prev === 0 && v > 0 ? 100 : undefined;
  const href = block.link ? linkFor({ page: block.link }, null) : undefined;
  const tone = (block.tone ?? 'primary') as keyof typeof TONE_CHIP;
  const period = block.period && block.period !== 'all' ? (block.period === 'today' ? t('kpi.today') : tn('kpi.lastDays', parseInt(block.period, 10))) : t('kpi.allTime');
  const body = (
    <div className={cn('group h-full rounded-2xl border border-border/70 bg-card p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-all', href && 'hover:-translate-y-0.5 hover:shadow-[0_14px_34px_-22px_rgba(16,24,40,0.4)]')}>
      <div className="flex items-start justify-between gap-3">
        <p className="text-[13px] font-medium text-muted-foreground">{block.title}</p>
        {block.icon && (
          <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', TONE_CHIP[tone])}>
            <Icon name={block.icon} className="h-[18px] w-[18px]" />
          </span>
        )}
      </div>
      <p className="mt-2 text-[28px] font-semibold leading-none tabular-nums tracking-tight">
        {q.isLoading ? <Spinner /> : q.error ? '—' : block.format === 'money' ? formatMoney(v) : v.toLocaleString(SPEC.app.locale)}
      </p>
      <p className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {delta !== undefined && (
          <span className={cn('inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-semibold', delta >= 0 ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger')}>
            {delta >= 0 ? '↑' : '↓'} {Math.abs(delta)}%
          </span>
        )}
        <span>{delta !== undefined ? t('kpi.vsPrevious', { period }) : period}</span>
      </p>
    </div>
  );
  return href ? (
    <Link href={href} className="block h-full rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-ring">
      {body}
    </Link>
  ) : (
    body
  );
}

/** Fixed categorical order (theme tokens) — a value keeps its colour whatever else is in the data. */
const CHART_COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)'];

export function ChartBlock({ block, ctx }: BlockProps) {
  const e = entityOf(block.entity);
  const [, field] = String(block.metric).split('.');
  const q = useSummary(e.name, { period: block.period, ...(block.filter?.state ? { state: block.filter.state.join(',') } : {}) });
  const counts: Record<string, number> = q.data?.by?.[field] ?? {};
  const label = (k: string) => (field === 'state' ? stateLabel(e.workflow, k, ctx.audience).text : e.fields[field]?.type === 'enum' ? enumLabel(e.name, field, k).text : humanize(k));
  // Declared order (lifecycle states / enum values), so categories never reshuffle between periods.
  const domain: string[] = field === 'state' ? (SPEC.workflows[e.workflow ?? '']?.states ?? []) : (e.fields[field]?.values ?? []);
  const keys = [...domain, ...Object.keys(counts).filter((k) => !domain.includes(k))];
  const entries = keys.map((k) => [k, counts[k] ?? 0] as const).filter(([, n]) => n > 0);
  const total = entries.reduce((s, [, n]) => s + n, 0);
  // Part-to-whole reads as a donut only for a handful of categories; more become a bar list.
  const donut = block.kind === 'donut' && keys.length <= CHART_COLORS.length;
  return (
    <Panel title={block.title}>
      <QueryState query={q}>
        {entries.length === 0 ? (
          <EmptyNote>{t('chart.empty')}</EmptyNote>
        ) : donut ? (
          <DonutChart segments={entries.map(([k, n]) => ({ label: label(k), value: n, color: CHART_COLORS[keys.indexOf(k)] }))} centerValue={total} centerLabel={t('chart.total')} />
        ) : (
          <BarList data={entries.map(([k, n]) => ({ label: label(k), value: n, hint: `${Math.round((n / total) * 100)}%` }))} />
        )}
      </QueryState>
    </Panel>
  );
}

export function StatsBlock({ block, ctx }: BlockProps) {
  const wf = SPEC.workflows[block.workflow];
  const q = useSummary(wf?.entity ?? '', {}, !!wf);
  if (!wf) return null;
  const by: Record<string, number> = q.data?.by?.state ?? {};
  return (
    <Panel title={block.title ?? wf.label}>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {wf.states.map((s) => {
          const l = stateLabel(wf.name, s, ctx.audience);
          return (
            <div key={s} className="rounded-lg border border-border p-3">
              <ToneBadge tone={l.tone}>{l.text}</ToneBadge>
              <p className="mt-2 text-2xl font-semibold tabular-nums">{q.isLoading ? '…' : (by[s] ?? 0)}</p>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

export function QueueBlock({ block, ctx }: BlockProps) {
  const e = entityOf(block.entity);
  const roles = useRoles();
  const runner = useActionRunner();
  const params = { state: block.filter.state?.join(','), ...filterParams(e, block.filter.where, ctx), limit: block.limit ?? 8, sort: e.dateField ? `${e.dateField}:asc` : 'createdAt:asc' };
  const q = useQuery({ queryKey: ['list', e.name, params], queryFn: () => api.list(e.name, params) });
  const rows = q.data?.data ?? [];
  const actionOpts = { transitions: block.actions === true ? (true as const) : Array.isArray(block.actions) ? block.actions : undefined, procedures: block.procedures };
  return (
    <Panel
      title={block.title}
      icon={SPEC.labels.entities[e.name]?.icon}
      actions={q.data && q.data.total > 0 ? <span className="rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-semibold text-primary tabular-nums">{tn('queue.waiting', q.data.total)}</span> : undefined}
      bodyClassName="px-3 py-2"
    >
      <QueryState query={q}>
        {rows.length === 0 ? (
          <div className="p-2">
            <EmptyNote icon="CircleCheck">{block.empty ?? t('queue.empty')}</EmptyNote>
          </div>
        ) : (
          <ul className="divide-y divide-border/60">
            {rows.map((row: any) => {
              const href = linkFor(block.rowLink, row, { params: ctx.params });
              const acts = rowActions(e.name, row, roles, actionOpts);
              // A relation title (an appointment's patient, …) reads as that record's label.
              const raw = block.titleField ? readPath(row, block.titleField) : undefined;
              const rel = block.titleField ? e.fields[block.titleField] : undefined;
              const title =
                raw && typeof raw === 'object'
                  ? recordLabel(raw, rel?.type === 'relation' ? entityOf(rel.target!).labelFields : [])
                  : String(raw ?? recordLabel(row, e.labelFields));
              // The row's state as an icon chip (an order number makes a poor initials avatar);
              // a spec without state or entity icons gets initials instead.
              const st = e.workflow ? stateLabel(e.workflow, row.state, ctx.audience) : undefined;
              const icon = st?.icon ?? SPEC.labels.entities[e.name]?.icon;
              return (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl px-2 py-3 transition-colors hover:bg-muted/40">
                  <div className="flex min-w-0 items-center gap-3">
                    {icon ? (
                      <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', st ? TONE_CHIP[st.tone] : 'bg-primary-soft text-primary')}>
                        <Icon name={icon} className="h-4 w-4" />
                      </span>
                    ) : (
                      <Avatar name={title} size="sm" className="rounded-xl" />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        {href ? (
                          <Link href={href} className="font-medium hover:underline">
                            {title}
                          </Link>
                        ) : (
                          <span className="font-medium">{title}</span>
                        )}
                        {e.workflow && <StateBadge workflow={e.workflow} state={row.state} audience={ctx.audience} />}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        {(block.fields ?? []).map((f: string) => (
                          <span key={f} className="inline-flex max-w-[320px] items-center gap-1 truncate">
                            <span>{fieldLabel(e.fields[f], f)}:</span>
                            <span className="text-foreground">
                              <FieldValue entity={e} name={f} row={row} audience={ctx.audience} />
                            </span>
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                  <ActionButtons actions={acts} row={row} runner={runner} />
                </li>
              );
            })}
          </ul>
        )}
      </QueryState>
      {runner.element}
    </Panel>
  );
}

export function DiagramBlock({ block }: BlockProps) {
  const [current, setCurrent] = React.useState<string>(block.workflows[0]);
  const wf = SPEC.workflows[current];
  const q = useSummary(wf?.entity ?? '', {}, !!wf);
  if (!wf) return null;
  const machine = {
    name: wf.name,
    subject: wf.entity,
    initial: wf.initial,
    states: wf.states,
    final: wf.final,
    transitions: wf.transitions.map((t) => ({ action: t.action, from: t.from, to: t.to, roles: t.roles.length ? t.roles : ['SYSTEM'] })),
  };
  return (
    <Panel title={block.title ?? t('diagram.title')}>
      {block.workflows.length > 1 && (
        <Tabs value={current} onValueChange={setCurrent} className="mb-3">
          <TabsList className="flex h-auto flex-wrap justify-start">
            {block.workflows.map((w: string) => (
              <TabsTrigger key={w} value={w}>
                {SPEC.workflows[w]?.label ?? w}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      )}
      <div className="h-[560px] overflow-hidden rounded-lg border border-border">
        <WorkflowDiagram key={wf.name} machine={machine} moduleName={SPEC.app.name} counts={q.data?.by?.state} />
      </div>
      <h3 className="mb-3 mt-6 text-sm font-semibold">{t('diagram.steps')}</h3>
      <ul className="grid gap-3 md:grid-cols-2">
        {wf.transitions.map((tr) => (
          <TransitionCard key={tr.action} workflow={wf.name} tr={tr} />
        ))}
      </ul>
    </Panel>
  );
}

function effectText(x: EffectSpec): string {
  const v = x as any;
  switch (x.kind) {
    case 'set':
      return t('diagram.effect.set', { fields: v.fields.join(', ') });
    case 'create':
      return t('diagram.effect.create', { entity: v.entity });
    case 'update':
      return t('diagram.effect.update', { entity: v.entity });
    case 'adjust':
      return t('diagram.effect.adjust', { entity: v.entity, field: v.field });
    case 'aggregate':
      return t('diagram.effect.aggregate', { entity: v.entity, fields: v.fields.join(', ') });
    case 'transition':
      return t('diagram.effect.transition', { entity: v.entity, action: v.action });
    case 'notify':
      return t('diagram.effect.notify', { title: v.title });
    default:
      return humanize(x.kind);
  }
}

/** One transition: who fires it, from → to, what must hold, and what it does. */
function TransitionCard({ workflow, tr }: { workflow: string; tr: TransitionSpec }) {
  // what the server refuses the transition with, in the manifest's own words
  const checks = [
    ...(tr.note === 'required' ? [t('diagram.rule.note')] : []),
    ...(tr.requireFields?.length ? [t('diagram.rule.fields', { fields: tr.requireFields.join(', ') })] : []),
    ...(tr.rules ?? []),
  ];
  const timeout = tr.timeout ? t('diagram.timeout', { after: tr.timeout }) : undefined;
  const then = (tr.effects ?? []).map(effectText);
  return (
    <li className="rounded-xl border border-border/70 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="text-sm font-semibold">{tr.label}</p>
        <p className="text-xs text-muted-foreground">{tr.roles.length ? t('diagram.by', { roles: tr.roles.map(roleLabel).join(', ') }) : (timeout ?? t('diagram.automatic'))}</p>
      </div>
      {timeout && tr.roles.length > 0 && <p className="mt-1 text-xs text-muted-foreground">{timeout}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {tr.from.map((s) => (
          <StateBadge key={s} workflow={workflow} state={s} />
        ))}
        <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
        <StateBadge workflow={workflow} state={tr.to} />
      </div>
      {checks.length > 0 && (
        <div className="mt-3">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{t('diagram.checks')}</p>
          <ul className="mt-1 grid gap-1 text-[13px]">
            {checks.map((r) => (
              <li key={r} className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden /> {r}
              </li>
            ))}
          </ul>
        </div>
      )}
      {then.length > 0 && (
        <div className="mt-3">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{t('diagram.then')}</p>
          <ul className="mt-1 grid gap-1 text-[13px]">
            {then.map((r) => (
              <li key={r} className="flex items-start gap-2">
                <Zap className="mt-0.5 h-3.5 w-3.5 shrink-0 text-info" aria-hidden /> {r}
              </li>
            ))}
          </ul>
        </div>
      )}
    </li>
  );
}

export function ErdBlock({ block }: BlockProps) {
  return (
    <Panel title={block.title ?? t('erd.title')}>
      <div className="h-[640px] overflow-hidden rounded-lg border border-border">
        <ErdDiagram doc={SPEC.erd} />
      </div>
    </Panel>
  );
}

const STAFF_COLUMNS = ['name', 'email', 'role', 'status', 'joined'] as const;
type StaffColumn = (typeof STAFF_COLUMNS)[number];

/** The staff accounts (the roles marked staff), from GET /<app>/staff — admins only. */
export function StaffUsersBlock({ block, ctx }: BlockProps) {
  const [q, setQ] = React.useState('');
  const query = useQuery({ queryKey: ['staff'], queryFn: api.staff });
  const columns: StaffColumn[] = block.columns ?? [...STAFF_COLUMNS];
  const needle = q.trim().toLowerCase();
  const rows = (query.data ?? []).filter(
    (u) => (!block.show || block.show.includes(u.role)) && (!needle || `${u.firstName} ${u.lastName} ${u.email}`.toLowerCase().includes(needle)),
  );
  const head: Record<StaffColumn, string> = { name: t('staff.name'), email: t('staff.email'), role: t('staff.role'), status: t('staff.status'), joined: t('staff.joined') };
  const cell = (u: StaffUser, c: StaffColumn) => {
    const name = `${u.firstName} ${u.lastName}`.trim() || u.email;
    if (c === 'name')
      return (
        <span className="flex items-center gap-3">
          <Avatar name={name} size="sm" />
          <span className="font-medium">{name}</span>
        </span>
      );
    if (c === 'email') return <span className="text-muted-foreground">{u.email}</span>;
    if (c === 'role') return <ToneBadge tone={u.role === 'ADMIN' ? 'primary' : 'neutral'}>{roleLabel(u.role)}</ToneBadge>;
    if (c === 'status') return <ToneBadge tone={u.isActive ? 'success' : 'muted'}>{u.isActive ? t('staff.active') : t('staff.inactive')}</ToneBadge>;
    return <span className="tabular-nums text-muted-foreground">{formatDate(u.createdAt)}</span>;
  };
  const search = block.search !== false && (
    <div className="relative">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input value={q} onChange={(ev) => setQ(ev.target.value)} placeholder={t('staff.search')} className="h-9 w-56 rounded-lg pl-9" aria-label={t('staff.search')} />
    </div>
  );
  return (
    <Panel attrs={lp('frame')} title={block.title} description={block.description} actions={block.title ? search : undefined} bodyClassName="p-0">
      {!block.title && search && <div className="flex justify-end px-5 pt-4">{search}</div>}
      <QueryState query={query}>
        {rows.length === 0 ? (
          <div className="p-5">
            <EmptyNote>{block.empty ?? t('staff.empty')}</EmptyNote>
          </div>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <Table>
              <TableHeader {...lp('head')}>
                <TableRow className="border-y border-border/70 bg-muted/40 hover:bg-muted/40">
                  {columns.map((c, ci) => (
                    <TableHead key={c} data-studio={block.columns && ctx.lists && `${ctx.lists}/columns/${ci}`} className={cn('h-10 whitespace-nowrap text-xs font-medium uppercase tracking-wide text-muted-foreground', ci === 0 && 'pl-5')}>
                      {head[c]}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((u) => (
                  <TableRow key={u.id} className="h-14 border-border/60">
                    {columns.map((c, ci) => (
                      <TableCell key={c} className={cn(ci === 0 && 'pl-5')}>
                        {cell(u, c)}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </QueryState>
    </Panel>
  );
}

// ── workflow ──────────────────────────────────────────────────────────────────

export function WorkflowActionsBlock({ block, ctx }: BlockProps) {
  const e = recordEntity(ctx, block.record);
  const row = ctx.records[block.record];
  const runner = useActionRunner();
  const { query, actions } = useRecordActions(e?.name ?? '', row, { procedures: block.procedures, exclude: block.exclude });
  if (!e || !row) return null;
  const enabled = actions.filter((a) => a.enabled);
  const disabled = actions.filter((a) => !a.enabled);
  return (
    <Panel title={block.title ?? t('workflowActions.title')} icon={Zap}>
      {query.isLoading ? (
        <Spinner />
      ) : actions.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <CircleCheck className="h-4 w-4 text-success" /> {t('workflowActions.empty')}
        </p>
      ) : (
        <div className="grid gap-4">
          {enabled.length > 0 && <ActionButtons actions={enabled} row={row} runner={runner} size="default" className="grid [&>*]:w-full" />}
          {disabled.length > 0 && (
            <ul className="grid gap-2 border-t border-border/70 pt-4 text-xs text-muted-foreground">
              {disabled.map((a) => (
                <li key={a.name} className="flex items-start gap-2">
                  <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    <span className="font-medium text-foreground/80">{a.label}</span> — {a.reason}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {runner.element}
    </Panel>
  );
}

export function TimelineBlock({ block, ctx }: BlockProps) {
  const e = recordEntity(ctx, block.record);
  const row = ctx.records[block.record];
  const q = useQuery({ queryKey: ['history', e?.name, row?.id], queryFn: () => api.history(e!.name, row.id), enabled: !!e && !!row });
  if (!e || !row) return null;
  const wf = SPEC.workflows[block.workflow];
  const label = (action: string) => (action === 'create' || action === 'seed' ? t('timeline.created') : (wf?.transitions.find((x) => x.action === action)?.label ?? humanize(action)));
  // "paymentFlow.capture:<id>" → "Payment flow · Capture"
  const causeText = (cause: string) => {
    const [ref] = cause.split(':');
    const [wfName, action] = ref.split('.');
    const other = SPEC.workflows[wfName];
    return other ? `${other.label} · ${other.transitions.find((x) => x.action === action)?.label ?? humanize(action ?? '')}` : humanize(ref);
  };
  const events: any[] = (q.data ?? []).slice().reverse();
  return (
    <Panel title={block.title ?? t('timeline.title')} icon={History}>
      <QueryState query={q} empty={t('timeline.empty')}>
        <ol className="relative">
          {events.map((ev, i) => {
            const l = stateLabel(wf?.name, ev.to, ctx.audience);
            return (
              <li key={ev.id} className="relative flex gap-4 pb-6 last:pb-0">
                {i < events.length - 1 && <span className="absolute bottom-0 left-[17px] top-10 w-px bg-border" aria-hidden />}
                <span className={cn('relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ring-4 ring-card', TONE_CHIP[l.tone])}>
                  <Icon name={l.icon} fallback={CircleDot} />
                </span>
                <div className="min-w-0 flex-1 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold">{label(ev.action)}</span>
                    <StateBadge workflow={wf?.name} state={ev.to} audience={ctx.audience} />
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {formatDateTime(ev.createdAt)} · {ev.self ? t('timeline.you') : ev.actorName}
                    {ctx.audience === 'staff' && ev.cause && ev.cause !== 'checkout' ? ` · ${t('timeline.triggeredBy', { cause: causeText(String(ev.cause)) })}` : ''}
                  </p>
                  {block.showNotes && ev.note && <p className="mt-2 rounded-xl bg-muted/70 px-3 py-2 text-[13px]">{ev.note}</p>}
                </div>
              </li>
            );
          })}
        </ol>
      </QueryState>
    </Panel>
  );
}

export function ProcedureFormBlock({ block, ctx }: BlockProps) {
  const p = SPEC.procedures[block.procedure];
  const row = block.record ? ctx.records[block.record] : undefined;
  const qc = useQueryClient();
  const roles = useRoles();
  const controls = React.useMemo(() => (p?.input ?? []).map(controlFromInput), [p]);
  const [values, setValues] = React.useState<Record<string, any>>(() => {
    const init: Record<string, any> = Object.fromEntries(controls.map((c) => [c.name, initialValue(c as never)]));
    if (row) for (const c of controls) if (row[c.name] !== undefined && init[c.name] === undefined) init[c.name] = row[c.name];
    return init;
  });
  const [problem, setProblem] = React.useState<string>();
  const [busy, setBusy] = React.useState(false);
  if (!p || !hasAny(roles, p.roles)) return null;
  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const missing = missingRequired(controls, values);
    if (missing) return setProblem(missing);
    setBusy(true);
    setProblem(undefined);
    try {
      if (p.entity) await api.runRow(p.entity, row.id, p.kebab, values);
      else await api.runCollection(p.kebab, values);
      toast.success(p.successToast ?? t('action.done', { action: p.label }));
      await qc.invalidateQueries();
      if (p.entity) setValues(Object.fromEntries(controls.map((c) => [c.name, initialValue(c as never)])));
    } catch (err) {
      setProblem(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel title={block.title ?? p.label}>
      <form onSubmit={submit} className="grid gap-4">
        {controls.map((c) => (
          <FieldInput key={c.name} c={c} value={values[c.name]} record={row} onChange={(v) => setValues((s) => ({ ...s, [c.name]: v }))} />
        ))}
        {problem && <p className="text-sm text-danger">{problem}</p>}
        <div>
          <Button type="submit" disabled={busy}>
            {busy && <Spinner className="mr-2 h-4 w-4" />}
            {block.submitLabel ?? p.label}
          </Button>
        </div>
      </form>
    </Panel>
  );
}

export function NotificationsBlock({ block }: BlockProps) {
  const qc = useQueryClient();
  const router = useRouter();
  const q = useQuery({ queryKey: ['notifications', block.limit ?? 30], queryFn: () => api.notifications({ limit: block.limit ?? 30 }) });
  const rows = q.data?.data ?? [];
  const open = async (n: any) => {
    if (!n.readAt) await api.markRead(n.id).catch(() => undefined);
    await qc.invalidateQueries({ queryKey: ['notifications'] });
    await qc.invalidateQueries({ queryKey: ['unread'] });
    if (n.link) router.push(n.link);
  };
  return (
    <Panel
      title={block.title ?? t('notifications.title')}
      icon={Bell}
      bodyClassName="px-3 py-2"
      actions={
        rows.some((n: any) => !n.readAt) ? (
          <Button
            size="sm"
            variant="ghost"
            className="rounded-lg text-primary"
            onClick={async () => {
              await api.markAllRead();
              await qc.invalidateQueries();
            }}
          >
            <CheckCheck className="mr-1.5 h-4 w-4" /> {t('notifications.markAllRead')}
          </Button>
        ) : undefined
      }
    >
      <QueryState query={q}>
        {rows.length === 0 ? (
          <div className="p-2">
            <EmptyNote icon={Bell}>{t('notifications.empty')}</EmptyNote>
          </div>
        ) : (
          <ul className="grid gap-0.5">
            {rows.map((n: any) => (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => open(n)}
                  className={cn('flex w-full items-start gap-3 rounded-xl px-3 py-3 text-left outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring', !n.readAt && 'bg-primary-soft/40')}
                >
                  <span className={cn('mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full', n.readAt ? 'bg-muted text-muted-foreground' : 'bg-primary-soft text-primary')}>
                    <Bell className="h-3.5 w-3.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cn('block text-sm leading-snug', !n.readAt && 'font-semibold')}>{n.title}</span>
                    {n.body && <span className="mt-0.5 block text-[13px] text-muted-foreground">{n.body}</span>}
                  </span>
                  <span className="shrink-0 pt-0.5 text-xs text-muted-foreground">{timeAgo(n.createdAt)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </QueryState>
    </Panel>
  );
}

export { fromProcedure };
