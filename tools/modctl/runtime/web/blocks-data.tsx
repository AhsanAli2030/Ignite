'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowDown, ArrowUp, Bell, CheckCheck, ChevronLeft, ChevronRight, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DonutChart } from '@/components/charts/donut-chart';
import { BarList } from '@/components/charts/bar-list';
import { WorkflowDiagram } from '@/components/workflow/workflow-diagram';
import { ErdDiagram } from '@/components/erd/erd-diagram';
import { UsersTable } from '@/components/admin/users-table';
import { cn } from '@/lib/utils';
import { ActionButtons, rowActions, RowActionsMenu, useActionRunner, useRecordActions, fromProcedure } from './actions';
import { api, errorMessage } from './api';
import { enumLabel, fieldLabel, formatDateTime, formatMoney, interpolate, recordLabel, stateLabel, timeAgo, humanize } from './format';
import { EntityForm, EntityFormDialog } from './forms';
import { controlFromInput, FieldInput, initialValue, missingRequired, RelationSelect } from './inputs';
import { entity as entityOf, hasAny, linkFor, readPath, recordEntity, SPEC } from './spec';
import type { BlockSpec, EntitySpec, PageCtx } from './types';
import { EmptyNote, FieldValue, Panel, QueryState, Spinner, StateBadge, ToneBadge, useRoles } from './ui';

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
  const t = o.tabs?.[tab];
  const limit = o.limit ?? o.pageSize ?? 20;
  const params: Record<string, unknown> = {
    ...o.baseParams,
    ...(t?.state ? { state: t.state.join(',') } : {}),
    ...filterParams(e, t?.where, o.ctx),
    ...(dq ? { q: dq } : {}),
    ...facetValues,
    sort,
    page: o.limit ? 1 : page,
    limit,
  };
  const query = useQuery({ queryKey: ['list', e.name, params], queryFn: () => api.list(e.name, params) });
  const columns = (o.columns ?? e.list).filter((c) => c === 'state' || c === 'createdAt' || c === 'updatedAt' || e.fields[c]);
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
    if (!window.confirm(`Delete this ${e.label.toLowerCase()}?`)) return;
    try {
      await api.remove(e.name, row.id);
      toast.success(`${e.label} deleted`);
      await qc.invalidateQueries();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
  const hasRowMenu = !!o.rowActions || canEdit || canRemove;
  const toolbar = (
    <div className="flex flex-wrap items-center gap-2">
      {o.search && e.search && (
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(ev) => (setQ(ev.target.value), setPage(1))} placeholder="Search…" className="h-8 w-48 pl-8" />
        </div>
      )}
      {(o.facets ?? []).map((name) => {
        const f = e.fields[name];
        if (!f) return null;
        const key = f.type === 'relation' ? f.fk! : name;
        if (f.type === 'relation') {
          return (
            <div key={name} className="w-48">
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
            <SelectTrigger className="h-8 w-44">
              <SelectValue placeholder={f.label} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">All · {f.label.toLowerCase()}</SelectItem>
              {values.map((v) => (
                <SelectItem key={v} value={v}>
                  {f.type === 'boolean' ? `${f.label}: ${v === 'true' ? 'yes' : 'no'}` : enumLabel(e.name, name, v).text}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        );
      })}
      {canCreate && (
        <Button size="sm" onClick={() => setCreating(true)}>
          <Plus className="mr-1.5 h-4 w-4" /> New {e.label.toLowerCase()}
        </Button>
      )}
    </div>
  );
  return (
    <Panel title={o.title} description={o.description} actions={o.title ? toolbar : undefined} bare={o.bare}>
      {!o.title && (o.search || o.facets?.length || canCreate) ? <div className="mb-3 flex justify-end">{toolbar}</div> : null}
      {o.tabs && (
        <Tabs value={String(tab)} onValueChange={(v) => (setTab(Number(v)), setPage(1))} className="mb-3">
          <TabsList className="flex h-auto flex-wrap justify-start">
            {o.tabs.map((tb, i) => (
              <TabsTrigger key={tb.label} value={String(i)}>
                {tb.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      )}
      <QueryState query={query}>
        {rows.length === 0 ? (
          <EmptyNote>{o.empty ?? `No ${e.plural.toLowerCase()} yet.`}</EmptyNote>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  {columns.map((c) => {
                    const [sf, sd] = (sort ?? '').split(':');
                    const sortable = e.sortable.includes(c);
                    return (
                      <TableHead key={c} className={cn('whitespace-nowrap', sortable && 'cursor-pointer select-none hover:text-foreground')} onClick={() => sortBy(c)}>
                        <span className="inline-flex items-center gap-1">
                          {fieldLabel(e.fields[c], c)}
                          {sf === c && (sd === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
                        </span>
                      </TableHead>
                    );
                  })}
                  {hasRowMenu && <TableHead className="w-10" />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row: any) => {
                  const href = linkFor(o.rowLink, row, { params: o.ctx.params });
                  const acts = rowActions(e.name, row, roles, o.rowActions);
                  return (
                    <TableRow key={row.id} className={cn(href && 'cursor-pointer')} onClick={() => href && router.push(href)}>
                      {columns.map((c) => (
                        <TableCell key={c} className="max-w-[280px] truncate">
                          <FieldValue entity={e} name={c} row={row} audience={o.ctx.audience} />
                        </TableCell>
                      ))}
                      {hasRowMenu && (
                        <TableCell onClick={(ev) => ev.stopPropagation()} className="text-right">
                          <div className="flex items-center justify-end gap-1">
                            {canEdit && (
                              <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Edit" onClick={() => setEditing(row)}>
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                            )}
                            {canRemove && (
                              <Button size="icon" variant="ghost" className="h-8 w-8 text-danger" aria-label="Delete" onClick={() => remove(row)}>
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
          <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
            <span>
              {(page - 1) * limit + 1}–{Math.min(page * limit, total)} of {total}
            </span>
            <div className="flex gap-1">
              <Button size="icon" variant="outline" className="h-7 w-7" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label="Previous page">
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button size="icon" variant="outline" className="h-7 w-7" disabled={page >= pages} onClick={() => setPage((p) => p + 1)} aria-label="Next page">
                <ChevronRight className="h-4 w-4" />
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
    if (!window.confirm(`Delete this ${e.label.toLowerCase()}?`)) return;
    try {
      await api.remove(e.name, row.id);
      toast.success(`${e.label} deleted`);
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
            <Plus className="mr-1.5 h-4 w-4" /> New {e.label.toLowerCase()}
          </Button>
        ) : undefined
      }
      bare={!block.title && !canCreate}
    >
      <QueryState query={query}>
        {rows.length === 0 ? (
          <EmptyNote>{block.empty ?? `No ${e.plural.toLowerCase()} yet.`}</EmptyNote>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {rows.map((row: any) => {
              const href = linkFor(block.rowLink, row, { params: ctx.params });
              const acts = rowActions(e.name, row, roles, block.rowActions);
              return (
                <div key={row.id} className="flex flex-col gap-2 rounded-lg border border-border bg-background p-4">
                  <div className="flex items-start justify-between gap-2">
                    {href ? (
                      <Link href={href} className="font-medium hover:underline">
                        {row[block.titleField] ?? recordLabel(row, e.labelFields)}
                      </Link>
                    ) : (
                      <p className="font-medium">{row[block.titleField] ?? recordLabel(row, e.labelFields)}</p>
                    )}
                    {e.workflow && <StateBadge workflow={e.workflow} state={row.state} audience={ctx.audience} />}
                  </div>
                  <dl className="grid gap-1 text-sm">
                    {(block.fields ?? []).map((f: string) => (
                      <div key={f} className="flex items-center justify-between gap-3">
                        <dt className="text-muted-foreground">{fieldLabel(e.fields[f], f)}</dt>
                        <dd className="truncate text-right">
                          <FieldValue entity={e} name={f} row={row} audience={ctx.audience} />
                        </dd>
                      </div>
                    ))}
                  </dl>
                  {(canEdit || canRemove || acts.length > 0) && (
                    <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
                      {canEdit && (
                        <Button size="sm" variant="outline" onClick={() => setEditing(row)}>
                          <Pencil className="mr-1.5 h-3.5 w-3.5" /> Edit
                        </Button>
                      )}
                      {canRemove && (
                        <Button size="sm" variant="ghost" className="text-danger" onClick={() => remove(row)}>
                          <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Delete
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
  const sections: { title?: string; fields: string[] }[] = block.sections ?? [{ fields: e.list }];
  const header = block.header;
  return (
    <Panel
      title={header ? <span className="text-base">{interpolate(`{${header.title}}`, {}, row) || recordLabel(row, e.labelFields)}</span> : block.title}
      description={header?.subtitle ? <FieldValue entity={e} name={header.subtitle} row={row} audience={ctx.audience} /> : undefined}
      actions={
        <>
          {header?.state && e.workflow && <StateBadge workflow={e.workflow} state={row.state} audience={ctx.audience} />}
          {canEdit && (
            <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
              <Pencil className="mr-1.5 h-3.5 w-3.5" /> Edit
            </Button>
          )}
        </>
      }
    >
      <div className="grid gap-6">
        {sections.map((s, i) => (
          <div key={i}>
            {s.title && <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{s.title}</h3>}
            <dl className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2">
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
    <Panel title={block.title}>
      {rows.length === 0 ? (
        <EmptyNote>{block.empty ?? 'Nothing here yet.'}</EmptyNote>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                {block.columns.map((c: string) => (
                  <TableHead key={c} className="whitespace-nowrap">
                    {fieldLabel(child.fields[c], c)}
                  </TableHead>
                ))}
                {block.rowActions && <TableHead className="w-10" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => {
                const href = linkFor(block.rowLink, row, { params: ctx.params });
                const acts = rowActions(child.name, row, roles, block.rowActions);
                return (
                  <TableRow key={row.id} className={cn(href && 'cursor-pointer')} onClick={() => href && router.push(href)}>
                    {block.columns.map((c: string) => (
                      <TableCell key={c}>
                        <FieldValue entity={child} name={c} row={row} audience={ctx.audience} />
                      </TableCell>
                    ))}
                    {block.rowActions && (
                      <TableCell onClick={(ev) => ev.stopPropagation()}>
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
  return (
    <Panel title={block.title ?? (record ? `Edit ${e.label.toLowerCase()}` : `New ${e.label.toLowerCase()}`)}>
      <EntityForm
        entity={e}
        record={record}
        fields={block.fields}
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
  const params = { period: block.period, ...(block.filter?.state ? { state: block.filter.state.join(',') } : {}) };
  const q = useSummary(e.name, params);
  const v = metricValue(q.data, block.metric);
  const href = block.link ? linkFor({ page: block.link }, null) : undefined;
  const body = (
    <div className="rounded-xl border border-border bg-card p-5 shadow-sm transition-colors hover:border-primary/40">
      <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{block.title}</p>
      <p className="mt-2 text-3xl font-semibold tabular-nums tracking-tight">
        {q.isLoading ? <Spinner /> : q.error ? '—' : block.format === 'money' ? formatMoney(v) : v.toLocaleString(SPEC.app.locale)}
      </p>
      {block.period && block.period !== 'all' && <p className="mt-1 text-xs text-muted-foreground">{block.period === 'today' ? 'Today' : `Last ${block.period}`}</p>}
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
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
          <EmptyNote>No data for this period.</EmptyNote>
        ) : donut ? (
          <DonutChart segments={entries.map(([k, n]) => ({ label: label(k), value: n, color: CHART_COLORS[keys.indexOf(k)] }))} centerValue={total} centerLabel="total" />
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
    <Panel title={block.title} description={q.data ? `${q.data.total} waiting` : undefined}>
      <QueryState query={q}>
        {rows.length === 0 ? (
          <EmptyNote>{block.empty ?? 'Nothing waiting.'}</EmptyNote>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((row: any) => {
              const href = linkFor(block.rowLink, row, { params: ctx.params });
              const acts = rowActions(e.name, row, roles, actionOpts);
              return (
                <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      {href ? (
                        <Link href={href} className="font-medium hover:underline">
                          {String(readPath(row, block.titleField) ?? recordLabel(row, e.labelFields))}
                        </Link>
                      ) : (
                        <span className="font-medium">{String(readPath(row, block.titleField) ?? recordLabel(row, e.labelFields))}</span>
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
    <Panel title={block.title ?? 'Workflows'}>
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
    </Panel>
  );
}

export function ErdBlock({ block }: BlockProps) {
  return (
    <Panel title={block.title ?? 'Data model'}>
      <div className="h-[640px] overflow-hidden rounded-lg border border-border">
        <ErdDiagram doc={SPEC.erd} />
      </div>
    </Panel>
  );
}

export function StaffUsersBlock({ block }: BlockProps) {
  return (
    <Panel title={block.title} bare={!block.title}>
      <UsersTable />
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
    <Panel title={block.title ?? 'Actions'}>
      {query.isLoading ? (
        <Spinner />
      ) : actions.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing to do right now.</p>
      ) : (
        <div className="grid gap-3">
          <ActionButtons actions={enabled} row={row} runner={runner} size="default" />
          {disabled.length > 0 && (
            <ul className="grid gap-1 text-xs text-muted-foreground">
              {disabled.map((a) => (
                <li key={a.name}>
                  <span className="font-medium">{a.label}:</span> {a.reason}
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
  const label = (action: string) => (action === 'create' || action === 'seed' ? 'Created' : (wf?.transitions.find((t) => t.action === action)?.label ?? humanize(action)));
  return (
    <Panel title={block.title ?? 'History'}>
      <QueryState query={q} empty="No history yet.">
        <ol className="relative ml-2 border-l border-border">
          {(q.data ?? [])
            .slice()
            .reverse()
            .map((ev: any) => (
              <li key={ev.id} className="mb-5 ml-5">
                <span className="absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full border-2 border-background bg-primary" />
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium">{label(ev.action)}</span>
                  <StateBadge workflow={wf?.name} state={ev.to} audience={ctx.audience} />
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {formatDateTime(ev.createdAt)} · {ev.self ? 'You' : ev.actorName}
                  {ctx.audience === 'staff' && ev.cause ? ` · automatic (${String(ev.cause).split(':')[0]})` : ''}
                </p>
                {block.showNotes && ev.note && <p className="mt-1 rounded-md bg-muted px-2.5 py-1.5 text-xs">{ev.note}</p>}
              </li>
            ))}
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
      toast.success(p.successToast ?? `${p.label} — done`);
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
      title={block.title ?? 'Notifications'}
      actions={
        <Button
          size="sm"
          variant="outline"
          onClick={async () => {
            await api.markAllRead();
            await qc.invalidateQueries();
          }}
        >
          <CheckCheck className="mr-1.5 h-4 w-4" /> Mark all read
        </Button>
      }
    >
      <QueryState query={q}>
        {rows.length === 0 ? (
          <EmptyNote>
            <Bell className="mx-auto mb-2 h-5 w-5" /> You&apos;re all caught up.
          </EmptyNote>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((n: any) => (
              <li key={n.id}>
                <button type="button" onClick={() => open(n)} className="flex w-full items-start gap-3 py-3 text-left hover:bg-muted/40">
                  <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', n.readAt ? 'bg-transparent' : 'bg-primary')} />
                  <span className="min-w-0 flex-1">
                    <span className={cn('block text-sm', !n.readAt && 'font-medium')}>{n.title}</span>
                    {n.body && <span className="block text-xs text-muted-foreground">{n.body}</span>}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">{timeAgo(n.createdAt)}</span>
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
