'use client';

/**
 * What the canvas is made of, drawn in Kiln: each node is laid out once and reads its own phase from the stage store —
 * hidden until it is revealed, then drawn in (an outline strokes on, the face fills, rows type in), changed (its colour
 * moves, its name retypes, a ring passes over it), or leaving (it fades, its line undraws) — then settled, so a node that
 * comes into view later is simply there, never performed twice. Every piece carries `data-key` (the world's key, for the
 * Brief view to light it from a sentence) and `data-cinder-perch` (the character sits on it). A role's colour is the
 * same everywhere it appears: a move's line and its label's border, its chips, its area, its pages, its demo people.
 */
import { memo, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { EdgeLabelRenderer, Handle, Position, getSmoothStepPath, type Edge, type EdgeProps, type Node, type NodeProps } from '@xyflow/react';
import type { MachineTransition, PageMapSection, Sketch } from 'studio-shared';
import { Icon } from '@/components/kiln/icon';
import { useGoogleFonts } from '@/components/studio/build/page-sketch';
import { HEAD, ROW, columnWords, shownColumns } from '@/components/studio/spec/erd-model';
import { COLOR, DASH, WIDTH, arrowHead, rounded } from '@/components/studio/spec/workflow-model';
import { srcUrl } from '@/lib/studio/api';
import { roleVars, toneOf } from '@/lib/studio/theater/roles';
import type {
  AreaData, CountsData, FlowsListData, LookData, MachineData, MoveEdgeData, PageNodeData, PersonData, RegionData, RelationEdgeData, SeedTableData, StateNodeData, TableData,
} from '@/lib/studio/theater/world';
import { cn } from '@/lib/utils';
import { KIND, cardState, human, plainTitle, type CardState } from './pages';
import { PageSketch } from './sketch';
import { phaseClass, useFresh, usePhase, useStage, type Phase, type StageState } from './store';

const HIDDEN_HANDLE = '!h-2 !w-2 !border-0 !bg-transparent !min-w-0 !min-h-0';

/** An outline that strokes itself on around a node as it arrives. */
function DrawBox({ w, h, r = 12 }: { w: number; h: number; r?: number }) {
  return (
    <svg className="pointer-events-none absolute inset-0 overflow-visible" width={w} height={h} aria-hidden>
      <rect x={0.75} y={0.75} width={Math.max(0, w - 1.5)} height={Math.max(0, h - 1.5)} rx={r} pathLength={1} className="world-draw" fill="none" style={{ stroke: 'var(--theater-accent)', strokeWidth: 1.75 }} />
    </svg>
  );
}

/** A number that counts up to its value as it arrives (≤ 800 ms); still, it is simply there. */
export function Count({ n, run }: { n: number; run: boolean }) {
  const reduced = useStage((s) => s.reduced);
  const el = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const node = el.current;
    if (!node || !run || reduced || n < 2) return;
    let raf = 0;
    const t0 = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / 800);
      node.textContent = String(Math.round(n * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); node.textContent = String(n); };
  }, [n, run, reduced]);
  return <span ref={el} className="k-num">{n}</span>;
}

/* ---------- roles ---------- */

/** A role as a chip in its own colour (a role the project does not know is quiet grey). */
export function RoleChip({ role, size = 'sm' }: { role: string; size?: 'sm' | 'md' }) {
  const tone = useStage((s) => toneOf(s.roles, role));
  const v = tone ? roleVars(tone) : null;
  return (
    <span
      className={cn('inline-flex shrink-0 items-center whitespace-nowrap rounded-full font-semibold transition-[background-color,color] duration-500', size === 'md' ? 'h-7 px-3 text-[14px]' : 'h-5 px-2 text-[11px]')}
      style={v ? { background: v.chip, color: v.ink } : { background: 'var(--muted)', color: 'var(--muted-foreground)' }}
    >
      {tone?.label ?? human(role.replace(/^@/, '').toLowerCase())}
    </span>
  );
}

/** A role's line colour, or null for a role the project does not know. */
const useRoleLine = (role: string | null | undefined) => useStage((s) => {
  const tone = role ? toneOf(s.roles, role) : null;
  return tone ? roleVars(tone).line : null;
});

/* ---------- regions ---------- */

export const RegionNode = memo(function RegionNode({ data }: NodeProps<Node<RegionData, 'region'>>) {
  const ph = usePhase(`region:${data.region}`);
  if (ph === 'hidden') return null;
  return (
    <div className={cn('pointer-events-none h-full w-full', phaseClass(ph, 'world-fade'))} data-key={`region:${data.region}`}>
      <div className="border-b border-border-strong pb-7">
        <h2 className="m-0 text-[48px] font-bold leading-[56px] tracking-[-0.02em] text-foreground">{data.title}</h2>
      </div>
    </div>
  );
});

/* ---------- the data model ---------- */

export const TableNode = memo(function TableNode({ data, width = 0, height = 0 }: NodeProps<Node<TableData, 'table'>>) {
  const ph = usePhase(data.key);
  const fresh = useFresh(data.key, 1800);
  const t = data.table;
  const words = data.detail === 'words';
  const cols = shownColumns(t, data.detail);
  const enter = ph === 'enter' && !data.base;
  return (
    <div className="relative h-full w-full">
      <Handle type="target" position={Position.Left} className={HIDDEN_HANDLE} />
      <Handle type="source" position={Position.Right} className={HIDDEN_HANDLE} />
      {ph !== 'hidden' && (
        <>
          <article
            data-key={data.key === 'base' ? `table:${t.id}` : data.key}
            data-cinder-perch
            aria-label={`${t.label}: ${cols.length} ${words ? 'fields' : 'columns'}`}
            className={cn(
              'h-full overflow-hidden rounded-xl border shadow-[var(--shadow-sm)] transition-[border-color,box-shadow] duration-700',
              data.base ? 'border-border bg-muted' : 'border-border-strong bg-card',
              enter && 'world-fill', ph !== 'enter' && phaseClass(ph, ''),
              fresh && !data.base && 'border-[color:var(--theater-accent)] shadow-[0_0_0_4px_color-mix(in_oklab,var(--theater-accent)_14%,transparent)]',
            )}
          >
            <header className="flex flex-col justify-center gap-0.5 border-b border-border px-5" style={{ height: HEAD }}>
              <div className="flex min-w-0 items-center gap-2">
                {data.base && <Icon name="lock-simple" className="text-muted-foreground" />}
                <h3 className={cn('m-0 truncate text-[28px] font-bold leading-[34px] tracking-[-0.01em]', data.base ? 'text-muted-foreground' : 'text-foreground')}>{t.label}</h3>
              </div>
              <p className="m-0 truncate text-[15px] leading-5 text-muted-foreground">
                {data.base ? 'Every app has this' : t.kind === 'enum' ? `${cols.length} choices` : words ? `${cols.length} ${cols.length === 1 ? 'field' : 'fields'}` : `${t.columns.length} columns`}
              </p>
            </header>
            <ul className="m-0 list-none py-2 pl-0">
              {cols.map((c, i) => (
                <li key={c.name} className={cn('flex items-center gap-2 px-5', enter && 'world-rise')} style={{ height: ROW, animationDelay: enter ? `${240 + Math.min(i, 14) * 45}ms` : undefined }}>
                  {words ? (
                    <>
                      <span className={cn('min-w-0 truncate text-[15px]', c.system ? 'text-faint' : 'text-foreground')}>{t.kind === 'enum' ? columnWords(c.name) : columnWords(c.name)}</span>
                      {c.fk && <Icon name="link-simple" size="sm" className="shrink-0 text-faint" />}
                    </>
                  ) : (
                    <>
                      <span className="grid w-4 shrink-0 place-items-center">
                        {c.pk ? <Icon name="key" size="sm" className="text-[var(--warning)]" /> : c.fk ? <Icon name="link-simple" size="sm" className="text-[var(--info)]" /> : null}
                      </span>
                      <span className={cn('min-w-0 truncate font-mono text-[13px]', c.system ? 'text-faint' : 'text-foreground')}>{c.name}</span>
                      {t.kind !== 'enum' && <span className="ml-auto shrink-0 font-mono text-[12px] text-muted-foreground">{c.type}{c.nullable ? '?' : ''}{c.unique && !c.pk ? ' ·u' : ''}</span>}
                    </>
                  )}
                </li>
              ))}
            </ul>
          </article>
          {enter && <DrawBox w={width} h={height} />}
        </>
      )}
    </div>
  );
});

export function RelationEdge({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }: EdgeProps<Edge<RelationEdgeData, 'relation'>>) {
  const ph = usePhase(data?.key ?? '');
  if (!data || ph === 'hidden') return null;
  const [path] = getSmoothStepPath({ sourceX, sourceY, targetX: targetX - 9, targetY, sourcePosition, targetPosition, borderRadius: 12 });
  const color = 'var(--line-strong)';
  const drawing = ph === 'enter' || ph === 'change';
  return (
    <g data-key={data.key} className={ph === 'leave' ? 'world-leave' : undefined}>
      <path d={path} fill="none" pathLength={drawing || ph === 'leave' ? 1 : undefined} className={drawing ? 'world-draw' : ph === 'leave' ? 'world-undraw' : undefined} style={{ stroke: color, strokeWidth: 1.75, strokeDasharray: drawing || ph === 'leave' ? undefined : data.optional ? '5 4' : undefined }} />
      <path d={`M ${targetX} ${targetY} L ${targetX - 10} ${targetY - 5} L ${targetX - 10} ${targetY + 5} Z`} className={drawing ? 'world-show' : undefined} style={{ fill: color }} />
    </g>
  );
}

/* ---------- the workflows ---------- */

export const MachineNode = memo(function MachineNode({ data }: NodeProps<Node<MachineData, 'machine'>>) {
  const ph = usePhase(data.key);
  if (ph === 'hidden') return null;
  return (
    <article data-key={data.key} data-cinder-perch aria-label={`${data.label}: ${data.summary}`} className={cn('h-full w-full rounded-2xl border border-border bg-card/70 transition-[width,height] duration-500', phaseClass(ph, 'world-fade'))}>
      <header className="px-6 pt-5">
        <h3 key={data.label} className={cn('m-0 text-[28px] font-bold leading-[34px] tracking-[-0.01em] text-foreground', ph === 'change' && 'world-type')}>{data.label}</h3>
        <p className="m-0 mt-1 text-[15px] leading-5 text-muted-foreground">{data.summary}</p>
        {data.roles.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{data.roles.map((r) => <RoleChip key={r} role={r} size="md" />)}</div>}
      </header>
    </article>
  );
});

/** The workflows that aren't state machines (a sign-up, standalone actions), as a short list beside them. */
export const FlowsListNode = memo(function FlowsListNode({ data }: NodeProps<Node<FlowsListData, 'flowsList'>>) {
  const ph = usePhase(data.key);
  if (ph === 'hidden') return null;
  return (
    <article data-key={data.key} data-cinder-perch className={cn('h-full w-full rounded-2xl border border-border bg-card/70 px-6 py-5', phaseClass(ph, 'world-fade'))}>
      <h3 className="m-0 text-[28px] font-bold leading-[34px] tracking-[-0.01em] text-foreground">Sign-ups and actions</h3>
      <p className="m-0 mt-1 text-[15px] leading-5 text-muted-foreground">What people do outside a workflow</p>
      <ul className="m-0 mt-4 list-none divide-y divide-border pl-0">
        {data.items.map((x, i) => (
          <li key={x.label} className={cn('flex items-center gap-3 py-3', ph === 'enter' && 'world-rise')} style={{ animationDelay: ph === 'enter' ? `${i * 160}ms` : undefined }}>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[15px] font-medium text-foreground">{x.label}</div>
              <div className="truncate text-[13px] text-muted-foreground">{x.summary}</div>
            </div>
            <div className="flex shrink-0 gap-1">{x.roles.slice(0, 3).map((r) => <RoleChip key={r} role={r} />)}</div>
          </li>
        ))}
      </ul>
    </article>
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
/** How long a token walks a path of `n` states (ms): the canvas keeps its clock going until it is done. */
export const tokenSpan = (n: number) => (n + 3) * TOKEN_STEP;

export const StateNode = memo(function StateNode({ data }: NodeProps<Node<StateNodeData, 'state'>>) {
  const ph = usePhase(data.key);
  const raw = data.key.split(':').slice(2).join(':');
  const current = useStage((s) => tokenOf(s, data.machine).at === raw);
  return (
    <div className="h-full w-full">
      <Handle type="target" position={Position.Top} className={HIDDEN_HANDLE} />
      <Handle type="source" position={Position.Bottom} className={HIDDEN_HANDLE} />
      {ph !== 'hidden' && (
        <div
          data-key={data.key}
          data-cinder-perch
          className={cn(
            'relative flex h-full items-center justify-center gap-2 rounded-full border-[1.5px] bg-card px-5 text-[15px] text-foreground transition-[border-color,box-shadow] duration-300',
            data.final ? (data.bad ? 'border-danger/70 outline-2 outline-offset-[3px] outline-danger/30 [outline-style:solid]' : 'border-success/70 outline-2 outline-offset-[3px] outline-success/40 [outline-style:solid]') : 'border-border-strong',
            phaseClass(ph, 'world-pop'),
            current && 'world-token border-[color:var(--theater-accent)]',
          )}
        >
          {data.initial && <span role="img" className="size-2.5 shrink-0 rounded-full bg-foreground" aria-label="Starts here" />}
          <span className={cn('truncate font-medium', ph === 'change' && 'world-type')}>{data.label}</span>
          {data.loops.length > 0 && (
            <span className="absolute -bottom-6 left-1/2 flex -translate-x-1/2 gap-1 whitespace-nowrap">
              {data.loops.slice(0, 2).map((l) => <span key={l} className="rounded-full border border-border bg-card px-1.5 text-[11px] text-muted-foreground">↻ {l}</span>)}
            </span>
          )}
        </div>
      )}
    </div>
  );
});

const EFFECT_ICON: Record<string, string> = { notify: 'bell', set: 'pencil-simple', create: 'plus', update: 'pencil-simple' };

/** What a move's label says: its words, then its marks (by itself, checks a rule, what it does, a timeout), then a chip per role that makes it. */
export function MoveLabelFace({ t }: { t: MachineTransition }) {
  return (
    <>
      {t.system && <span role="img" className="text-[var(--warning)]" aria-label="Happens by itself"><Icon name="gear-six" size="sm" /></span>}
      <span className="whitespace-nowrap text-foreground">{t.label}</span>
      {t.guarded && <span role="img" className="text-[var(--info)]" aria-label="Checks a rule first"><Icon name="shield-check" size="sm" /></span>}
      {[...new Set(t.effects)].slice(0, 3).map((k) => (EFFECT_ICON[k] ? <span key={k} role="img" className="text-muted-foreground" aria-label={k}><Icon name={EFFECT_ICON[k]} size="sm" /></span> : null))}
      {t.timeout && <span role="img" className="text-[var(--warning)]" aria-label={t.timeout}><Icon name="hourglass" size="sm" /></span>}
      {t.roles.map((r) => <RoleChip key={r} role={r} />)}
    </>
  );
}

export function MoveEdge({ data }: EdgeProps<Edge<MoveEdgeData, 'move'>>) {
  const ph = usePhase(data?.key ?? '');
  const hot = useStage((s) => !!data && tokenOf(s, data.machine).move === `${data.from}>${data.t.to}`);
  // the move is drawn in the colour of the role that makes it
  const line = useRoleLine(data?.t.roles[0]);
  if (!data || ph === 'hidden' || data.route.points.length < 2) return null;
  const pts = data.route.points;
  const path = rounded(pts);
  const color = hot ? 'var(--theater-accent)' : line ?? COLOR[data.style];
  const drawing = ph === 'enter' || ph === 'change';
  const label = data.route.label;
  return (
    <g data-key={data.key} className={ph === 'leave' ? 'world-leave' : undefined}>
      <path
        d={path} fill="none" pathLength={drawing || ph === 'leave' ? 1 : undefined} className={drawing ? 'world-draw' : ph === 'leave' ? 'world-undraw' : undefined}
        style={{ stroke: color, strokeWidth: hot ? 3.5 : WIDTH[data.style] + 0.5, strokeDasharray: drawing || ph === 'leave' ? undefined : DASH[data.style], transition: 'stroke 500ms var(--ease-out), stroke-width 300ms' }}
      />
      <path d={arrowHead(pts)} className={drawing ? 'world-show' : undefined} style={{ fill: color, transition: 'fill 500ms var(--ease-out)' }} />
      {label && data.label && (
        <EdgeLabelRenderer>
          <div
            data-key={data.key}
            className={cn(
              'nodrag nopan absolute flex max-w-[28rem] items-center gap-1.5 rounded-lg border-[1.5px] bg-card px-2.5 py-1 text-[13px] shadow-[var(--shadow-sm)] transition-[border-color] duration-500',
              drawing && 'world-show', ph === 'leave' && 'world-leave',
            )}
            style={{ transform: `translate(-50%, -50%) translate(${label.x + label.w / 2}px, ${label.y + label.h / 2}px)`, borderColor: hot ? 'var(--theater-accent)' : line ?? (data.style === 'happy' ? 'var(--line-control)' : 'var(--line-strong)') }}
          >
            <MoveLabelFace t={data.t} />
          </div>
        </EdgeLabelRenderer>
      )}
    </g>
  );
}

/* ---------- the look ---------- */

/** The look's colours as Studio names them (the design's keys, in reading order). */
export const LOOK: [string, string][] = [['background', 'Canvas'], ['card', 'Surface'], ['foreground', 'Ink'], ['primary', 'Accent'], ['accent', 'Highlight'], ['border', 'Lines']];

/** A page in the app's look, drawn while the real pages are still to come: its name, words, buttons, cards. */
const sampleSketch = (name: string): Sketch[] => [
  { k: 'nav' },
  { k: 'section', c: [{ k: 'text', n: 1 }, { k: 'heading', level: 1, t: name }, { k: 'text', n: 2 }, { k: 'row', c: [{ k: 'button', t: 'Get started', tone: 'primary' }, { k: 'button', t: 'Learn more' }] }] },
  { k: 'grid', n: 3, c: [{ k: 'section', n: 3, tone: 'muted' }, { k: 'section', n: 3, tone: 'muted' }, { k: 'section', n: 3, tone: 'muted' }] },
];

/** Shows its children from the moment `k` is revealed; `className` plays while it arrives, `base` always applies. */
function Reveal({ k, className, base, children, style }: { k: string; className?: string; base?: string; children: ReactNode; style?: CSSProperties }) {
  const ph = usePhase(k);
  if (ph === 'hidden') return null;
  return <div className={cn(base, ph === 'enter' && className)} style={style}>{children}</div>;
}

/** A browser's frame in Kiln: the page's name and address over it. */
function BrowserFrame({ title, path, right, children, className }: { title: string; path?: string; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col overflow-hidden rounded-xl border border-border-strong bg-card shadow-[var(--shadow-md)]', className)}>
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-border px-3">
        <Icon name="browser" size="sm" className="shrink-0 text-muted-foreground" />
        <span className="min-w-0 truncate text-[13px] font-medium text-foreground">{title}</span>
        {path && <span className="min-w-0 shrink-[1000] truncate font-mono text-[12px] text-muted-foreground">{path}</span>}
        {right && <span className="ml-auto flex shrink-0 items-center">{right}</span>}
      </div>
      <div className="relative min-h-0 flex-1">{children}</div>
    </div>
  );
}

export const LookNode = memo(function LookNode({ data }: NodeProps<Node<LookData, 'look'>>) {
  const design = useStage((s) => s.design);
  const thinking = useStage((s) => s.thinking);
  const ph = usePhase('region:look');
  const decided = usePhase('look:direction') !== 'hidden' && !!design;
  useGoogleFonts([design?.fonts.headingFamily, design?.fonts.bodyFamily]);
  if (ph === 'hidden') return null;
  const c = design?.colors ?? {};
  const face = (f?: string) => (f ? `"${f}"` : undefined);
  // once the look is made, only the colours it has (a look with no highlight shows none, not a "Not yet")
  const swatches = decided ? LOOK.filter(([k]) => c[k]) : LOOK;
  return (
    <div data-key="look" className={cn('grid h-full w-full', data.narrow ? 'grid-cols-1 content-start gap-10' : 'grid-cols-[440px_minmax(0,1fr)] gap-14', phaseClass(ph, 'world-fade'))}>
      <div className="space-y-10" data-cinder-perch>
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="m-0 text-[28px] font-bold leading-[34px] tracking-[-0.01em] text-foreground">Colours</h3>
            {!decided && <span className="flex items-center gap-2 text-[15px] text-[var(--ember-text)]"><span className="k-spinner k-spinner--heat" aria-hidden /> Designing the look</span>}
          </div>
          <div className="grid grid-cols-3 gap-4">
            {swatches.map(([k, name]) => <Swatch key={k} k={k} name={name} hex={decided ? c[k] : undefined} />)}
          </div>
        </section>
        <section className="space-y-4">
          <h3 className="m-0 text-[28px] font-bold leading-[34px] tracking-[-0.01em] text-foreground">Type</h3>
          {decided ? (
            <Reveal k="look:type" className="world-fade">
              <div className="flex items-baseline gap-5">
                <span className="text-[84px] leading-none text-foreground" style={{ fontFamily: face(design?.fonts.headingFamily) }}>Aa</span>
                <span className="text-[17px] text-foreground">{design?.fonts.headingFamily ?? design?.fonts.heading ?? 'Heading'}</span>
              </div>
              <p className="m-0 mt-3 text-[19px] leading-relaxed text-muted-foreground" style={{ fontFamily: face(design?.fonts.bodyFamily) }}>
                {design?.fonts.bodyFamily ?? design?.fonts.body ?? 'Body'} for tables, forms and every word people read.
              </p>
            </Reveal>
          ) : (
            <div className="space-y-3" aria-hidden>
              <div className="h-16 w-40 rounded-md bg-muted" />
              <div className="h-4 w-72 rounded bg-muted" />
              {thinking && <p className="m-0 line-clamp-3 max-w-[26rem] text-[14px] leading-relaxed text-muted-foreground">{thinking}</p>}
            </div>
          )}
        </section>
      </div>
      <div className="flex min-w-0 flex-col gap-6">
        <BrowserFrame title={data.name} path={`${data.name.toLowerCase().replace(/[^a-z0-9]+/g, '')}.app`}>
          {/* drawn in ink while the look is decided, then washed in the app's own colours */}
          <div className="grayscale"><PageSketch sketch={sampleSketch(data.name)} design={null} building={!decided} /></div>
          {decided && (
            <Reveal k="look:wash" className="world-wash" base="absolute inset-0">
              <PageSketch sketch={sampleSketch(data.name)} design={design} />
            </Reveal>
          )}
        </BrowserFrame>
        {decided && (
          <Reveal k="look:name" className="world-type">
            <div className="text-[54px] leading-[1.05] text-foreground" style={{ fontFamily: face(design?.fonts.headingFamily) }}>{data.name}</div>
          </Reveal>
        )}
        {data.facets.length > 0 && (
          <Reveal k="look:direction" className="world-fade">
            <ul className="m-0 flex list-none flex-wrap gap-2 pl-0">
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
        <div className="h-24 rounded-lg border border-dashed border-border-strong bg-muted/60" />
        <div className="mt-2 text-[15px] text-muted-foreground">{name}</div>
        <div className="font-mono text-[12px] text-faint">Not yet</div>
      </div>
    );
  }
  return (
    <div className={cn(ph === 'enter' && 'world-pop')}>
      <div className="h-24 rounded-lg border border-border shadow-[var(--shadow-sm)]" style={{ background: hex }} />
      <div className="mt-2 text-[15px] text-foreground">{name}</div>
      <div className="font-mono text-[12px] uppercase text-muted-foreground">{hex}</div>
    </div>
  );
}

/* ---------- the demo data ---------- */

/** A seed value as a person reads it: money in units (it is stored in cents), relative dates in words. */
export function cell(v: unknown, type?: string) {
  if (v === null || v === undefined) return '';
  if (type === 'money' && typeof v === 'number') return (v / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (typeof v === 'string') {
    const m = /^now(?:([+-])(\d+)d)?(?:@(\d{1,2}:\d{2}))?$/.exec(v);
    if (m) {
      const n = Number(m[2] ?? 0);
      const day = !n ? 'today' : m[1] === '-' ? (n === 1 ? 'yesterday' : `${n} days ago`) : n === 1 ? 'tomorrow' : `in ${n} days`;
      return m[3] ? `${day}, ${m[3]}` : day;
    }
    return /^[A-Z][A-Z_]+$/.test(v) ? human(v.toLowerCase()) : v;
  }
  return String(v);
}

export const CountsNode = memo(function CountsNode({ data }: NodeProps<Node<CountsData, 'counts'>>) {
  const ph = usePhase('counts');
  if (ph === 'hidden') return null;
  const max = Math.max(1, ...data.tables.map(([, n]) => n));
  const run = ph === 'enter';
  return (
    <section data-key="counts" data-cinder-perch className={cn('space-y-3', phaseClass(ph, 'world-fade'))}>
      <h3 className="m-0 text-[28px] font-bold leading-[34px] tracking-[-0.01em] text-foreground">Every table</h3>
      <p className="m-0 text-[15px] text-muted-foreground"><Count n={data.tables.reduce((n, [, x]) => n + x, 0)} run={run} /> rows</p>
      <ul className="m-0 list-none space-y-2.5 pl-0">
        {data.tables.map(([t, n], i) => (
          <li key={t}>
            <div className="flex items-baseline justify-between gap-2 text-[14px]"><span className="truncate text-foreground">{t}</span><span className="text-muted-foreground"><Count n={n} run={run} /></span></div>
            <div className="mt-1 h-[4px] rounded-full bg-border">
              <div className={cn('h-full rounded-full', run && 'world-bar')} style={{ width: `${(n / max) * 100}%`, background: 'var(--theater-accent)', animationDelay: run ? `${i * 90}ms` : undefined }} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
});

function SeedRow({ model, i, row, columns, types }: { model: string; i: number; row: Record<string, unknown>; columns: string[]; types: Record<string, string> }) {
  const ph = usePhase(`demo:${model}:${i}`);
  if (ph === 'hidden') return <tr className="h-10" />;
  return (
    <tr className={cn('h-10 border-t border-border', ph === 'enter' && 'world-type')}>
      {columns.map((c) => <td key={c} className={cn('max-w-[11rem] truncate px-4 text-[14px] text-foreground', types[c] === 'money' && 'k-num text-right')}>{cell(row[c], types[c])}</td>)}
    </tr>
  );
}

export const SeedTableNode = memo(function SeedTableNode({ data }: NodeProps<Node<SeedTableData, 'seedTable'>>) {
  const ph = usePhase(`demo:${data.model}:0`);
  if (ph === 'hidden') return null;
  return (
    <article data-key={data.key} data-cinder-perch className={cn('overflow-hidden rounded-xl border border-border-strong bg-card shadow-[var(--shadow-sm)]', phaseClass(ph, 'world-fade'))}>
      <header className="flex flex-col justify-center gap-0.5 border-b border-border px-5" style={{ height: 88 }}>
        <h3 className="m-0 truncate text-[28px] font-bold leading-[34px] tracking-[-0.01em] text-foreground">{data.model.replace(/([a-z0-9])([A-Z])/g, '$1 $2')}</h3>
        <p className="m-0 text-[15px] leading-5 text-muted-foreground"><Count n={data.total} run={ph === 'enter'} /> rows</p>
      </header>
      <table className="w-full table-fixed border-collapse text-left">
        <thead><tr className="h-10 bg-muted">{data.columns.map((c) => <th key={c} className="truncate px-4 text-[13px] font-medium text-muted-foreground">{human(c.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase())}</th>)}</tr></thead>
        <tbody>{data.rows.map((r, i) => <SeedRow key={i} model={data.model} i={i} row={r} columns={data.columns} types={data.types} />)}</tbody>
      </table>
    </article>
  );
});

export const PersonNode = memo(function PersonNode({ data }: NodeProps<Node<PersonData, 'person'>>) {
  const ph = usePhase(data.key);
  const tone = useStage((s) => toneOf(s.roles, data.roleName));
  if (ph === 'hidden') return null;
  const v = tone ? roleVars(tone) : null;
  const initials = data.name.split(/\s+/).map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
  return (
    <article data-key={data.key} data-cinder-perch className={cn('flex h-full gap-3 rounded-xl border bg-card p-3.5 shadow-[var(--shadow-sm)]', phaseClass(ph, 'world-pop'))} style={{ borderColor: v?.line ?? 'var(--line)' }}>
      <span className="grid size-10 shrink-0 place-items-center rounded-full text-[14px] font-semibold" style={v ? { background: v.chip, color: v.ink } : { background: 'var(--muted)', color: 'var(--muted-foreground)' }}>{initials}</span>
      <div className="min-w-0">
        <div className="truncate text-[15px] font-medium text-foreground">{data.name}</div>
        <div className="mt-0.5"><RoleChip role={data.roleName} /></div>
        <div className="mt-1 truncate font-mono text-[11px] text-faint">{data.email}</div>
      </div>
    </article>
  );
});

/* ---------- the site map, then the pages ---------- */

/** A page's state, in words, in Kiln's tones (work is the heat of something being made). */
const TONE: Record<CardState['tone'], string> = {
  quiet: 'bg-muted text-muted-foreground',
  work: 'bg-[var(--ember-soft)] text-[var(--ember-text)]',
  warn: 'bg-warning-soft text-[var(--warning)]',
  bad: 'bg-danger-soft text-danger',
  ok: 'bg-success-soft text-success',
};

function Bar({ w = 'flex-1', strong }: { w?: string; strong?: boolean }) {
  return <span className={cn('block h-1 rounded-full', w, strong ? 'bg-muted-foreground/45' : 'bg-muted-foreground/20')} />;
}

/** What a mapped section holds, drawn in a line or three: a table, a form's fields, a record's facts, its buttons. */
function SectionWire({ s, kind, accent }: { s: PageMapSection; kind: string; accent?: string }) {
  const fields = s.shows?.fields ?? [];
  const cols = Math.max(2, Math.min(4, fields.length || 3));
  const table = !!s.shows && (kind === 'list' || fields.length > 3) && kind !== 'form';
  const form = !!s.shows && kind === 'form';
  return (
    <div className="rounded-[4px] border border-border bg-background/50 px-1.5 py-1.5" title={s.intent}>
      <span className="block truncate text-[10px] font-medium text-muted-foreground">{s.title}</span>
      <div className="mt-1.5 space-y-1">
        {table && [0, 1, 2].map((r) => <div key={r} className="flex gap-1">{Array.from({ length: cols }, (_, c) => <Bar key={c} strong={r === 0} />)}</div>)}
        {form && [0, 1].map((r) => <div key={r} className="flex items-center gap-1.5"><Bar w="w-1/5" strong /><span className="block h-2.5 flex-1 rounded-[3px] border border-border" /></div>)}
        {!!s.shows && !table && !form && [0, 1].map((r) => <div key={r} className="flex gap-1.5"><Bar w="w-1/4" strong /><Bar w="w-1/2" /></div>)}
        {!s.shows && <><Bar w="w-4/5" /><Bar w="w-3/5" /></>}
        {!!s.actions?.length && <div className="flex gap-1 pt-0.5">{s.actions.slice(0, 3).map((a) => <span key={a} className="block h-2 w-8 rounded-full bg-foreground/60" style={accent ? { background: accent } : undefined} />)}</div>}
      </div>
    </div>
  );
}

/** A page not mapped yet, drawn as its kind: a list's rows, a record's facts, a form's fields, a home's blocks. */
function KindWire({ kind }: { kind: string }) {
  if (kind === 'list') return <div className="space-y-1.5">{[0, 1, 2, 3].map((r) => <div key={r} className="flex gap-1">{[0, 1, 2].map((c) => <Bar key={c} strong={r === 0} />)}</div>)}</div>;
  if (kind === 'form' || kind === 'settings' || kind === 'auth') return <div className="space-y-1.5">{[0, 1, 2].map((r) => <div key={r} className="flex items-center gap-1.5"><Bar w="w-1/5" strong /><span className="block h-2.5 flex-1 rounded-[3px] border border-border" /></div>)}</div>;
  if (kind === 'record') return <div className="space-y-1.5"><Bar w="w-2/5" strong />{[0, 1, 2].map((r) => <div key={r} className="flex gap-1.5"><Bar w="w-1/4" /><Bar w="w-1/2" /></div>)}</div>;
  return <div className="space-y-1.5"><span className="block h-6 rounded-[3px] bg-muted-foreground/10" /><div className="grid grid-cols-3 gap-1">{[0, 1, 2].map((c) => <span key={c} className="block h-4 rounded-[3px] border border-border" />)}</div></div>;
}

export const AreaNode = memo(function AreaNode({ data }: NodeProps<Node<AreaData, 'area'>>) {
  const ph = usePhase(data.key);
  const tone = useStage((s) => (data.role ? toneOf(s.roles, data.role) : null));
  const design = useStage((s) => (s.accent ? s.design : null));
  if (ph === 'hidden') return null;
  const v = tone ? roleVars(tone) : null;
  return (
    <section
      data-key={data.key}
      aria-label={data.title}
      className={cn('h-full w-full overflow-hidden rounded-2xl border-[1.5px] bg-card/40 transition-[border-color] duration-500', phaseClass(ph, 'world-fade'))}
      style={{ borderColor: v ? `color-mix(in oklab, ${v.line} 70%, transparent)` : 'var(--line)' }}
    >
      <header className="flex h-[104px] items-center justify-between gap-6 border-b px-6" data-cinder-perch style={{ background: v ? `color-mix(in oklab, ${v.chip} 60%, transparent)` : 'var(--surface-sunken)', borderColor: v ? `color-mix(in oklab, ${v.line} 35%, transparent)` : 'var(--line)' }}>
        <div className="min-w-0">
          <h3 className="m-0 truncate text-[28px] font-bold leading-[34px] tracking-[-0.01em]" style={{ color: v?.ink ?? 'var(--foreground)' }}>{data.title}</h3>
          <p className="m-0 mt-1 truncate text-[15px] leading-5 text-muted-foreground" style={v ? { color: v.ink } : undefined}><span className="font-mono">{data.basePath || '/'}</span> · {data.access}</p>
        </div>
        {/* an area as narrow as a column or two of pages keeps its title and folds its menu */}
        {data.w >= 640 && <div className="flex min-w-0 items-center gap-5 rounded-lg border border-border bg-card px-4 py-2.5">
          <div className="flex min-w-0 gap-4 text-[14px] text-foreground">{data.menu.map((m, i) => <span key={`${m}-${i}`} className="truncate">{m}</span>)}</div>
          <span className="shrink-0 rounded-md px-3 py-1 text-[13px] font-medium" style={{ background: design?.colors.primary ?? v?.line ?? 'var(--primary)', color: design ? design.colors.primaryForeground ?? design.colors['primary-foreground'] ?? '#ffffff' : v ? 'var(--card)' : 'var(--primary-foreground)' }}>
            {data.access === 'Everyone' ? 'Sign in' : 'Account'}
          </span>
        </div>}
      </header>
    </section>
  );
});

/** A page's picture from the running app; if it cannot be had (gone, or no API to ask), what was drawn of the page instead. */
export function Shot({ src, alt, className, children }: { src: string; alt: string; className?: string; children: ReactNode }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (failed === src) return <>{children}</>;
  // eslint-disable-next-line @next/next/no-img-element -- a session-cookie picture from the API
  return <img src={srcUrl(src)} alt={alt} className={className} onError={() => setFailed(src)} />;
}

/** The badge of the agent on a page: its mapper on the site map, its writer on the wall of pages (a Kiln icon, never a figure). */
function AgentBadge({ icon, label }: { icon: string; label: string }) {
  return (
    <span className="world-pop absolute -top-4 right-3 flex items-center gap-1.5 rounded-full border border-[color:var(--theater-accent)] bg-card py-0.5 pr-2.5 pl-2 text-[12px] font-medium text-[var(--ember-text)] shadow-[var(--shadow-sm)]">
      <Icon name={icon} size="sm" />{label}
    </span>
  );
}

function StatePill({ state }: { state: CardState }) {
  return (
    <span className={cn('flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium', TONE[state.tone])}>
      {state.spin && <span className="k-spinner size-2.5 border" aria-hidden />}{state.label}
    </span>
  );
}

/** A page: its card in the site map (what it is, who it is for, its sections once mapped), then its browser frame on the wall. */
export const PageNode = memo(function PageNode({ data, width = 320 }: NodeProps<Node<PageNodeData, 'page'>>) {
  const ph = usePhase(data.key);
  const grown = useStage((s) => s.grown);
  const b = useStage((s) => s.pages[data.id]);
  const draft = useStage((s) => s.drafts[data.id]);
  const mapping = useStage((s) => s.mapPhase === 'mapping' || s.mapPhase === 'frame');
  const focused = useStage((s) => s.focus === data.id);
  const design = useStage((s) => (s.accent ? s.design : null));
  const mapper = useStage((s) => s.mappers[data.id]);
  const line = useRoleLine(data.roles[0]);
  if (ph === 'hidden') return null;
  const p = data.page;
  const writing = !!draft?.sketch.length && (!b?.state || b.state === 'planned' || b.state === 'writing');
  const state = cardState(p, b, writing, null, mapping);
  const sketch = writing ? draft!.sketch : b?.sketch?.length && b.state !== 'planned' ? b.sketch : null;
  const sections = p.map?.sections ?? [];
  const edge = state.tone === 'work' ? 'var(--theater-accent)' : state.tone === 'ok' ? 'color-mix(in oklab, var(--success) 45%, transparent)' : line ? `color-mix(in oklab, ${line} 55%, transparent)` : 'var(--line)';
  return (
    // a page is a button a keyboard reaches (Enter presses it as a click does: the view opens it); `data-state` says where it is
    <div
      data-key={data.key} data-cinder-perch data-state={writing ? 'writing' : b?.state ?? 'planned'}
      className={cn('relative h-full w-full rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background', phaseClass(ph, 'world-pop'))}
      role="button" tabIndex={0} aria-label={`${plainTitle(p)}, ${state.label}`}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.click(); } }}
    >
      {!grown ? (
        <article className="flex h-full flex-col overflow-hidden rounded-xl border-[1.5px] bg-card shadow-[var(--shadow-sm)] transition-colors duration-500" style={{ borderColor: edge }}>
          <header className="border-b border-border px-3.5 pt-2.5 pb-2">
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate text-[17px] font-semibold text-foreground">{plainTitle(p)}</span>
              <span className="min-w-0 shrink-[1000] truncate font-mono text-[11px] text-faint">{p.path}</span>
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1">
              <span className="rounded-full border border-border px-1.5 text-[11px] leading-[18px] text-muted-foreground">{KIND[p.kind] ?? p.kind}</span>
              {data.roles.slice(0, 3).map((r) => <RoleChip key={r} role={r} />)}
              {!data.roles.length && data.who && <span className="truncate rounded-full border border-border px-1.5 text-[11px] leading-[18px] text-muted-foreground">{data.who}</span>}
            </div>
          </header>
          <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-hidden px-3 py-2.5">
            {sections.length ? (
              <div className="space-y-1.5">{sections.slice(0, 2).map((s) => <SectionWire key={s.id} s={s} kind={p.kind} accent={design?.colors.primary} />)}</div>
            ) : (
              <div className="relative overflow-hidden rounded-[4px] border border-dashed border-border px-2 py-2">
                {state.spin && <div className="build-shimmer absolute inset-0" aria-hidden />}
                <KindWire kind={p.kind} />
              </div>
            )}
          </div>
          <footer className="flex items-center justify-between gap-2 border-t border-border px-3.5 py-2 text-[12px] text-muted-foreground">
            <span className="truncate">{sections.length ? `${sections.length} section${sections.length === 1 ? '' : 's'}` : p.about ? 'From its one line' : 'Planned'}</span>
            <StatePill state={state} />
          </footer>
        </article>
      ) : (
        <BrowserFrame
          title={plainTitle(p)} path={p.path} right={<StatePill state={state} />}
          className={cn('world-grow h-full transition-[border-color,box-shadow] duration-500', focused && 'border-[color:var(--theater-accent)] shadow-[0_0_0_4px_color-mix(in_oklab,var(--theater-accent)_16%,transparent)]')}
        >
          <div className="h-full bg-muted/40">
            {(() => {
              const drawn = sketch ? (
                <PageSketch sketch={sketch} design={design} building={writing || !!state.spin} width={width - 3} />
              ) : (
                <div className="relative h-full overflow-hidden p-4">
                  {state.spin && <div className="build-shimmer absolute inset-0" aria-hidden />}
                  <KindWire kind={p.kind} />
                </div>
              );
              return b?.shot ? <Shot src={b.shot} alt={`The ${plainTitle(p)} page`} className="world-fade size-full object-cover object-top">{drawn}</Shot> : drawn;
            })()}
          </div>
        </BrowserFrame>
      )}
      {mapper && !grown && <AgentBadge icon="path" label={mapper} />}
      {grown && writing && b?.by && /^w\d+$/.test(b.by) && <AgentBadge icon="note-pencil" label={`Writer ${b.by.slice(1)}`} />}
      {data.lands.length > 0 && !grown && (
        <span className="absolute -top-3 left-3 rounded-full bg-foreground px-2 py-0.5 text-[11px] font-medium text-background">{data.lands.join(', ')} land{data.lands.length === 1 ? 's' : ''} here</span>
      )}
    </div>
  );
});

export const nodeTypes = {
  region: RegionNode, table: TableNode, machine: MachineNode, flowsList: FlowsListNode, state: StateNode, look: LookNode, counts: CountsNode, seedTable: SeedTableNode, person: PersonNode, area: AreaNode, page: PageNode,
};
export const edgeTypes = { relation: RelationEdge, move: MoveEdge };
export type { Phase };
