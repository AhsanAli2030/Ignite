'use client';

/**
 * What the Build theater's canvas is made of. Each node is laid out once and reads its own phase from the stage store:
 * hidden until the director reveals it, then drawn in (an ink outline strokes on, the face fills, rows type in), then
 * settled — so a node that comes into view later is simply there, never performed twice.
 */
import { memo, type CSSProperties, type ReactNode } from 'react';
import { EdgeLabelRenderer, Handle, Position, getSmoothStepPath, useStore, type Edge, type EdgeProps, type Node, type NodeProps } from '@xyflow/react';
import type { Sketch } from 'studio-shared';
import { PageSketch, useGoogleFonts } from '@/components/studio/build/page-sketch';
import { LOOK } from '@/components/studio/look/look-view';
import { Dots } from '@/components/studio/primitives';
import { AgentAvatar } from '@/components/studio/avatar/agent-avatar';
import { TableFace } from '@/components/studio/spec/erd-live';
import { cell } from '@/components/studio/spec/seed-view';
import { KIND, KindWire, SectionWire, TONE, cardState, plainTitle } from '@/components/studio/spec/sitemap-view';
import { MoveLabelFace, StateFace } from '@/components/studio/spec/workflow-live';
import { COLOR, DASH, WIDTH, arrowHead, rounded } from '@/components/studio/spec/workflow-model';
import { apiUrl } from '@/lib/studio/api';
import type {
  AreaData, CountsData, FlowsListData, LookData, MachineData, MoveEdgeData, PageNodeData, PersonData, RegionData, RelationEdgeData, SeedTableData, StateNodeData, TableData,
} from '@/lib/studio/theater/world';
import { cn } from '@/lib/utils';
import { phaseOf, useFresh, usePhase, useStage, type StageState } from './store';

const HIDDEN_HANDLE = '!h-2 !w-2 !border-0 !bg-transparent !min-w-0 !min-h-0';

/** An ink outline that strokes itself on around a node as it arrives. */
function DrawBox({ w, h, r = 8 }: { w: number; h: number; r?: number }) {
  return (
    <svg className="pointer-events-none absolute inset-0 overflow-visible" width={w} height={h} aria-hidden>
      <rect x={0.75} y={0.75} width={Math.max(0, w - 1.5)} height={Math.max(0, h - 1.5)} rx={r} pathLength={1} className="world-draw" fill="none" style={{ stroke: 'var(--theater-accent)', strokeWidth: 1.75 }} />
    </svg>
  );
}

/* ---------- regions ---------- */

export const RegionNode = memo(function RegionNode({ data }: NodeProps<Node<RegionData, 'region'>>) {
  const ph = usePhase(`region:${data.region}`);
  // its title labels the region from afar; close up, the caption says what it is
  const far = useStore((s) => s.transform[2] < 0.32);
  if (ph === 'hidden') return null;
  return (
    <div className={cn('pointer-events-none h-full w-full transition-opacity duration-500', ph === 'enter' && 'world-fade', far ? 'opacity-100' : 'opacity-0')}>
      <div className="border-b border-border-strong pb-6">
        <h2 className="studio-display text-[68px] leading-none tracking-[-0.01em] text-foreground">{data.title}</h2>
      </div>
    </div>
  );
});

/* ---------- the data model ---------- */

export const TableNode = memo(function TableNode({ data, width = 0, height = 0 }: NodeProps<Node<TableData, 'table'>>) {
  const ph = usePhase(data.key);
  const fresh = useFresh(data.key, 1800);
  return (
    <div className="relative h-full w-full">
      <Handle type="target" position={Position.Left} className={HIDDEN_HANDLE} />
      <Handle type="source" position={Position.Right} className={HIDDEN_HANDLE} />
      {ph !== 'hidden' && (
        <>
          <div className={cn(ph === 'enter' && 'world-fill')}>
            <TableFace
              data={{ table: data.table, ghost: false, fresh: false, issues: 0, dim: false, selected: false, detail: 'keys', enter: ph === 'enter' && !data.base }}
              className={cn('transition-[box-shadow,border-color] duration-700', fresh && !data.base && 'border-[color:var(--theater-accent)] shadow-[0_0_0_4px_color-mix(in_oklab,var(--theater-accent)_14%,transparent)]')}
            />
          </div>
          {ph === 'enter' && !data.base && <DrawBox w={width} h={height} />}
        </>
      )}
    </div>
  );
});

export function RelationEdge({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }: EdgeProps<Edge<RelationEdgeData, 'relation'>>) {
  const ph = usePhase(data?.key ?? '');
  if (!data || ph === 'hidden') return null;
  const [path] = getSmoothStepPath({ sourceX, sourceY, targetX: targetX - 9, targetY, sourcePosition, targetPosition, borderRadius: 10 });
  const color = 'var(--muted-foreground)';
  const entering = ph === 'enter';
  return (
    <>
      <path d={path} fill="none" pathLength={entering ? 1 : undefined} className={entering ? 'world-draw' : undefined} style={{ stroke: color, strokeWidth: 1.6, strokeDasharray: entering ? undefined : data.optional ? '5 4' : undefined, opacity: 0.85 }} />
      <path d={`M ${targetX} ${targetY} L ${targetX - 10} ${targetY - 5} L ${targetX - 10} ${targetY + 5} Z`} className={entering ? 'world-show' : undefined} style={{ fill: color, opacity: 0.85 }} />
    </>
  );
}

/* ---------- the workflows ---------- */

export const MachineNode = memo(function MachineNode({ data }: NodeProps<Node<MachineData, 'machine'>>) {
  const ph = usePhase(data.key);
  if (ph === 'hidden') return null;
  return (
    <div className={cn('h-full w-full rounded-2xl border border-border bg-card/55', ph === 'enter' && 'world-fade')}>
      <div className="px-6 pt-5">
        <div className="studio-display text-[26px] leading-tight text-foreground">{data.label}</div>
        <div className="studio-num mt-1 text-[13px] text-muted-foreground">{data.summary}</div>
      </div>
    </div>
  );
});

/** The workflows that aren't state machines (a sign-up, standalone actions), as a short list beside them. */
export const FlowsListNode = memo(function FlowsListNode({ data }: NodeProps<Node<FlowsListData, 'flowsList'>>) {
  const ph = usePhase(data.key);
  if (ph === 'hidden') return null;
  return (
    <div className={cn('h-full w-full rounded-2xl border border-border bg-card/55 p-5', ph === 'enter' && 'world-fade')}>
      <div className="studio-display text-[22px] leading-tight text-foreground">Sign-ups and actions</div>
      <ul className="mt-3 divide-y divide-border">
        {data.items.map((x, i) => (
          <li key={x.label} className={cn('py-3', ph === 'enter' && 'world-type')} style={{ animationDelay: `${i * 160}ms` }}>
            <div className="text-[15px] text-foreground">{x.label}</div>
            <div className="studio-num mt-0.5 truncate text-[12px] text-muted-foreground">{x.summary}</div>
          </li>
        ))}
      </ul>
    </div>
  );
});

const TOKEN_STEP = 450;
/** Where the token walking a machine's happy path is: the state it is on, and the move it is making (from>to). */
function tokenOf(s: Pick<StageState, 't' | 'reveal' | 'paths'>, machine: string): { at: string | null; move: string | null } {
  const start = s.reveal[`token:${machine}`];
  const path = s.paths[machine];
  if (start === undefined || !path?.length || s.t < start) return { at: null, move: null };
  const step = Math.floor((s.t - start) / TOKEN_STEP);
  if (step >= path.length + 3) return { at: null, move: null };
  const i = Math.min(step, path.length - 1);
  return { at: path[i], move: step + 1 < path.length ? `${path[step]}>${path[step + 1]}` : null };
}

export const StateNode = memo(function StateNode({ data }: NodeProps<Node<StateNodeData, 'state'>>) {
  const ph = usePhase(data.key);
  const raw = data.key.split(':').slice(2).join(':');
  const current = useStage((s) => tokenOf(s, data.machine).at === raw);
  return (
    <div className="h-full w-full">
      <Handle type="target" position={Position.Top} className={HIDDEN_HANDLE} />
      <Handle type="source" position={Position.Bottom} className={HIDDEN_HANDLE} />
      {ph !== 'hidden' && (
        <StateFace
          data={{ label: data.label, initial: data.initial, final: data.final, bad: data.bad, current: false, lit: current, dim: false, ghost: false, loops: data.loops }}
          enter={ph === 'enter'}
          className={cn(current && 'world-token border-[color:var(--theater-accent)]')}
        />
      )}
    </div>
  );
});

export function MoveEdge({ data }: EdgeProps<Edge<MoveEdgeData, 'move'>>) {
  const ph = usePhase(data?.key ?? '');
  const machine = data?.key.split(':')[1] ?? '';
  const hot = useStage((s) => !!data && tokenOf(s, machine).move === `${data.from}>${data.t.to}`);
  if (!data || ph === 'hidden' || data.route.points.length < 2) return null;
  const pts = data.route.points;
  const path = rounded(pts);
  const color = hot ? 'var(--theater-accent)' : COLOR[data.style];
  const entering = ph === 'enter';
  const label = data.route.label;
  return (
    <>
      <path d={path} fill="none" pathLength={entering ? 1 : undefined} className={entering ? 'world-draw' : undefined} style={{ stroke: color, strokeWidth: hot ? 3 : WIDTH[data.style], strokeDasharray: entering ? undefined : DASH[data.style], transition: 'stroke 300ms' }} />
      <path d={arrowHead(pts)} className={entering ? 'world-show' : undefined} style={{ fill: color, transition: 'fill 300ms' }} />
      {label && data.label && (
        <EdgeLabelRenderer>
          <div
            className={cn('nodrag nopan absolute flex max-w-64 items-center gap-1.5 rounded-md border bg-card px-2.5 py-1 text-[0.8125rem] shadow-[var(--shadow-sm)]', hot ? 'border-[color:var(--theater-accent)]' : data.style === 'happy' ? 'border-foreground/40' : 'border-border-strong', entering && 'world-show')}
            style={{ transform: `translate(-50%, -50%) translate(${label.x + label.w / 2}px, ${label.y + label.h / 2}px)` }}
          >
            <MoveLabelFace t={data.t} />
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

/* ---------- the look ---------- */

/** A page in the app's look, drawn while the real pages are still to come: its name, words, buttons, cards. */
const sampleSketch = (name: string): Sketch[] => [
  { k: 'nav' },
  { k: 'section', c: [{ k: 'text', n: 1 }, { k: 'heading', level: 1, t: name }, { k: 'text', n: 2 }, { k: 'row', c: [{ k: 'button', t: 'Get started', tone: 'primary' }, { k: 'button', t: 'Learn more' }] }] },
  { k: 'grid', n: 3, c: [{ k: 'section', n: 3, tone: 'muted' }, { k: 'section', n: 3, tone: 'muted' }, { k: 'section', n: 3, tone: 'muted' }] },
];

/** Shows its children from the moment `k` is revealed; `className` plays while it arrives, `base` always applies. */
function Reveal({ k, className, base, children, as = 'div', style }: { k: string; className?: string; base?: string; children: ReactNode; as?: 'div' | 'span'; style?: CSSProperties }) {
  const ph = usePhase(k);
  if (ph === 'hidden') return null;
  const Tag = as;
  return <Tag className={cn(base, ph === 'enter' && className)} style={style}>{children}</Tag>;
}

export const LookNode = memo(function LookNode({ data }: NodeProps<Node<LookData, 'look'>>) {
  const design = useStage((s) => s.design);
  const thinking = useStage((s) => s.thinking);
  const ph = usePhase('region:look');
  const decided = usePhase('look:direction') !== 'hidden';
  useGoogleFonts([design?.fonts.headingFamily, design?.fonts.bodyFamily]);
  if (ph === 'hidden') return null;
  const c = design?.colors ?? {};
  const face = (f?: string) => (f ? `"${f}"` : undefined);
  return (
    <div className={cn('grid h-full w-full grid-cols-[440px_minmax(0,1fr)] gap-14', ph === 'enter' && 'world-fade')}>
      <div className="space-y-10">
        <section className="space-y-4">
          <div className="flex items-center justify-between text-[15px] text-muted-foreground">
            <span>Colours</span>
            {!decided && <span className="flex items-center gap-2 text-[13px]" style={{ color: 'var(--theater-accent)' }}><Dots className="text-current" /> Designing the look</span>}
          </div>
          <div className="grid grid-cols-3 gap-4">
            {LOOK.map(([k, name]) => <Swatch key={k} k={k} name={name} hex={decided ? c[k] : undefined} />)}
          </div>
        </section>
        <section className="space-y-4">
          <div className="text-[15px] text-muted-foreground">Type</div>
          <Reveal k="look:type" className="world-fade">
            <div className="flex items-baseline gap-5">
              <span className="text-[84px] leading-none text-foreground" style={{ fontFamily: face(design?.fonts.headingFamily) }}>Aa</span>
              <span className="text-[17px] text-foreground">{design?.fonts.headingFamily ?? design?.fonts.heading ?? 'Heading'}</span>
            </div>
            <p className="mt-3 text-[19px] leading-relaxed text-muted-foreground" style={{ fontFamily: face(design?.fonts.bodyFamily) }}>
              {design?.fonts.bodyFamily ?? design?.fonts.body ?? 'Body'} for tables, forms and every word people read.
            </p>
          </Reveal>
          {!decided && (
            <div className="space-y-3" aria-hidden>
              <div className="h-16 w-40 rounded-md bg-muted motion-safe:animate-pulse" />
              <div className="h-4 w-72 rounded bg-muted motion-safe:animate-pulse" />
              {thinking && <p className="line-clamp-3 max-w-[26rem] text-[14px] leading-relaxed text-muted-foreground">{thinking}</p>}
            </div>
          )}
        </section>
      </div>
      <div className="flex min-w-0 flex-col gap-6">
        <div className="overflow-hidden rounded-xl border border-border-strong bg-card shadow-[var(--shadow-md)]">
          <div className="flex items-center gap-2 border-b border-border px-4 py-2.5">
            {['#ec6a5e', '#f4bf4f', '#61c554'].map((x) => <span key={x} className="size-2.5 rounded-full" style={{ background: x }} />)}
            <span className="studio-num ml-2 text-[12px] text-muted-foreground">{data.name.toLowerCase().replace(/[^a-z0-9]+/g, '')}.app</span>
          </div>
          <div className="relative">
            {/* drawn in ink while the look is decided, then washed in the app's own colours */}
            <div className="grayscale"><PageSketch sketch={sampleSketch(data.name)} design={null} building={!decided} /></div>
            <Reveal k="look:wash" className="world-wash" base="absolute inset-0">
              <PageSketch sketch={sampleSketch(data.name)} design={design} />
            </Reveal>
          </div>
        </div>
        <Reveal k="look:name" className="world-type">
          <div className="text-[54px] leading-[1.05] text-foreground" style={{ fontFamily: face(design?.fonts.headingFamily) }}>{data.name}</div>
        </Reveal>
        {data.facets.length > 0 && (
          <Reveal k="look:direction" className="world-fade">
            <ul className="flex flex-wrap gap-2">
              {data.facets.map((f) => <li key={f} className="rounded-full border border-border px-3 py-1 text-[13px] text-muted-foreground">{f}</li>)}
            </ul>
          </Reveal>
        )}
      </div>
    </div>
  );
});

/** A colour of the look: a placeholder while it is decided, then dropped in with its name and value. */
function Swatch({ k, name, hex }: { k: string; name: string; hex?: string }) {
  const ph = usePhase(`look:swatch:${k}`);
  if (ph === 'hidden' || !hex) {
    return (
      <div aria-hidden>
        <div className="h-24 rounded-lg border border-dashed border-border-strong bg-muted/60 motion-safe:animate-pulse" />
        <div className="mt-2 text-[14px] text-muted-foreground">{name}</div>
        <div className="studio-num text-[12px] text-faint">—</div>
      </div>
    );
  }
  return (
    <div className={cn(ph === 'enter' && 'world-pop')}>
      <div className="h-24 rounded-lg border border-border shadow-[var(--shadow-sm)]" style={{ background: hex }} />
      <div className="mt-2 text-[14px] text-foreground">{name}</div>
      <div className="studio-num text-[12px] uppercase text-muted-foreground">{hex}</div>
    </div>
  );
}

/* ---------- the demo data ---------- */

export const CountsNode = memo(function CountsNode({ data }: NodeProps<Node<CountsData, 'counts'>>) {
  const ph = usePhase('counts');
  if (ph === 'hidden') return null;
  const max = Math.max(1, ...data.tables.map(([, n]) => n));
  return (
    <div className={cn('space-y-3', ph === 'enter' && 'world-fade')}>
      <div className="flex items-baseline justify-between text-[15px] text-muted-foreground"><span>Every table</span><span className="studio-num">{data.tables.reduce((n, [, x]) => n + x, 0)} rows</span></div>
      <ul className="space-y-2.5">
        {data.tables.map(([t, n], i) => (
          <li key={t}>
            <div className="flex items-baseline justify-between gap-2 text-[14px]"><span className="truncate text-foreground">{t}</span><span className="studio-num text-muted-foreground">{n}</span></div>
            <div className="mt-1 h-[4px] rounded-full bg-border">
              <div className={cn('h-full rounded-full', ph === 'enter' && 'world-bar')} style={{ width: `${(n / max) * 100}%`, background: 'var(--theater-accent)', animationDelay: `${i * 90}ms` }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
});

function SeedRow({ model, i, row, columns, types }: { model: string; i: number; row: Record<string, unknown>; columns: string[]; types: Record<string, string> }) {
  const ph = usePhase(`demo:${model}:${i}`);
  if (ph === 'hidden') return <tr className="h-10" />;
  return (
    <tr className={cn('h-10 border-t border-border', ph === 'enter' && 'world-type')}>
      {columns.map((c) => <td key={c} className={cn('max-w-[11rem] truncate px-3 text-[13px] text-foreground/90', types[c] === 'money' && 'studio-num text-right')}>{cell(row[c], types[c])}</td>)}
    </tr>
  );
}

export const SeedTableNode = memo(function SeedTableNode({ data }: NodeProps<Node<SeedTableData, 'seedTable'>>) {
  const ph = usePhase(`demo:${data.model}:0`);
  if (ph === 'hidden') return null;
  return (
    <div className={cn('overflow-hidden rounded-xl border border-border-strong bg-card shadow-[var(--shadow-sm)]', ph === 'enter' && 'world-fade')}>
      <div className="flex items-baseline justify-between border-b border-border px-4 py-3">
        <span className="studio-display text-[20px] text-foreground">{data.model}</span>
        <span className="studio-num text-[12px] text-muted-foreground">{data.total} rows</span>
      </div>
      <table className="w-full table-fixed text-left">
        <thead><tr className="h-10 bg-muted/50">{data.columns.map((c) => <th key={c} className="studio-num truncate px-3 text-[11px] font-normal text-muted-foreground">{c}</th>)}</tr></thead>
        <tbody>{data.rows.map((r, i) => <SeedRow key={i} model={data.model} i={i} row={r} columns={data.columns} types={data.types} />)}</tbody>
      </table>
    </div>
  );
});

export const PersonNode = memo(function PersonNode({ data }: NodeProps<Node<PersonData, 'person'>>) {
  const ph = usePhase(data.key);
  if (ph === 'hidden') return null;
  const initials = data.name.split(/\s+/).map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
  return (
    <div className={cn('flex h-full gap-3 rounded-xl border border-border bg-card p-3.5 shadow-[var(--shadow-sm)]', ph === 'enter' && 'world-pop')}>
      <span className="grid size-10 shrink-0 place-items-center rounded-full text-[14px] font-medium text-white" style={{ background: 'var(--theater-accent)' }}>{initials}</span>
      <div className="min-w-0">
        <div className="truncate text-[15px] text-foreground">{data.name}</div>
        <div className="text-[12px] text-muted-foreground">{data.role}</div>
        <div className="studio-num mt-1 truncate text-[11px] text-faint">{data.email}</div>
        {data.story && <p className="mt-1 line-clamp-1 text-[12px] text-muted-foreground">{data.story}</p>}
      </div>
    </div>
  );
});

/* ---------- the site map, then the pages ---------- */

export const AreaNode = memo(function AreaNode({ data }: NodeProps<Node<AreaData, 'area'>>) {
  const ph = usePhase(`area:${data.surface}`);
  const design = useStage((s) => (s.accent ? s.design : null));
  if (ph === 'hidden') return null;
  return (
    <div className={cn('h-full w-full rounded-2xl border border-border bg-card/40', ph === 'enter' && 'world-fade')}>
      <div className="flex items-center justify-between gap-6 px-6 pt-5">
        <div className="min-w-0">
          <div className="studio-display text-[28px] leading-tight text-foreground">{data.title}</div>
          <div className="studio-num mt-1 text-[13px] text-muted-foreground">{data.basePath || '/'} · {data.access}</div>
        </div>
        <div className="flex min-w-0 items-center gap-5 rounded-lg border border-border bg-card px-4 py-2.5">
          <div className="flex min-w-0 gap-4 text-[14px] text-foreground/85">{data.menu.map((m, i) => <span key={`${m}-${i}`} className="truncate">{m}</span>)}</div>
          <span className="shrink-0 rounded-md px-3 py-1 text-[13px]" style={{ background: design?.colors.primary ?? 'var(--theater-accent)', color: design?.colors.primaryForeground ?? 'var(--primary-foreground)' }}>
            {data.access === 'Everyone' ? 'Sign in' : 'Account'}
          </span>
        </div>
      </div>
    </div>
  );
});

/** A page: its card in the site map (what it is, its sections once mapped), then its browser frame on the wall. */
export const PageNode = memo(function PageNode({ data, width = 320 }: NodeProps<Node<PageNodeData, 'page'>>) {
  const ph = usePhase(data.key);
  const grown = useStage((s) => s.grown);
  const b = useStage((s) => s.pages[data.id]);
  const draft = useStage((s) => s.drafts[data.id]);
  const mapping = useStage((s) => s.mapPhase === 'mapping' || s.mapPhase === 'frame');
  const focused = useStage((s) => s.focus === data.id);
  const design = useStage((s) => (s.accent ? s.design : null));
  const mapper = useStage((s) => s.mappers[data.id]);
  if (ph === 'hidden') return null;
  const p = data.page;
  const writing = !!draft?.sketch.length && (!b?.state || b.state === 'planned' || b.state === 'writing');
  const state = cardState(p, b, writing, null, mapping);
  const sketch = writing ? draft!.sketch : b?.sketch?.length && b.state !== 'planned' ? b.sketch : null;
  const sections = p.map?.sections ?? [];
  const pill = (
    <span className={cn('flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px]', TONE[state.tone])}>
      {state.spin ? <Dots className="text-current" /> : null}{state.label}
    </span>
  );
  return (
    <div className={cn('relative h-full w-full', ph === 'enter' && 'world-pop')}>
      {!grown ? (
        <article className={cn('flex h-full flex-col overflow-hidden rounded-xl border bg-card shadow-[var(--shadow-sm)] transition-colors duration-500', state.tone === 'work' ? 'border-[color:var(--theater-accent)]' : state.tone === 'ok' ? 'border-success/40' : 'border-border')}>
          <header className="flex items-baseline justify-between gap-3 border-b border-border px-3.5 py-2.5">
            <span className="studio-display min-w-0 truncate text-[17px] text-foreground">{plainTitle(p)}</span>
            <span className="studio-num min-w-0 truncate text-[11px] text-faint">{p.path}</span>
          </header>
          <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-hidden px-3 py-2.5">
            <div className="flex flex-wrap gap-1 text-[10px]">
              <span className="rounded-full border border-border px-1.5 py-px text-muted-foreground">{KIND[p.kind] ?? p.kind}</span>
              {p.entity && <span className="rounded-full border border-border px-1.5 py-px text-muted-foreground">{p.entity}</span>}
              {data.who && <span className="truncate rounded-full border border-border px-1.5 py-px text-muted-foreground">{data.who}</span>}
            </div>
            {sections.length ? (
              <div className="space-y-1.5">{sections.slice(0, 2).map((s) => <SectionWire key={s.id} s={s} kind={p.kind} accent={design?.colors.primary} />)}</div>
            ) : (
              <div className={cn('relative overflow-hidden rounded-[4px] border border-dashed border-border px-2 py-2', state.spin && 'opacity-80')}>
                {state.spin && <div className="build-shimmer absolute inset-0" aria-hidden />}
                <KindWire kind={p.kind} />
              </div>
            )}
          </div>
          <footer className="flex items-center justify-between gap-2 border-t border-border px-3.5 py-2 text-[11px] text-muted-foreground">
            <span className="truncate">{sections.length ? `${sections.length} section${sections.length === 1 ? '' : 's'}` : 'From its one line'}</span>
            {pill}
          </footer>
        </article>
      ) : (
        <article className={cn('world-grow flex h-full flex-col overflow-hidden rounded-xl border bg-card shadow-[var(--shadow-md)] transition-[border-color,box-shadow] duration-500', focused ? 'border-[color:var(--theater-accent)] shadow-[0_0_0_4px_color-mix(in_oklab,var(--theater-accent)_16%,transparent)]' : state.tone === 'work' ? 'border-[color:var(--theater-accent)]/60' : 'border-border-strong')}>
          <div className="flex h-7 shrink-0 items-center gap-2 border-b border-border px-2.5">
            <span className="flex gap-1" aria-hidden>{['#ec6a5e', '#f4bf4f', '#61c554'].map((x) => <span key={x} className="size-[7px] rounded-full" style={{ background: x }} />)}</span>
            <span className="min-w-0 flex-1 truncate text-[11px] text-foreground/85">{plainTitle(p)} <span className="studio-num text-faint">{p.path}</span></span>
            {pill}
          </div>
          <div className="relative min-h-0 flex-1 bg-muted/40">
            {b?.shot ? (
              // eslint-disable-next-line @next/next/no-img-element -- a session-cookie picture from the API
              <img src={apiUrl(b.shot)} alt={`The ${plainTitle(p)} page`} className="world-fade size-full object-cover object-top" />
            ) : sketch ? (
              <PageSketch sketch={sketch} design={design} building={writing || !!state.spin} width={width - 2} />
            ) : (
              <div className="relative h-full overflow-hidden p-4">
                {state.spin && <div className="build-shimmer absolute inset-0" aria-hidden />}
                <KindWire kind={p.kind} />
              </div>
            )}
          </div>
        </article>
      )}
      {mapper && !grown && (
        <span className="world-pop absolute -top-4 right-3 flex items-center gap-1 rounded-full border bg-card py-0.5 pr-2.5 pl-1 text-[11px] shadow-[var(--shadow-sm)]" style={{ borderColor: 'var(--theater-accent)', color: 'var(--theater-accent)' }}>
          <AgentAvatar state="exploring" size={20} className="-my-1 [--av-paper:var(--card)]" />{mapper}
        </span>
      )}
      {grown && writing && b?.by && /^w\d+$/.test(b.by) && (
        <span className="world-pop absolute -top-4 right-3 flex items-center gap-1 rounded-full border bg-card py-0.5 pr-2.5 pl-1 text-[11px] shadow-[var(--shadow-sm)]" style={{ borderColor: 'var(--theater-accent)', color: 'var(--theater-accent)' }}>
          <AgentAvatar state="writing" size={20} className="-my-1 [--av-paper:var(--card)]" />Writer {b.by.slice(1)}
        </span>
      )}
      {data.lands.length > 0 && !grown && (
        <span className="absolute -top-3 left-3 rounded-full px-2 py-0.5 text-[10px]" style={{ background: 'var(--theater-accent)', color: 'var(--primary-foreground)' }}>{data.lands.join(', ')} land here</span>
      )}
    </div>
  );
});

export const nodeTypes = {
  region: RegionNode, table: TableNode, machine: MachineNode, flowsList: FlowsListNode, state: StateNode, look: LookNode, counts: CountsNode, seedTable: SeedTableNode, person: PersonNode, area: AreaNode, page: PageNode,
};
export const edgeTypes = { relation: RelationEdge, move: MoveEdge };
export { phaseOf };
