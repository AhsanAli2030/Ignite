'use client';

/**
 * The live ERD of the Spec stage. While the Spec runs it starts empty: each table the schema agent commits rises in,
 * its columns arriving one by one and its relations drawing on, and the built-in tables (sign-in, roles) join once the
 * data model is settled. Nothing is drawn before it exists. Layouts glide (ELK, model order kept) instead of jumping;
 * a finished spec opens as it is, without replaying the arrival. Click a table to see its fields; the checker's
 * problems mark the tables they're about.
 */
import '@xyflow/react/dist/style.css';

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background, BackgroundVariant, BaseEdge, Controls, Handle, MiniMap, Position, ReactFlow, ReactFlowProvider,
  getSmoothStepPath, useReactFlow, type Edge, type EdgeProps, type Node, type NodeProps,
} from '@xyflow/react';
import ELK from 'elkjs/lib/elk.bundled.js';
import { AlertTriangle, Crosshair, KeyRound, Link2, Lock, X } from 'lucide-react';
import { useTheme } from 'next-themes';
import { entityTable, fieldInfo, needsNotifications, type ErdRelation, type ErdTable, type RawEntity } from 'studio-shared';
import { cn } from '@/lib/utils';
import { issueModel, type SpecState } from '@/lib/studio/spec-state';

const elk = new ELK();
const MONO = 'ui-monospace, SFMono-Regular, Menlo, monospace';
const ROW = 22;
const HEAD = 38;
const FRESH_MS = 4000;

type Detail = 'keys' | 'all';
type TableData = {
  table: ErdTable;
  entity?: RawEntity;
  ghost: boolean;
  fresh: boolean;
  issues: number;
  dim: boolean;
  selected: boolean;
  detail: Detail;
  /** rising in as it arrives (only while the Spec is running) */
  enter: boolean;
};
type TableNode = Node<TableData, 'table'>;

let ctx: CanvasRenderingContext2D | null = null;
function textWidth(text: string, font: string) {
  if (typeof document === 'undefined') return text.length * 7.5;
  ctx ??= document.createElement('canvas').getContext('2d');
  ctx!.font = font;
  return ctx!.measureText(text).width;
}

const shown = (t: ErdTable, detail: Detail, ghost: boolean) =>
  ghost || detail === 'all' || t.kind === 'enum' ? t.columns : t.columns.filter((c) => c.pk || c.fk || (!c.system && c.unique));

function sizeOf(t: ErdTable, detail: Detail, ghost: boolean) {
  const cols = shown(t, detail, ghost);
  const widest = cols.reduce((m, c) => Math.max(m, textWidth(c.name, `12px ${MONO}`) + textWidth(c.type, `11px ${MONO}`)), 0);
  const width = Math.ceil(Math.min(400, Math.max(190, textWidth(t.label, `600 13px ${MONO}`) + 70, widest + 64)));
  return { width, height: HEAD + 8 + ROW * Math.max(1, cols.length) };
}

/* ---------- nodes and edges ---------- */

const TableCard = memo(function TableCard({ data }: NodeProps<TableNode>) {
  const { table: t, ghost, fresh, issues, dim, selected, detail, enter } = data;
  const base = t.layer === 'base';
  const cols = shown(t, detail, ghost);
  const hidden = t.columns.length - cols.length;
  return (
    <div
      className={cn(
        enter && 'spec-node-in',
        'overflow-hidden rounded-lg border text-[12px] shadow-[var(--shadow-sm)] transition-[opacity,border-color,box-shadow] duration-300',
        ghost ? 'border-dashed border-border-strong bg-transparent opacity-55' : base ? 'border-border bg-muted/60' : 'border-border-strong bg-card',
        selected && 'border-primary ring-2 ring-primary/30',
        fresh && !ghost && 'spec-pulse',
        dim && 'opacity-25',
      )}
      style={{ fontFamily: MONO }}
    >
      <Handle type="target" position={Position.Left} className="!h-2 !w-2 !border-0 !bg-transparent" />
      <Handle type="source" position={Position.Right} className="!h-2 !w-2 !border-0 !bg-transparent" />
      <div className={cn('flex items-center gap-2 border-b px-3', ghost ? 'border-dashed border-border-strong' : 'border-border', base ? 'text-muted-foreground' : 'text-foreground')} style={{ height: HEAD }}>
        {base ? <Lock className="size-3 shrink-0" aria-label="Every app has this table" /> : t.kind === 'enum' ? <span className="text-[10px] text-faint">enum</span> : null}
        <span className="truncate text-[13px] font-semibold">{t.label}</span>
        {ghost && <span className="ml-auto shrink-0 text-[10px] text-faint">planned</span>}
        {!ghost && issues > 0 && (
          <span className="ml-auto inline-flex shrink-0 items-center gap-1 rounded bg-danger/15 px-1.5 py-0.5 text-[10px] text-danger"><AlertTriangle className="size-3" />{issues}</span>
        )}
        {!ghost && !issues && hidden > 0 && <span className="ml-auto shrink-0 text-[10px] text-faint">+{hidden}</span>}
      </div>
      <ul className="py-1">
        {cols.map((c, i) => (
          <li key={c.name} className={cn('flex items-center gap-2 px-3', enter && !ghost && 'spec-row-in')} style={{ height: ROW, animationDelay: `${Math.min(i, 14) * 45}ms` }}>
            <span className="grid w-3 shrink-0 place-items-center text-faint">
              {c.pk ? <KeyRound className="size-3 text-warning" /> : c.fk ? <Link2 className="size-3 text-info" /> : null}
            </span>
            <span className={cn('truncate', c.system ? 'text-faint' : 'text-foreground/90')}>{c.name}</span>
            {t.kind !== 'enum' && <span className="ml-auto shrink-0 text-[11px] text-muted-foreground">{c.type}{c.nullable ? '?' : ''}{c.unique && !c.pk ? ' ·u' : ''}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
});

type RelEdge = Edge<{ fresh: boolean; optional: boolean; dim: boolean; hot: boolean }, 'rel'>;

function RelationLine({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }: EdgeProps<RelEdge>) {
  // stop short of the table so the arrowhead (drawn by us, always readable) sits on its left edge
  const [path] = getSmoothStepPath({ sourceX, sourceY, targetX: targetX - 9, targetY, sourcePosition, targetPosition, borderRadius: 10 });
  const color = data?.hot ? 'var(--primary)' : 'var(--muted-foreground)';
  const opacity = data?.dim ? 0.15 : 0.85;
  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        className={cn(data?.fresh && !data.optional && 'spec-edge-draw')}
        style={{ stroke: color, strokeWidth: data?.hot ? 2.2 : 1.6, strokeDasharray: data?.optional ? '5 4' : undefined, opacity, transition: 'opacity 300ms, stroke 300ms' }}
      />
      <path d={`M ${targetX} ${targetY} L ${targetX - 10} ${targetY - 5} L ${targetX - 10} ${targetY + 5} Z`} style={{ fill: color, opacity, transition: 'opacity 300ms, fill 300ms' }} />
    </>
  );
}

const nodeTypes = { table: TableCard };
const edgeTypes = { rel: RelationLine };

/* ---------- the canvas ---------- */

function Canvas({ state, height, admin }: { state: SpecState; height: number; admin: boolean }) {
  const rf = useReactFlow();
  const { resolvedTheme } = useTheme();
  const [detail, setDetail] = useState<Detail>('keys');
  const [showBase, setShowBase] = useState(true);
  const [follow, setFollow] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [positions, setPositions] = useState<Record<string, { x: number; y: number }>>({});
  const [now, setNow] = useState(() => Date.now());
  const fitted = useRef(-1); // how many tables the view was last fitted to
  const lastFresh = useRef<string | null>(null);
  const seen = useRef(0); // how many tables were on the canvas at the last layout
  const wasLive = useRef(state.live);

  // the pulse fades on its own: re-render a few times after something changes
  useEffect(() => {
    if (!state.live) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [state.live]);

  // the diagram: sign-in tables, committed entities (commit order), then the ghosts still planned
  const doc = useMemo(() => {
    const subjects = new Set([...Object.values(state.workflows), ...state.plan.machines].filter((w) => w.kind === 'stateMachine').map((w) => w.subject));
    const tables: { table: ErdTable; entity?: RawEntity; ghost: boolean }[] = [];
    const relations: ErdRelation[] = [];
    // while the Spec runs, the built-in tables join once the data model is settled (they'd be the only thing on an
    // empty canvas otherwise); a finished spec shows them at once
    // (they stay once joined: a later fix round sets the data model lane working again)
    if (showBase && (!state.live || state.schemaSettled)) {
      // the built-in tables this app really gets: Notification only when it sends or shows notifications, decided
      // from the spec as it is now (a notify step arrives after the first tables)
      const notifies = needsNotifications({ entities: Object.values(state.entities), workflows: Object.values(state.workflows), ui: [state.screens, state.ui], chat: state.chat });
      for (const t of state.base.tables) if (notifies || t.id !== 'Notification') tables.push({ table: t, ghost: false });
      relations.push(...state.base.relations.filter((r) => notifies || r.from !== 'Notification'));
    }
    for (const m of state.order) {
      const e = state.entities[m];
      if (!e) continue;
      const { table, relations: r } = entityTable(e, subjects.has(e.model));
      tables.push({ table, entity: e, ghost: false });
      relations.push(...r);
    }
    // the brief's records not designed yet aren't drawn: a table appears when it exists (the count says how many are planned)
    const ids = new Set(tables.map((t) => t.table.id));
    return { tables, relations: relations.filter((r) => ids.has(r.from) && ids.has(r.to) && r.from !== r.to) };
  }, [state, showBase]);

  const issuesBy = useMemo(() => {
    const out: Record<string, number> = {};
    for (const i of state.issues) {
      const m = issueModel(state, i.where);
      if (m && i.level === 'error') out[m] = (out[m] ?? 0) + 1;
    }
    return out;
  }, [state]);

  // ELK runs again when the shape changes (tables, relations, how many rows show)
  const shape = useMemo(
    () => doc.tables.map((t) => `${t.table.id}:${shown(t.table, detail, t.ghost).length}:${t.ghost ? 'g' : ''}`).join('|') + '#' + doc.relations.map((r) => r.id).join('|'),
    [doc, detail],
  );
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      const graph = {
        id: 'root',
        layoutOptions: {
          'elk.algorithm': 'layered',
          'elk.direction': 'RIGHT',
          'elk.spacing.nodeNode': '44',
          'elk.layered.spacing.nodeNodeBetweenLayers': '90',
          'elk.edgeRouting': 'ORTHOGONAL',
          'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
          'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
          'elk.separateConnectedComponents': 'true',
          'elk.spacing.componentComponent': '70',
        },
        children: doc.tables.map((t) => ({ id: t.table.id, ...sizeOf(t.table, detail, t.ghost) })),
        edges: doc.relations.map((r) => ({ id: r.id, sources: [r.from], targets: [r.to] })),
      };
      const out = await elk.layout(graph as never);
      if (cancelled) return;
      setPositions(Object.fromEntries((out.children ?? []).map((c) => [c.id, { x: c.x ?? 0, y: c.y ?? 0 }])));
    }, state.live ? 220 : 0);
    return () => { cancelled = true; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the shape string stands for doc + detail
  }, [shape]);

  const freshKey = (id: string) => now - (state.touched[`entity:${id}`] ?? 0) < FRESH_MS;
  const neighbours = useMemo(() => {
    if (!selected) return null;
    const n = new Set([selected]);
    for (const r of doc.relations) {
      if (r.from === selected) n.add(r.to);
      if (r.to === selected) n.add(r.from);
    }
    return n;
  }, [selected, doc]);

  const nodes: TableNode[] = useMemo(
    () => doc.tables.filter((t) => positions[t.table.id]).map((t) => {
      const size = sizeOf(t.table, detail, t.ghost);
      return {
        id: t.table.id,
        type: 'table',
        position: positions[t.table.id],
        // a known size, so the diagram fits the view before the tables are measured
        width: size.width,
        height: size.height,
        data: { table: t.table, entity: t.entity, ghost: t.ghost, fresh: freshKey(t.table.id), issues: issuesBy[t.table.id] ?? 0, dim: !!neighbours && !neighbours.has(t.table.id), selected: selected === t.table.id, detail, enter: state.live },
        draggable: false,
      };
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- freshKey reads `now`
    [doc, positions, detail, issuesBy, neighbours, selected, now],
  );
  const edges: RelEdge[] = useMemo(
    () => doc.relations.map((r) => ({
      id: r.id,
      source: r.from,
      target: r.to,
      type: 'rel',
      data: { fresh: freshKey(r.from), optional: r.optional, dim: !!neighbours && !(neighbours.has(r.from) && neighbours.has(r.to)), hot: !!selected && (r.from === selected || r.to === selected) },
    })),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- freshKey reads `now`
    [doc, neighbours, selected, now],
  );

  // while the agent works, follow the table it just committed; otherwise keep the whole diagram in view
  // whenever the number of tables changes (the first fit may have seen only the sign-in tables)
  useEffect(() => {
    if (!nodes.length) return;
    // several tables joining at once (the built-in ones) are framed together, not followed one by one
    const joined = nodes.length - seen.current;
    seen.current = nodes.length;
    const newest = [...state.order].reverse().find((m) => freshKey(m) && positions[m]);
    const node = newest ? doc.tables.find((t) => t.table.id === newest) : undefined;
    if (follow && state.live && joined <= 1 && newest && node && newest !== lastFresh.current) {
      lastFresh.current = newest;
      const p = positions[newest];
      const size = sizeOf(node.table, detail, false);
      rf.setCenter(p.x + size.width / 2, p.y + size.height / 2, { zoom: Math.min(1, Math.max(rf.getZoom(), 0.75)), duration: 650 });
      return;
    }
    if (fitted.current !== nodes.length && (follow || fitted.current < 0)) {
      fitted.current = nodes.length;
      // the top keeps clear of the toolbar over the diagram
      requestAnimationFrame(() => rf.fitView({ padding: { top: '64px', right: '32px', bottom: '32px', left: '32px' }, maxZoom: 1, duration: 450 }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- follow the layout, not every render
  }, [positions]);

  // the Spec finished: the whole diagram in view (the camera may have been following the last table)
  useEffect(() => {
    if (wasLive.current && !state.live && nodes.length) {
      requestAnimationFrame(() => rf.fitView({ padding: { top: '64px', right: '32px', bottom: '32px', left: '32px' }, maxZoom: 1, duration: 450 }));
    }
    wasLive.current = state.live;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the Spec stops being live
  }, [state.live]);

  const pick = useCallback((_: unknown, n: Node) => setSelected((s) => (s === n.id ? null : n.id)), []);
  const sel = selected ? doc.tables.find((t) => t.table.id === selected) : null;

  return (
    <div className="spec-flow relative overflow-hidden rounded-lg border border-border bg-background" style={{ height }}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodeClick={pick}
        onPaneClick={() => setSelected(null)}
        minZoom={0.15}
        maxZoom={1.6}
        nodesConnectable={false}
        colorMode={resolvedTheme === 'dark' ? 'dark' : 'light'}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={22} size={1} color="var(--border)" />
        {!doc.tables.length && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center">
            <p className="studio-rise text-center text-sm text-muted-foreground">
              {state.live ? 'The tables appear here as the data model is designed.' : 'No tables yet.'}
            </p>
          </div>
        )}
        <Controls showInteractive={false} position="bottom-left" />
        <MiniMap pannable zoomable position="bottom-right" className="!bg-card" nodeColor={(n) => ((n.data as TableData).table.layer === 'base' ? 'var(--muted)' : (n.data as TableData).ghost ? 'transparent' : 'var(--primary)')} maskColor="color-mix(in oklab, var(--background) 70%, transparent)" />
      </ReactFlow>

      <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Columns" className="pointer-events-auto inline-flex rounded-md border border-border-strong bg-card p-0.5 text-sm">
          {(['keys', 'all'] as const).map((d) => (
            <button key={d} type="button" aria-pressed={detail === d} onClick={() => setDetail(d)} className={cn('h-7 rounded-[4px] px-2.5 transition-colors', detail === d ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground')}>
              {d === 'keys' ? 'Keys' : 'All columns'}
            </button>
          ))}
        </div>
        <button type="button" aria-pressed={showBase} onClick={() => setShowBase((v) => !v)} className="pointer-events-auto inline-flex h-8 items-center gap-1.5 rounded-md border border-border-strong bg-card px-2.5 text-sm text-muted-foreground hover:text-foreground">
          <Lock className="size-3.5" /> {showBase ? 'Hide' : 'Show'} built-in tables
        </button>
        {state.live && (
          <button type="button" aria-pressed={follow} onClick={() => setFollow((v) => !v)} className={cn('pointer-events-auto inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-sm', follow ? 'border-primary/50 bg-primary/10 text-foreground' : 'border-border-strong bg-card text-muted-foreground hover:text-foreground')}>
            <Crosshair className="size-3.5" /> Follow live
          </button>
        )}
        <span className="pointer-events-auto ml-auto rounded-md bg-card/90 px-2 py-1 text-meta text-muted-foreground">
          <span className="studio-num text-foreground">{state.order.length}</span> tables
          {state.plan.entities.some((e) => !state.entities[e.model]) && <> · <span className="studio-num">{state.plan.entities.filter((e) => !state.entities[e.model]).length}</span> planned</>}
        </span>
      </div>

      {sel && <Inspector t={sel.table} entity={sel.entity} ghost={sel.ghost} onClose={() => setSelected(null)} admin={admin} live={state.live} issues={state.issues.filter((i) => i.level === 'error' && issueModel(state, i.where) === sel.table.id)} />}
    </div>
  );
}

/** Why each built-in table is in this app. */
const BUILT_IN: Record<string, string> = {
  User: 'Everyone who uses the app: their name, email and role. Every app has it, also one without sign-in (it opens as its one person).',
  RefreshToken: 'Keeps people signed in between visits and lets them sign out. Every app with a session has it.',
  Notification: 'The alerts this app sends (a step that tells someone, chat, comments or a bell on a page). Only apps that send them have it.',
  Role: 'The people this app has, from the brief. The platform also keeps a built-in maintenance account that no one in this app uses.',
};

function Inspector({ t, entity, ghost, issues, onClose, admin, live }: { t: ErdTable; entity?: RawEntity; ghost: boolean; issues: SpecState['issues']; onClose: () => void; admin: boolean; live: boolean }) {
  const fields = entity ? Object.entries(entity.fields).map(([k, f]) => fieldInfo(k, f)) : null;
  return (
    <aside className="studio-rise absolute top-14 right-3 bottom-3 flex w-80 max-w-[85%] flex-col overflow-hidden rounded-lg border border-border-strong bg-card shadow-[var(--shadow-md)]">
      <div className="flex items-start justify-between gap-2 border-b border-border px-4 py-3">
        <div>
          <div className="studio-eyebrow">{t.layer === 'base' ? 'Every app has this' : ghost ? 'Planned from the brief' : t.kind === 'enum' ? 'Enum' : 'Table'}</div>
          <div className="studio-display text-[1.25rem] leading-tight">{t.label}</div>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"><X className="size-4" /></button>
      </div>
      <div className="flex-1 overflow-y-auto px-4 py-3">
        {t.layer === 'base' && BUILT_IN[t.id] && <p className="mb-3 text-meta leading-snug text-muted-foreground">{BUILT_IN[t.id]}</p>}
        {issues.length > 0 && (
          // people see what is happening; the checker's own words are for admins
          admin ? (
            <ul className="mb-3 space-y-1.5">
              {issues.map((i, n) => <li key={n} className="rounded-md bg-danger/10 px-2.5 py-1.5 text-meta text-danger">{i.message}</li>)}
            </ul>
          ) : (
            <p className="mb-3 rounded-md bg-primary/10 px-2.5 py-1.5 text-meta text-foreground">{live ? 'The agents are fixing something in this table.' : 'Something in this table still needs fixing — run the spec again.'}</p>
          )
        )}
        {fields ? (
          <ul className="divide-y divide-border">
            {fields.map((f) => (
              <li key={f.name} className="py-2">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="studio-num text-[0.8125rem] text-foreground">{f.name}</span>
                  <span className="studio-num text-[0.75rem] text-muted-foreground">{f.type === 'relation' ? `→ ${f.target}` : f.type}</span>
                </div>
                <div className="mt-0.5 flex flex-wrap gap-x-2 text-[0.75rem] text-faint">
                  <span>{f.optional ? 'optional' : 'required'}</span>
                  {f.unique && <span>unique</span>}
                  {f.default !== undefined && <span>default {f.default}</span>}
                  {f.onDelete && <span>on delete {f.onDelete}</span>}
                  {f.values && <span className="text-muted-foreground">{f.values.join(' · ')}</span>}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <ul className="divide-y divide-border">
            {t.columns.map((c) => <li key={c.name} className="flex justify-between py-1.5 studio-num text-[0.8125rem]"><span>{c.name}</span><span className="text-muted-foreground">{c.type}</span></li>)}
          </ul>
        )}
      </div>
    </aside>
  );
}

export function ErdLive({ state, height = 620, admin = false }: { state: SpecState; height?: number; admin?: boolean }) {
  return (
    <ReactFlowProvider>
      <Canvas state={state} height={height} admin={admin} />
    </ReactFlowProvider>
  );
}
