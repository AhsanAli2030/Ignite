'use client';

/**
 * Kit element `dataTable`: rows of an entity as a table — columns of row templates and status pills, a link per row (the
 * first cell's, stretched over the row) and an empty state. Below `sm` each row stacks into a card of label: value.
 * Four looks: lined (rules between rows in a frame), cards (a card per row at every width), rows (no frame at all) and
 * grid (a spreadsheet: every cell ruled, row numbers, the head and the first column stay put while it scrolls).
 * `zebra` shades every other row; rows take the app's density.
 *
 * The professional tier, each part opt-in: a search box (`search`), filter menus (`filters`), saved views (`views`),
 * CSV export (`export`), pages (`pageSize`), sorting by a column (a column's `sort`), totals over every row the filters
 * keep (a column's `total`, worked out on the server), values changed in place (a column's `edit`), and choosing rows
 * (`select`) for actions on all of them at once (`bulk`), each row answering for itself.
 */
import * as React from 'react';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowDown, ArrowUp, ArrowUpDown, Bookmark, ChevronDown, ChevronLeft, ChevronRight, Download, Loader2, Search, Trash2, X } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { api, errorMessage, records, type SavedView } from './api';
import { ElRowActions } from './el-row-actions';
import { part, type ElBase } from './el-kit';
import { ElStatus } from './el-status';
import { enumLabel, formatMoney } from './format';
import { entity as entitySpec, SPEC } from './spec';
import { t, tn } from './text';
import { useStat, useViewList, type ViewQuery, type ViewRow } from './view-hooks';

export interface Column {
  label: string;
  value?: (r: ViewRow) => string;
  /** the cell drawn richer than its text (a badge, a money amount): `value` stays its words (search, labels) */
  node?: (r: ViewRow) => React.ReactNode;
  status?: (r: ViewRow) => unknown;
  align?: 'start' | 'end';
  hide?: 'sm' | 'md' | 'lg';
  /** the field this column sorts the rows by */
  sort?: string;
  /** a total under the column, over every row the filters keep: "sum:<field>" or "count" */
  total?: string;
  /** a field changed in place in this column's cells */
  edit?: string;
}

export interface BulkAction {
  label: string;
  /** set this field … */
  field?: string;
  /** … to this value */
  value?: string;
  /** a move of the record's workflow */
  transition?: string;
  /** remove the rows (to the trash, if the entity keeps one) */
  delete?: boolean;
  tone?: 'danger';
}

const HIDE: Record<string, string> = { sm: 'hidden sm:table-cell', md: 'hidden md:table-cell', lg: 'hidden lg:table-cell' };

interface TableState {
  q: string;
  sort?: string;
  filters: Record<string, string>;
  page: number;
}

/** A value typed in a cell, as the field keeps it. */
function typed(type: string, raw: string): unknown {
  if (raw === '') return null;
  if (type === 'int') return Math.round(Number(raw));
  if (type === 'money') return Math.round(Number(raw) * 100);
  if (type === 'decimal' || type === 'percent') return Number(raw);
  if (type === 'boolean') return raw === 'true';
  return raw;
}

/** A value changed in place: a menu for a choice, a box for text or a number, a day for a date. Saved on change. */
/** A field changed where it is shown (a table cell, a fact): saved on its own when the person leaves it. */
export function InlineEdit({ entity, field, row, label, align }: { entity: string; field: string; row: ViewRow; label: string; align?: 'start' | 'end' }) {
  return <EditCell entity={entity} field={field} row={row} label={label} align={align} />;
}

function EditCell({ entity, field, row, label, align }: { entity: string; field: string; row: ViewRow; label: string; align?: 'start' | 'end' }) {
  const qc = useQueryClient();
  const spec = entitySpec(entity);
  const f = spec.fields[field];
  const current = row[field] as unknown;
  const [busy, setBusy] = React.useState(false);
  const [draft, setDraft] = React.useState<string | null>(null);
  if (!f) return <span>{String(current ?? '')}</span>;
  const shown = f.type === 'money' && typeof current === 'number' ? String(current / 100) : f.type === 'date' && typeof current === 'string' ? current.slice(0, 10) : current === null || current === undefined ? '' : String(current);
  const save = async (raw: string) => {
    if (raw === shown) return setDraft(null);
    setBusy(true);
    try {
      await api.update(entity, String(row.id), { [field]: typed(f.type, raw), ...(spec.version ? { _ifUnchangedSince: row.updatedAt } : {}) });
      await qc.invalidateQueries({ queryKey: ['view'] });
      await qc.invalidateQueries({ queryKey: ['view-stat'] });
      // the page's own records (a fact on a record page) and what is said about it
      await qc.invalidateQueries({ queryKey: ['load'] });
      await qc.invalidateQueries({ queryKey: ['activity'] });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
      setDraft(null);
    }
  };
  const aria = `${label}: ${String(row.id)}`;
  const box = 'h-8 w-full min-w-[6rem] rounded-md border border-transparent bg-transparent px-2 text-sm outline-none transition hover:border-input focus-visible:border-ring focus-visible:bg-background focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-60';
  if (f.type === 'enum' || f.type === 'boolean') {
    const options = f.type === 'boolean' ? ['true', 'false'] : (f.values ?? []);
    return (
      <span className="relative inline-flex w-full items-center">
        <select aria-label={aria} disabled={busy} value={shown} onChange={(e) => void save(e.target.value)} className={cn(box, 'peer appearance-none pr-6')} data-part="edit">
          {f.optional && <option value="">—</option>}
          {options.map((o) => (
            <option key={o} value={o}>
              {f.type === 'boolean' ? (o === 'true' ? t('common.yes') : t('common.no')) : enumLabel(entity, field, o).text}
            </option>
          ))}
        </select>
        {/* a changeable value shows it is one: the menu's arrow, faint until pointed at or focused */}
        {busy ? <Loader2 className="pointer-events-none absolute right-1 h-3.5 w-3.5 animate-spin text-muted-foreground" aria-hidden /> : <ChevronDown className="pointer-events-none absolute right-1.5 h-3.5 w-3.5 text-muted-foreground/50 transition-colors peer-hover:text-foreground peer-focus-visible:text-foreground" aria-hidden />}
      </span>
    );
  }
  const kind = f.type === 'date' ? 'date' : ['int', 'money', 'decimal', 'percent'].includes(f.type) ? 'number' : 'text';
  return (
    <input
      aria-label={aria}
      data-part="edit"
      type={kind}
      step={f.type === 'money' ? '0.01' : f.type === 'int' ? '1' : 'any'}
      disabled={busy}
      value={draft ?? shown}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={(e) => void save(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') {
          setDraft(null);
          (e.target as HTMLInputElement).blur();
        }
      }}
      className={cn(box, (align ?? (kind === 'number' ? 'end' : 'start')) === 'end' && 'text-end', kind === 'number' && 'tabular-nums')}
    />
  );
}

/** The toolbar: search, filter menus, saved views and export. */
function Toolbar({
  entity,
  st,
  set,
  search,
  filters,
  views,
  exportable,
  params,
  parts,
}: {
  entity: string;
  st: TableState;
  set: (s: Partial<TableState>) => void;
  search?: boolean;
  filters?: string[];
  views?: boolean;
  exportable?: boolean;
  params: Record<string, unknown>;
  parts?: Record<string, string>;
}) {
  const spec = entitySpec(entity);
  const qc = useQueryClient();
  const [list, setList] = React.useState<SavedView[] | null>(null);
  const [naming, setNaming] = React.useState<string | null>(null);
  const [shared, setShared] = React.useState(false);
  const loadViews = React.useCallback(async () => setList((await records.views(entity)).data), [entity]);
  React.useEffect(() => {
    if (views) void loadViews().catch(() => setList([]));
  }, [views, loadViews]);
  const [exporting, setExporting] = React.useState(false);
  const doExport = async () => {
    setExporting(true);
    try {
      const res = await fetch(records.exportUrl(entity, params), { credentials: 'include' });
      if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.message ?? `HTTP ${res.status}`);
      const blob = await res.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? `${spec.path}.csv`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setExporting(false);
    }
  };
  const fieldOf = (name: string) => spec.fields[name] ?? (name === 'state' && spec.workflow ? { name: 'state', label: t('el.table.state'), type: 'enum' as const, values: SPEC.workflows?.[spec.workflow]?.states ?? [] } : undefined);
  return (
    <div {...part('dataTable', 'toolbar', parts, 'flex flex-wrap items-center gap-2')}>
      {search && (
        <label className="relative min-w-[12rem] flex-1">
          <span className="sr-only">{t('el.table.search', { things: spec.plural.toLowerCase() })}</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            type="search"
            value={st.q}
            onChange={(e) => set({ q: e.target.value, page: 1 })}
            placeholder={t('el.table.search', { things: spec.plural.toLowerCase() })}
            className="h-9 w-full rounded-lg border border-input bg-background pl-9 pr-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </label>
      )}
      {(filters ?? []).map((name) => {
        const f = fieldOf(name);
        if (!f) return null;
        const options = f.type === 'boolean' ? ['true', 'false'] : (f.values ?? []);
        const value = st.filters[name] ?? '';
        return (
          <label key={name} className="relative">
            <span className="sr-only">{f.label}</span>
            <select
              value={value}
              onChange={(e) => set({ filters: { ...st.filters, [name]: e.target.value }, page: 1 })}
              className={cn('h-9 rounded-lg border bg-background pl-3 pr-8 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring', value ? 'border-primary text-foreground' : 'border-input text-muted-foreground')}
            >
              <option value="">{t('el.table.anyOf', { what: f.label.toLowerCase() })}</option>
              {options.map((o) => (
                <option key={o} value={o}>
                  {f.type === 'boolean' ? `${f.label}: ${o === 'true' ? t('common.yes') : t('common.no')}` : name === 'state' && spec.workflow ? (SPEC.labels.states?.[spec.workflow]?.[o]?.text ?? o) : enumLabel(entity, name, o).text}
                </option>
              ))}
            </select>
          </label>
        );
      })}
      <div className="ml-auto flex items-center gap-2">
        {views && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-input bg-background px-3 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
                <Bookmark className="h-4 w-4" aria-hidden /> {t('el.table.views')}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuLabel>{t('el.table.views')}</DropdownMenuLabel>
              {(list ?? []).length === 0 && <p className="px-2 py-1.5 text-xs text-muted-foreground">{t('el.table.noViews')}</p>}
              {(list ?? []).map((v) => (
                <DropdownMenuItem key={v.id} onSelect={() => set({ q: v.query.q ?? '', sort: v.query.sort, filters: v.query.filters ?? {}, page: 1 })} className="gap-2">
                  <span className="min-w-0 flex-1 truncate">{v.name}</span>
                  {v.shared && <span className="text-[11px] text-muted-foreground">{v.mine ? t('el.table.shared') : (v.owner ?? '')}</span>}
                  {v.mine && (
                    <button
                      type="button"
                      aria-label={t('el.table.removeView', { name: v.name })}
                      onClick={async (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        await records.removeView(v.id).catch((err) => toast.error(errorMessage(err)));
                        await loadViews();
                      }}
                      className="rounded p-0.5 text-muted-foreground hover:text-danger"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  )}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setNaming('')}>{t('el.table.saveView')}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        {exportable && (
          <button type="button" onClick={doExport} disabled={exporting} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-input bg-background px-3 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60">
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />} {t('el.table.export')}
          </button>
        )}
      </div>
      {naming !== null && (
        <form
          className="flex w-full flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/40 p-2"
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await records.saveView({ entity, name: naming, shared, query: { q: st.q || undefined, sort: st.sort, filters: Object.fromEntries(Object.entries(st.filters).filter(([, v]) => v)) } });
              toast.success(t('el.table.viewSaved'));
              setNaming(null);
              await loadViews();
              await qc.invalidateQueries({ queryKey: ['views'] });
            } catch (err) {
              toast.error(errorMessage(err));
            }
          }}
        >
          <input autoFocus required value={naming} onChange={(e) => setNaming(e.target.value)} placeholder={t('el.table.viewName')} aria-label={t('el.table.viewName')} className="h-8 min-w-[10rem] flex-1 rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
          <label className="inline-flex items-center gap-1.5 text-sm">
            <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" /> {t('el.table.shareView')}
          </label>
          <button type="submit" className="h-8 rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground">
            {t('el.table.save')}
          </button>
          <button type="button" onClick={() => setNaming(null)} className="h-8 rounded-md px-2 text-sm text-muted-foreground hover:text-foreground">
            {t('common.cancel')}
          </button>
        </form>
      )}
    </div>
  );
}

/** What the chosen rows can have done to them at once. */
function BulkBar({ entity, ids, actions, clear, parts }: { entity: string; ids: string[]; actions: BulkAction[]; clear: () => void; parts?: Record<string, string> }) {
  const qc = useQueryClient();
  const [busy, setBusy] = React.useState<string | null>(null);
  const run = async (a: BulkAction) => {
    setBusy(a.label);
    try {
      const f = a.field ? entitySpec(entity).fields[a.field] : undefined;
      const r = a.delete
        ? await records.bulk(entity, { ids, op: 'delete' })
        : a.transition
          ? await records.bulk(entity, { ids, op: 'transition', action: a.transition })
          : await records.bulk(entity, { ids, op: 'update', data: { [a.field!]: typed(f?.type ?? 'string', a.value ?? '') } });
      const why = r.results.find((x) => !x.ok)?.message;
      if (r.failed) toast.warning(t('el.table.bulkSome', { done: String(r.done), failed: String(r.failed), why: why ?? '' }));
      else toast.success(tn('el.table.bulkDone', r.done));
      clear();
      await qc.invalidateQueries({ queryKey: ['view'] });
      await qc.invalidateQueries({ queryKey: ['view-stat'] });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };
  return (
    <div role="region" aria-label={t('el.table.bulkLabel')} {...part('dataTable', 'bulk', parts, 'flex flex-wrap items-center gap-2 rounded-xl border border-primary/30 bg-primary-soft px-3 py-2 text-sm')}>
      <span className="font-medium text-foreground" aria-live="polite">
        {tn('el.table.chosen', ids.length)}
      </span>
      <span className="mx-1 h-4 w-px bg-border" aria-hidden />
      {actions.map((a) => (
        <button
          key={a.label}
          type="button"
          disabled={busy !== null}
          onClick={() => void run(a)}
          className={cn('inline-flex h-8 items-center gap-1.5 rounded-md border bg-background px-3 font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60', a.tone === 'danger' || a.delete ? 'border-danger/40 text-danger' : 'border-input')}
        >
          {busy === a.label ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : a.delete ? <Trash2 className="h-3.5 w-3.5" aria-hidden /> : null}
          {a.label}
        </button>
      ))}
      <button type="button" onClick={clear} className="ml-auto rounded-md px-2 py-1 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
        {t('el.table.clear')}
      </button>
    </div>
  );
}

/** A column's total, over every row the filters keep (the server works it out, not the page). */
function Total({ q, spec }: { q: ViewQuery; spec: string }) {
  const [kind, field] = spec.split(':');
  const v = useStat(q, kind === 'count' ? 'total' : `sum.${field}`);
  if (v === undefined) return <span className="text-muted-foreground">…</span>;
  const f = field ? entitySpec(q.entity).fields[field] : undefined;
  return <>{f?.type === 'money' ? formatMoney(v) : v.toLocaleString(SPEC.app.locale)}</>;
}

export function ElTable({
  v,
  source,
  columns: given,
  to,
  empty,
  caption,
  workflow,
  variant = 'lined',
  studio,
  zebra,
  parts,
  className,
  search,
  filters,
  views,
  export: exportable,
  select,
  bulk,
  pageSize,
  rowActions,
}: ElBase & {
  source: ViewQuery;
  columns: Column[];
  to?: (r: ViewRow) => string;
  empty?: string;
  caption?: string;
  workflow?: string;
  zebra?: boolean;
  search?: boolean;
  filters?: string[];
  views?: boolean;
  export?: boolean;
  select?: boolean;
  bulk?: BulkAction[];
  pageSize?: number;
  /** a ⋯ menu per row: the moves open now, and "edit" / "delete" when listed */
  rowActions?: string[];
}) {
  // the ⋯ menu per row is one more column, so every variant (lines, cards, grid) has it
  const columns = React.useMemo<Column[]>(
    () =>
      rowActions?.length && source.entity
        ? [...given, { label: t('action.menu'), align: 'end', node: (r: ViewRow) => <ElRowActions v={v} entity={source.entity} record={r} edit={rowActions.includes('edit')} delete={rowActions.includes('delete')} /> }]
        : given,
    [given, rowActions, source.entity, v],
  );
  const [st, setSt] = React.useState<TableState>({ q: '', filters: {}, page: 1 });
  const set = React.useCallback((s: Partial<TableState>) => setSt((x) => ({ ...x, ...s })), []);
  const [chosen, setChosen] = React.useState<Set<string>>(() => new Set());
  const pro = !!(search || filters?.length || views || exportable || select || pageSize || columns.some((c) => c.sort || c.total || c.edit));
  // the list's own query, with what the toolbar, the sorted column and the page add
  const query: ViewQuery = React.useMemo(() => {
    if (!pro) return source;
    const extra: Record<string, unknown> = { ...(source.query ?? {}) };
    if (st.q) extra.q = st.q;
    for (const [k, v] of Object.entries(st.filters)) if (v) extra[k] = v;
    if (pageSize) {
      extra.page = st.page;
      extra.limit = pageSize;
    }
    return { ...source, ...(st.sort ? { sort: st.sort } : {}), query: extra };
  }, [pro, source, st, pageSize]);
  const list = useViewList(query);
  const ids = list.rows.map((r) => String(r.id));
  const allChosen = ids.length > 0 && ids.every((id) => chosen.has(id));
  const toggle = (id: string) => setChosen((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });
  const toggleAll = () => setChosen((s) => (allChosen ? new Set([...s].filter((x) => !ids.includes(x))) : new Set([...s, ...ids])));
  const params = React.useMemo(() => {
    const p: Record<string, unknown> = { ...(query.query ?? {}) };
    delete p.page;
    delete p.limit;
    if (query.sort) p.sort = query.sort;
    if (query.state?.length) p.state = query.state.join(',');
    return p;
  }, [query]);

  const cell = (c: Column, r: ViewRow) =>
    c.edit && source.entity ? <EditCell entity={source.entity} field={c.edit} row={r} label={c.label} /> : c.status ? <ElStatus v={undefined as never} value={c.status(r)} workflow={workflow} /> : c.node ? c.node(r) : (c.value?.(r) ?? '');
  const head = (c: Column) => {
    if (!c.sort) return c.label;
    const on = st.sort?.split(':')[0] === c.sort;
    const dir = on ? st.sort!.split(':')[1] : undefined;
    const I = !on ? ArrowUpDown : dir === 'asc' ? ArrowUp : ArrowDown;
    return (
      <button type="button" onClick={() => set({ sort: `${c.sort}:${on && dir === 'asc' ? 'desc' : 'asc'}`, page: 1 })} className={cn('inline-flex items-center gap-1 rounded outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring', on && 'text-foreground')}>
        {c.label}
        <I className="h-3.5 w-3.5" aria-hidden />
      </button>
    );
  };
  const sortState = (c: Column): React.AriaAttributes['aria-sort'] => (!c.sort ? undefined : st.sort?.split(':')[0] === c.sort ? (st.sort.endsWith(':desc') ? 'descending' : 'ascending') : 'none');
  const box = (id: string, label: string) => (
    <input type="checkbox" checked={chosen.has(id)} onChange={() => toggle(id)} aria-label={t('el.table.chooseRow', { row: label })} className="relative z-10 h-4 w-4 cursor-pointer accent-[var(--primary)]" />
  );
  const rowLabel = (r: ViewRow) => String(columns[0]?.value?.(r) ?? r.id);
  const totals = columns.some((c) => c.total);
  const pages = pageSize ? Math.max(1, Math.ceil(list.total / pageSize)) : 1;

  const tools = pro && (search || filters?.length || views || exportable) && source.entity ? <Toolbar entity={source.entity} st={st} set={set} search={search} filters={filters} views={views} exportable={exportable} params={params} parts={parts} /> : null;
  const bulkBar = select && chosen.size > 0 && bulk?.length ? <BulkBar entity={source.entity} ids={[...chosen]} actions={bulk} clear={() => setChosen(new Set())} parts={parts} /> : null;
  const pager =
    pageSize && list.total > pageSize ? (
      <nav aria-label={t('el.table.pages')} {...part('dataTable', 'pager', parts, 'flex items-center justify-between gap-2 text-sm text-muted-foreground')}>
        <span className="tabular-nums">{t('el.table.showing', { from: String((st.page - 1) * pageSize + 1), to: String(Math.min(st.page * pageSize, list.total)), total: String(list.total) })}</span>
        <span className="flex items-center gap-1">
          <button type="button" disabled={st.page <= 1} onClick={() => set({ page: st.page - 1 })} aria-label={t('common.previous')} className="flex h-8 w-8 items-center justify-center rounded-md border border-input bg-background outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40">
            <ChevronLeft className="h-4 w-4" aria-hidden />
          </button>
          <span className="px-2 tabular-nums">
            {st.page} / {pages}
          </span>
          <button type="button" disabled={st.page >= pages} onClick={() => set({ page: st.page + 1 })} aria-label={t('common.next')} className="flex h-8 w-8 items-center justify-center rounded-md border border-input bg-background outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40">
            <ChevronRight className="h-4 w-4" aria-hidden />
          </button>
        </span>
      </nav>
    ) : null;
  const wrap = (body: React.ReactNode) => (pro ? <div {...part('dataTable', 'root', parts, cn('grid w-full gap-3', className))} data-variant={variant === 'striped' ? 'lined' : variant} data-studio={studio}>{tools}{bulkBar}{body}{pager}</div> : body);

  if (list.loading && !list.rows.length) {
    return wrap(
      <div {...part('dataTable', pro ? 'loading' : 'root', parts, cn('grid gap-2', !pro && className))} data-studio={pro ? undefined : studio} aria-busy>
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-12 animate-pulse rounded-lg bg-muted motion-reduce:animate-none" />
        ))}
      </div>,
    );
  }
  if (list.error) {
    return wrap(
      <p role="alert" data-studio={pro ? undefined : studio} className="text-sm text-danger">
        {errorMessage(list.error)}
      </p>,
    );
  }
  if (!list.rows.length) {
    return wrap(
      <p data-variant={variant === 'striped' ? 'lined' : variant} {...part('dataTable', 'empty', parts, 'rounded-xl border border-dashed border-border px-6 py-10 text-center text-sm text-muted-foreground')} data-studio={pro ? undefined : studio}>
        {st.q || Object.values(st.filters).some(Boolean) ? t('el.table.noMatch') : (empty ?? t('el.table.empty'))}
      </p>,
    );
  }
  // `striped` is the old name of `zebra`
  const striped = zebra ?? variant === 'striped';
  const cards = variant === 'cards';
  const sheet = variant === 'grid';
  // no box at all: rows with a rule between them, on a phone as well
  const plain = variant === 'rows';
  const firstCell = (c: Column, r: ViewRow) =>
    to && !c.edit ? (
      <Link href={to(r)} className="rounded-sm outline-none after:absolute after:inset-0 after:rounded-[inherit] focus-visible:ring-2 focus-visible:ring-ring">
        {cell(c, r)}
      </Link>
    ) : (
      cell(c, r)
    );
  const table = (
    <div {...part('dataTable', pro ? 'body' : 'root', parts, cn('w-full', !pro && className))} data-variant={pro ? undefined : variant === 'striped' ? 'lined' : variant} data-studio={pro ? undefined : studio}>
      {/* phones (and the cards variant): one card per row */}
      <ul className={cn('grid', plain ? 'divide-y divide-border' : 'gap-3', !cards && 'sm:hidden')} aria-label={caption}>
        {list.rows.map((r) => (
          <li key={String(r.id)} {...part('dataTable', 'card', parts, plain ? 'relative grid gap-1.5 py-3' : 'relative grid gap-2 rounded-xl border border-border bg-card p-4', chosen.has(String(r.id)) ? 'chosen' : undefined)}>
            {select && <span className="flex justify-end">{box(String(r.id), rowLabel(r))}</span>}
            {columns.map((c, i) => (
              <div key={c.label} className="flex items-baseline justify-between gap-4 text-sm">
                <span className="text-muted-foreground">{c.label}</span>
                <span className={cn('min-w-0 text-end text-foreground', i === 0 && 'font-semibold', c.edit && 'relative z-10 w-40')}>{i === 0 ? firstCell(c, r) : cell(c, r)}</span>
              </div>
            ))}
          </li>
        ))}
      </ul>
      {plain ? (
        // a list, not a table: each record one line, its name first, the rest as short details, amounts at the end
        <ul className="hidden divide-y divide-border sm:block" aria-label={caption}>
          {list.rows.map((r) => {
            const lead = columns[0];
            const ends = columns.slice(1).filter((c) => c.align === 'end');
            const rest = columns.slice(1).filter((c) => c.align !== 'end');
            return (
              <li key={String(r.id)} {...part('dataTable', 'row', parts, cn('relative flex items-center gap-6 py-[var(--ds-pad,0.75rem)]', to && 'hover:bg-muted/40'), chosen.has(String(r.id)) ? 'chosen' : undefined)}>
                {select && box(String(r.id), rowLabel(r))}
                <div className="grid min-w-0 flex-1 gap-0.5">
                  <span {...part('dataTable', 'cell', parts, 'truncate text-base font-semibold text-foreground')}>{firstCell(lead, r)}</span>
                  {rest.length ? (
                    <span className="flex min-w-0 flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
                      {rest.map((c, i) => (
                        <span key={c.label} className={cn('inline-flex items-center gap-2', c.hide && 'max-lg:hidden', c.edit && 'relative z-10')}>
                          {i ? <span aria-hidden>·</span> : null}
                          <span className="sr-only">{c.label}: </span>
                          {cell(c, r)}
                        </span>
                      ))}
                    </span>
                  ) : null}
                </div>
                {ends.map((c) => (
                  <span key={c.label} className={cn('shrink-0 text-end text-sm font-semibold tabular-nums text-foreground', c.edit && 'relative z-10')}>
                    <span className="sr-only">{c.label}: </span>
                    {cell(c, r)}
                  </span>
                ))}
              </li>
            );
          })}
        </ul>
      ) : sheet ? (
        <div className="hidden max-h-[32rem] overflow-auto rounded-md border border-border-strong sm:block">
          <table {...part('dataTable', 'table', parts, 'w-full border-separate border-spacing-0 text-sm tabular-nums')}>
            {caption ? <caption className="sr-only">{caption}</caption> : null}
            <thead {...part('dataTable', 'head', parts, 'sticky top-0 z-20')}>
              <tr>
                <th scope="col" aria-label="#" {...part('dataTable', 'number', parts, 'sticky start-0 z-30 w-12 border-b border-e border-border-strong bg-muted px-2 py-[calc(var(--ds-pad,0.75rem)*0.66)] text-end text-[11px] font-medium text-muted-foreground')}>
                  {select ? <input type="checkbox" checked={allChosen} onChange={toggleAll} aria-label={t('el.table.chooseAll')} className="h-4 w-4 accent-[var(--primary)]" /> : null}
                </th>
                {columns.map((c, i) => (
                  <th
                    key={c.label}
                    scope="col"
                    aria-sort={sortState(c)}
                    className={cn(
                      'border-b border-e border-border-strong bg-muted px-3 py-[calc(var(--ds-pad,0.75rem)*0.66)] text-xs font-semibold text-foreground ds-label last:border-e-0',
                      c.align === 'end' ? 'text-end' : 'text-start',
                      i === 0 && 'sticky start-12 z-30',
                      c.hide && HIDE[c.hide],
                    )}
                  >
                    {head(c)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.rows.map((r, n) => (
                <tr key={String(r.id)} {...part('dataTable', 'row', parts, cn('relative', to && 'hover:[&>td]:bg-muted/60', striped && 'even:[&>td]:bg-muted/30', chosen.has(String(r.id)) && '[&>td]:bg-primary-soft'), chosen.has(String(r.id)) ? 'chosen' : undefined)}>
                  <td {...part('dataTable', 'number', parts, 'sticky start-0 z-10 border-b border-e border-border bg-muted/70 px-2 text-end text-[11px] text-muted-foreground')}>{select ? box(String(r.id), rowLabel(r)) : n + 1 + (pageSize ? (st.page - 1) * pageSize : 0)}</td>
                  {columns.map((c, i) => (
                    <td
                      key={c.label}
                      {...part(
                        'dataTable',
                        'cell',
                        parts,
                        cn('border-b border-e border-border bg-card px-3 py-[calc(var(--ds-pad,0.75rem)*0.66)] align-middle text-foreground last:border-e-0', c.align === 'end' && 'text-end', i === 0 && 'sticky start-12 z-10 font-medium', c.hide && HIDE[c.hide], c.edit && (i === 0 ? 'px-1' : 'relative z-10 px-1')),
                      )}
                    >
                      {i === 0 ? firstCell(c, r) : cell(c, r)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            {totals && (
              <tfoot>
                <tr {...part('dataTable', 'totals', parts)}>
                  <th scope="row" className="sticky start-0 z-10 border-e border-border-strong bg-muted px-2 text-end text-[11px] font-medium text-muted-foreground">
                    Σ
                  </th>
                  {columns.map((c, i) => (
                    <td key={c.label} className={cn('border-e border-border-strong bg-muted px-3 py-2 font-semibold last:border-e-0', c.align === 'end' && 'text-end', i === 0 && 'sticky start-12 z-10', c.hide && HIDE[c.hide])}>
                      {c.total ? <Total q={query} spec={c.total} /> : i === 0 ? t('el.table.total') : null}
                    </td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      ) : cards ? null : (
        <div {...part('dataTable', 'frame', parts, cn('relative hidden overflow-x-auto sm:block', !plain && 'rounded-xl border border-border'))}>
          <table {...part('dataTable', 'table', parts, 'w-full border-collapse text-sm')}>
            {caption ? <caption className="sr-only">{caption}</caption> : null}
            <thead {...part('dataTable', 'head', parts, cn('text-start', !plain && 'bg-muted/50'))}>
              <tr>
                {select && (
                  <th scope="col" className="w-10 px-3 py-[var(--ds-pad,0.75rem)]">
                    <input type="checkbox" checked={allChosen} onChange={toggleAll} aria-label={t('el.table.chooseAll')} className="h-4 w-4 accent-[var(--primary)]" />
                  </th>
                )}
                {columns.map((c) => (
                  <th key={c.label} scope="col" aria-sort={sortState(c)} className={cn('px-4 py-[var(--ds-pad,0.75rem)] text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground', c.align === 'end' ? 'text-end' : 'text-start', c.hide && HIDE[c.hide])}>
                    {head(c)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.rows.map((r) => (
                <tr key={String(r.id)} {...part('dataTable', 'row', parts, cn('relative border-t border-border transition-colors', to && 'hover:bg-muted/40', striped && 'even:bg-muted/30', chosen.has(String(r.id)) && 'bg-primary-soft hover:bg-primary-soft'), chosen.has(String(r.id)) ? 'chosen' : undefined)}>
                  {select && <td className="px-3 py-[var(--ds-pad,0.75rem)] align-middle">{box(String(r.id), rowLabel(r))}</td>}
                  {columns.map((c, i) => (
                    <td key={c.label} {...part('dataTable', 'cell', parts, cn('px-4 py-[var(--ds-pad,0.75rem)] align-middle text-foreground', c.align === 'end' && 'text-end tabular-nums', i === 0 && 'font-medium', c.hide && HIDE[c.hide], c.edit && 'relative z-10 px-2 py-1'))}>
                      {i === 0 ? firstCell(c, r) : cell(c, r)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            {totals && (
              <tfoot className="border-t-2 border-border bg-muted/40">
                <tr {...part('dataTable', 'totals', parts)}>
                  {select && <td />}
                  {columns.map((c, i) => (
                    <td key={c.label} className={cn('px-4 py-[var(--ds-pad,0.75rem)] text-sm font-semibold text-foreground', c.align === 'end' && 'text-end tabular-nums', c.hide && HIDE[c.hide])}>
                      {c.total ? <Total q={query} spec={c.total} /> : i === 0 ? t('el.table.total') : null}
                    </td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </div>
  );
  return wrap(table);
}
