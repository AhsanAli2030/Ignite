'use client';

/**
 * The workflows of the Spec stage. Each state machine is drawn as states and the moves between them:
 * who makes each move (role chips), what it checks first (a guard), what it does (stamps, notices,
 * new rows) and which moves happen by themselves. A role lens shows one role's part; Play walks a
 * token along the happy path. Machines the brief implies wait as ghosts until the agent writes them.
 */
import '@xyflow/react/dist/style.css';

import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Background, BackgroundVariant, BaseEdge, Controls, EdgeLabelRenderer, Handle, Position, ReactFlow, ReactFlowProvider,
  getBezierPath, useReactFlow, type Edge, type EdgeProps, type Node, type NodeProps,
} from '@xyflow/react';
import { Bell, Clock, Pause, PenLine, Play, Plus, ShieldCheck, UserPlus, X, Zap } from 'lucide-react';
import { useTheme } from 'next-themes';
import { machineOf, workflowKey, workflowSummary, type Machine, type MachineTransition, type RawWorkflow } from 'studio-shared';
import { Dots } from '@/components/studio/primitives';
import { cn } from '@/lib/utils';
import { issueWorkflow, type SpecState } from '@/lib/studio/spec-state';
import {
  BAD_END, COLOR, DASH, NODE_H, WIDTH, arrowHead, happyPath, human, layoutMachine, machineLoops, machineMoves, nodeWidth, rounded, styleOf,
  type Pt, type Route, type Style,
} from './workflow-model';

/* ---------- nodes and edges ---------- */

export type StateData = { label: string; initial: boolean; final: boolean; bad: boolean; current: boolean; lit: boolean; dim: boolean; ghost: boolean; loops: string[] };
type StateNode = Node<StateData, 'state'>;

/**
 * A state as a pill: where the machine starts (a dot), ends (a double outline, red for a cancel or a rejection), the
 * moves that stay on it. `enter` rises it in; `children` carries the handles of the canvas it is drawn on.
 */
export function StateFace({ data, enter = true, className, children }: { data: StateData; enter?: boolean; className?: string; children?: ReactNode }) {
  return (
    <div
      className={cn(
        enter && 'spec-node-in',
        'relative flex h-full items-center justify-center gap-2 rounded-full border-[1.5px] px-5 text-sm transition-[opacity,box-shadow,border-color] duration-300',
        data.ghost ? 'border-dashed border-border-strong text-muted-foreground' : 'bg-card text-foreground',
        data.final ? (data.bad ? 'border-danger/60 outline-2 outline-offset-[3px] outline-danger/30 [outline-style:solid]' : 'border-success/70 outline-2 outline-offset-[3px] outline-success/40 [outline-style:solid]') : 'border-muted-foreground/60',
        (data.current || data.lit) && 'border-primary',
        data.current && 'spec-token',
        data.dim && 'opacity-30',
        className,
      )}
    >
      {children}
      {data.initial && <span className="size-2.5 shrink-0 rounded-full bg-primary" aria-label="Starts here" />}
      <span className="truncate font-medium">{data.label}</span>
      {data.loops.length > 0 && (
        <span className="absolute -bottom-6 left-1/2 flex -translate-x-1/2 gap-1 whitespace-nowrap">
          {data.loops.slice(0, 2).map((l) => <span key={l} className="rounded-full border border-border bg-card px-1.5 text-[0.6875rem] text-muted-foreground">↻ {l}</span>)}
        </span>
      )}
    </div>
  );
}

export const StatePill = memo(function StatePill({ data }: NodeProps<StateNode>) {
  return (
    <StateFace data={data}>
      <Handle type="target" position={Position.Top} className="!h-1.5 !w-1.5 !border-0 !bg-transparent" />
      <Handle type="source" position={Position.Bottom} className="!h-1.5 !w-1.5 !border-0 !bg-transparent" />
    </StateFace>
  );
});

type MoveData = { t: MachineTransition; route?: Route; style: Style; dim: boolean; hot: boolean; ghost: boolean; onPick: (t: MachineTransition) => void; onHover: (id: string | null) => void };
type MoveEdge = Edge<MoveData, 'move'>;

export const EFFECT_ICON: Record<string, typeof Bell> = { notify: Bell, set: PenLine, create: Plus, update: PenLine };

/** What a move's label says, in icons: by itself, checks a rule, its effects, a timeout, who makes it. */
export function MoveLabelFace({ t }: { t: MachineTransition }) {
  return (
    <>
      {t.system ? <Zap className="size-3.5 shrink-0 text-warning" aria-label="Happens by itself" /> : null}
      <span className="truncate text-foreground">{t.label}</span>
      {t.guarded && <ShieldCheck className="size-3.5 shrink-0 text-info" aria-label="Checks a rule first" />}
      {[...new Set(t.effects)].slice(0, 3).map((k) => {
        const I = EFFECT_ICON[k];
        return I ? <I key={k} className="size-3.5 shrink-0 text-muted-foreground" aria-label={k} /> : null;
      })}
      {t.timeout && <Clock className="size-3.5 shrink-0 text-warning" aria-label={t.timeout} />}
      {t.roles.length > 0 && <span className="studio-num shrink-0 rounded bg-muted px-1.5 text-[0.6875rem] text-muted-foreground">{t.roles.length > 1 ? `${t.roles[0].toLowerCase()} +${t.roles.length - 1}` : t.roles[0].toLowerCase()}</span>}
    </>
  );
}

export function MoveLine({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }: EdgeProps<MoveEdge>) {
  const [bezier, bx, by] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition });
  if (!data) return null;
  const { t, route, style, dim, hot, ghost } = data;
  const points = route?.points.length ? route.points : null;
  const path = points ? rounded(points) : bezier;
  const label = route ? route.label : { x: bx, y: by, w: 0, h: 0 };
  const color = hot ? 'var(--primary)' : ghost ? 'var(--border-strong)' : COLOR[style];
  const opacity = dim ? 0.12 : 1;
  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        className={cn(!ghost && 'spec-edge-draw')}
        style={{ stroke: color, strokeWidth: hot ? 3 : WIDTH[style], strokeDasharray: ghost ? '5 4' : DASH[style], opacity, transition: 'opacity 300ms, stroke 300ms' }}
      />
      {/* direction you can see: dashes run toward the target while the move is hovered or played */}
      {hot && <path d={path} fill="none" className="spec-flow-dash" style={{ stroke: 'var(--primary-foreground)', strokeWidth: 1.5, opacity: 0.9 }} />}
      {points && <path d={arrowHead(points)} style={{ fill: color, opacity, transition: 'opacity 300ms, fill 300ms' }} />}
      {label && (
      <EdgeLabelRenderer>
        <button
          type="button"
          onClick={() => data.onPick(t)}
          onMouseEnter={() => data.onHover(id)}
          onMouseLeave={() => data.onHover(null)}
          className={cn(
            'nodrag nopan pointer-events-auto absolute flex max-w-64 items-center gap-1.5 rounded-md border bg-card px-2.5 py-1 text-left text-[0.8125rem] shadow-[var(--shadow-sm)] transition-[opacity,border-color] duration-300 hover:border-primary',
            hot ? 'border-primary' : style === 'happy' ? 'border-foreground/40' : 'border-border-strong',
            dim && 'opacity-20',
          )}
          style={{ transform: `translate(-50%, -50%) translate(${label.x + label.w / 2}px, ${label.y + label.h / 2}px)` }}
        >
          <MoveLabelFace t={t} />
        </button>
      </EdgeLabelRenderer>
      )}
    </>
  );
}

const nodeTypes = { state: StatePill };
const edgeTypes = { move: MoveLine };

/* ---------- one machine ---------- */

function MachineCanvas({ m, ghost, issues }: { m: Machine; ghost: boolean; issues: string[] }) {
  const rf = useReactFlow();
  const { resolvedTheme } = useTheme();
  const [positions, setPositions] = useState<Record<string, Pt>>({});
  const [routes, setRoutes] = useState<Record<string, Route>>({});
  const [height, setHeight] = useState(520);
  const box = useRef<HTMLDivElement>(null);
  const [role, setRole] = useState<string | null>(null);
  const [picked, setPicked] = useState<MachineTransition | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const [step, setStep] = useState<number | null>(null);
  const path = useMemo(() => happyPath(m), [m]);
  const roles = useMemo(() => [...new Set(m.transitions.flatMap((t) => t.roles))], [m]);
  const moves = useMemo(() => machineMoves(m), [m]);
  const loops = useMemo(() => machineLoops(m), [m]);

  const shape = `${m.states.join(',')}#${moves.map((x) => `${x.from}>${x.t.to}`).join(',')}`;
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const out = await layoutMachine(m, moves);
      if (cancelled) return;
      setPositions(out.positions);
      setRoutes(out.routes);
      // the canvas grows to the machine, so it reads at full size; a taller machine opens at its start
      // (top-aligned, zoom ≥ 0.8) and the rest is a scroll away
      const gw = out.width;
      const gh = out.height;
      const h = Math.min(1100, Math.max(480, gh + 96));
      setHeight(h);
      requestAnimationFrame(() => {
        const w = box.current?.clientWidth ?? 900;
        const zoom = Math.min(1, (w - 32) / gw, Math.max(0.8, (h - 72) / gh));
        rf.setViewport({ x: Math.max(16, (w - gw * zoom) / 2), y: 52, zoom }, { duration: 300 });
      });
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the shape string stands for the machine
  }, [shape]);

  // Play: one move every 1.2 s, then rest on the end state
  useEffect(() => {
    if (step === null) return;
    if (step >= path.length) {
      const t = setTimeout(() => setStep(null), 1800);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setStep((s) => (s === null ? null : s + 1)), 1200);
    return () => clearTimeout(t);
  }, [step, path.length]);

  const current = step === null ? null : step === 0 ? m.initial : path[Math.min(step, path.length) - 1]?.to ?? m.initial;
  const moving = step !== null && step < path.length ? path[step] : null;
  const lens = (t: MachineTransition) => (role ? t.roles.includes(role) : true);
  const hoveredMove = hovered ? moves[Number(hovered.slice(1))] : undefined;

  const nodes: StateNode[] = m.states.filter((s) => positions[s]).map((s) => ({
    id: s,
    type: 'state',
    position: positions[s],
    style: { width: nodeWidth(s), height: NODE_H },
    draggable: false,
    data: {
      label: human(s), initial: s === m.initial, final: m.final.includes(s), bad: BAD_END.test(s), current: current === s, ghost,
      lit: !!hoveredMove && (hoveredMove.from === s || hoveredMove.t.to === s),
      dim: !!role && !m.transitions.some((t) => lens(t) && (t.to === s || t.from.includes(s))),
      loops: loops[s] ?? [],
    },
  }));
  const edges: MoveEdge[] = moves.map((x, i) => ({
    id: `e${i}`,
    source: x.from,
    target: x.t.to,
    type: 'move',
    data: {
      t: x.t, route: routes[`e${i}`], style: styleOf(x.t, path), dim: !lens(x.t), ghost, onPick: setPicked, onHover: setHovered,
      hot: (moving === x.t && current === x.from) || picked === x.t || hovered === `e${i}`,
    },
  }));

  return (
    <div>
      <div ref={box} className="spec-flow relative overflow-hidden rounded-lg border border-border bg-background transition-[height] duration-300" style={{ height }}>
        <ReactFlow
          nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} nodesConnectable={false} minZoom={0.3} maxZoom={1.6}
          onPaneClick={() => setPicked(null)} onEdgeMouseEnter={(_, e) => setHovered(e.id)} onEdgeMouseLeave={() => setHovered(null)}
          colorMode={resolvedTheme === 'dark' ? 'dark' : 'light'} proOptions={{ hideAttribution: true }}
        >
          <Background variant={BackgroundVariant.Dots} gap={22} size={1} color="var(--border)" />
          <Controls showInteractive={false} position="bottom-left" />
        </ReactFlow>

        <div className="pointer-events-none absolute inset-x-3 top-3 flex flex-wrap items-center gap-2">
          {path.length > 0 && !ghost && (
            <button type="button" onClick={() => setStep((s) => (s === null ? 0 : null))} className="pointer-events-auto inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-sm text-primary-foreground hover:bg-primary-bright">
              {step === null ? <><Play className="size-3.5" /> Play the happy path</> : <><Pause className="size-3.5" /> Stop</>}
            </button>
          )}
          {roles.length > 1 && (
            <div role="group" aria-label="Role lens" className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-md border border-border-strong bg-card p-0.5 text-sm">
              <button type="button" aria-pressed={!role} onClick={() => setRole(null)} className={cn('h-7 rounded-[4px] px-2', !role ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground')}>Everyone</button>
              {roles.map((r) => (
                <button key={r} type="button" aria-pressed={role === r} onClick={() => setRole(role === r ? null : r)} className={cn('h-7 rounded-[4px] px-2', role === r ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground')}>{human(r)}</button>
              ))}
            </div>
          )}
        </div>

        {(moving || (step !== null && step >= path.length)) && (
          <div className="studio-rise absolute inset-x-0 bottom-4 mx-auto w-fit max-w-[90%] rounded-full border border-border-strong bg-card px-4 py-1.5 text-sm shadow-[var(--shadow-md)]">
            {moving
              ? <><span className="text-muted-foreground">{human(moving.from.find((f) => f === current) ?? moving.from[0])}</span> → <span className="text-foreground">{human(moving.to)}</span> <span className="text-muted-foreground">· {moving.label}{moving.roles.length ? ` · ${moving.roles.map(human).join(', ')}` : moving.system ? ' · by itself' : ''}</span></>
              : <>Done: <span className="text-foreground">{human(current ?? '')}</span></>}
          </div>
        )}

        {picked && <MoveInspector t={picked} onClose={() => setPicked(null)} />}
        {issues.length > 0 && !picked && (
          <ul className="absolute top-14 right-3 w-72 space-y-1.5">
            {issues.slice(0, 4).map((i, n) => <li key={n} className="rounded-md border border-danger/30 bg-card px-2.5 py-1.5 text-meta text-danger shadow-[var(--shadow-sm)]">{i}</li>)}
          </ul>
        )}
      </div>
      <Legend />
    </div>
  );
}

/** How to read the diagram, in one line under it. */
function Legend() {
  const line = (dash?: string, color = 'var(--muted-foreground)', w = 2) => (
    <svg width="28" height="8" aria-hidden className="shrink-0"><path d="M1 4 H20" style={{ stroke: color, strokeWidth: w, strokeDasharray: dash }} /><path d="M27 4 L19 0.5 L19 7.5 Z" style={{ fill: color }} /></svg>
  );
  const item = (icon: React.ReactNode, text: string) => <span className="inline-flex items-center gap-1.5">{icon}{text}</span>;
  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-meta text-muted-foreground">
      {item(<span className="size-2.5 rounded-full bg-primary" />, 'Starts here')}
      {item(<span className="size-3 rounded-full border-[1.5px] border-success/70 outline-1 outline-offset-1 outline-success/40 [outline-style:solid]" />, 'Ends here')}
      {item(line(undefined, 'var(--foreground)', 2.5), 'The usual way through')}
      {item(line(), 'A person’s move')}
      {item(line('7 5'), 'Leaves the flow')}
      {item(line('2 5', 'var(--warning)'), 'Happens by itself')}
      {item(<ShieldCheck className="size-3.5 text-info" />, 'Checks a rule')}
      {item(<Bell className="size-3.5" />, 'Notifies')}
    </div>
  );
}

function MoveInspector({ t, onClose }: { t: MachineTransition; onClose: () => void }) {
  const row = (label: string, value: React.ReactNode) => (
    <div className="grid grid-cols-[5.5rem_1fr] gap-2 py-1.5"><dt className="studio-eyebrow pt-0.5">{label}</dt><dd className="text-sm">{value}</dd></div>
  );
  return (
    <aside className="studio-rise absolute top-14 right-3 w-80 max-w-[85%] rounded-lg border border-border-strong bg-card p-4 shadow-[var(--shadow-md)]">
      <div className="mb-2 flex items-start justify-between gap-2">
        <div>
          <div className="studio-eyebrow">Move</div>
          <div className="studio-display text-[1.25rem] leading-tight">{t.label}</div>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"><X className="size-4" /></button>
      </div>
      <dl className="divide-y divide-border">
        {row('From → to', <>{t.from.map(human).join(', ')} → <span className="text-foreground">{human(t.to)}</span></>)}
        {row('Who', t.roles.length ? t.roles.map(human).join(', ') : t.system ? 'The system, by itself' : '—')}
        {t.guarded && row('Checks', 'A rule must hold first')}
        {t.input.length > 0 && row('Asks for', t.input.join(', '))}
        {t.effects.length > 0 && row('Then', [...new Set(t.effects)].map((k) => ({ notify: 'notifies', set: 'records fields', create: 'creates a record', update: 'updates a record', use: 'runs a shared step' })[k] ?? k).join(', '))}
        {t.timeout && row('By itself', t.timeout)}
      </dl>
    </aside>
  );
}

/* ---------- other workflow kinds ---------- */

function OtherFlow({ w }: { w: RawWorkflow }) {
  if (w.kind === 'registration') {
    const fields = Object.keys((w.fields as Record<string, unknown>) ?? {});
    return (
      <div className="rounded-lg border border-border bg-card p-6">
        <div className="flex items-center gap-2 text-muted-foreground"><UserPlus className="size-4" /><span className="studio-eyebrow">Sign-up</span></div>
        <p className="studio-display mt-2 text-[1.375rem]">New {human(String(w.role))} accounts create a {String(w.principal)}</p>
        <p className="mt-2 text-sm text-muted-foreground">They give: {fields.length ? fields.join(', ') : 'an email and a password'}.</p>
      </div>
    );
  }
  return (
    <div className="rounded-lg border border-border bg-card p-6">
      <span className="studio-eyebrow">{w.kind === 'procedures' ? 'Actions' : w.kind}</span>
      <ul className="mt-3 divide-y divide-border">
        {(w.procedures ?? []).map((p) => (
          <li key={p.name} className="flex items-baseline justify-between gap-3 py-2.5">
            <span className="text-foreground">{p.label}</span>
            <span className="studio-num text-meta text-muted-foreground">{p.subject ? `${p.subject} · ` : ''}{p.roles.split('|').map(human).join(', ')} · {p.steps.length} step{p.steps.length === 1 ? '' : 's'}</span>
          </li>
        ))}
        {!w.procedures?.length && <li className="py-2 text-sm text-muted-foreground">{workflowSummary(w)}</li>}
      </ul>
    </div>
  );
}

/* ---------- the view ---------- */

/**
 * `draft`: the workflow the agent is writing right now, as far as it is complete — selected and drawn as it
 * grows (until the person picks another), then replaced by the file the agent puts.
 */
export function WorkflowLive({ state, draft }: { state: SpecState; draft?: RawWorkflow | null }) {
  const writing = state.live && draft?.kind && !state.workflows[workflowKey(draft)] ? draft : null;
  const writingKey = writing ? workflowKey(writing) : null;
  const items = useMemo(() => {
    const done = state.wfOrder.map((k) => ({ key: k, w: state.workflows[k], ghost: false, writing: false }));
    const now = writing ? [{ key: 'draft', w: writing, ghost: false, writing: true }] : [];
    const planned = state.plan.machines
      .filter((m) => !state.workflows[workflowKey(m)] && workflowKey(m) !== writingKey)
      .map((m) => ({ key: workflowKey(m), w: m, ghost: true, writing: false }));
    return [...done, ...now, ...planned];
  }, [state, writing, writingKey]);
  const [sel, setSel] = useState<string | null>(null);
  // the workflow the agent touched last pulses while the run is live
  const latest = useMemo(() => {
    const touched = Object.entries(state.touched).filter(([k]) => k.startsWith('workflow:'));
    return state.live && touched.length ? touched.reduce((a, b) => (b[1] > a[1] ? b : a))[0].slice('workflow:'.length) : null;
  }, [state.touched, state.live]);
  // follow the one being written, unless the person picked one
  const current = items.find((i) => i.key === sel) ?? (writing ? items.find((i) => i.writing) : undefined) ?? items.find((i) => i.w.kind === 'stateMachine') ?? items[0];
  const machine = current ? machineOf(current.w) : null;
  const issuesFor = (key: string) => state.issues.filter((i) => i.level === 'error' && issueWorkflow(i.where) === key).map((i) => i.message);

  if (!items.length) {
    return <div className="grid h-[560px] place-items-center rounded-lg border border-dashed border-border text-sm text-muted-foreground">{state.live ? (state.lanes.workflows.state === 'waiting' ? 'The workflows are written once the data model is checked.' : 'The workflows agent is reading the brief and the data model…') : 'No workflows in this spec.'}</div>;
  }
  return (
    <div className="grid gap-5 lg:grid-cols-[16rem_minmax(0,1fr)]">
      <ul className="space-y-1.5" aria-label="Workflows">
        {items.map((i) => {
          const m = machineOf(i.w);
          const active = current?.key === i.key;
          const fresh = i.key === latest;
          const n = issuesFor(i.key).length;
          return (
            <li key={i.key}>
              <button
                type="button"
                onClick={() => setSel(i.key)}
                className={cn(
                  'spec-node-in w-full rounded-lg border px-3 py-2.5 text-left transition-colors',
                  active ? 'border-foreground/50 bg-card-raised' : 'border-border bg-card hover:border-border-strong',
                  i.ghost && 'border-dashed opacity-60',
                  fresh && 'spec-pulse',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[0.9375rem] text-foreground">{i.w.label ?? (m ? `${m.subject} flow` : i.writing ? workflowKey(i.w) : i.key)}</span>
                  {i.writing ? <span className="flex shrink-0 items-center gap-1.5 text-[0.6875rem] text-primary"><Dots className="text-primary" /> Writing</span>
                    : i.ghost ? <span className="text-[0.6875rem] text-faint">planned</span> : n ? <span className="text-[0.6875rem] text-danger">{n} problem{n === 1 ? '' : 's'}</span> : null}
                </div>
                <div className="studio-num mt-0.5 text-[0.75rem] text-muted-foreground">{workflowSummary(i.w)}</div>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="min-w-0">
        {current && machine ? (
          <ReactFlowProvider key={current.key}>
            <MachineCanvas m={machine} ghost={current.ghost} issues={issuesFor(current.key)} />
          </ReactFlowProvider>
        ) : current?.writing && current.w.kind === 'stateMachine' ? (
          <div className="grid h-[480px] place-items-center rounded-lg border border-dashed border-border text-sm text-muted-foreground">
            <span className="flex items-center gap-2.5"><Dots className="text-primary" /> Writing its states…</span>
          </div>
        ) : current ? (
          <OtherFlow w={current.w} />
        ) : null}
      </div>
    </div>
  );
}
