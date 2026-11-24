'use client';

/**
 * What the canvas is made of, drawn in Kiln: each node is laid out once and reads its own phase from the stage store —
 * hidden until it is revealed, then drawn in (a hairline strokes on, the face fills, rows type in), changed (its colour
 * moves, its name retypes, its surface steps and fades back), or leaving (it fades, its line undraws) — then settled, so a node that
 * comes into view later is simply there, never performed twice. Every piece carries `data-key` (the world's key, for the
 * Brief view to light it from a sentence) and `data-cinder-perch` (the character sits on it). Quiet everywhere but the workflows:
 * neutral surfaces, hairlines, ink, and no coloured edge for any state. A role's colour is the same everywhere it appears: its line
 * on a workflow (the one rich thing on the canvas, a transit map), its dot in a legend, on a page, a demo person, the thin top edge of its area.
 */
import { memo, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { EdgeLabelRenderer, Handle, Position, getSmoothStepPath, type Edge, type EdgeProps, type Node, type NodeProps } from '@xyflow/react';
import type { MachineTransition, PageMapSection, Sketch } from 'studio-shared';
import { Icon } from '@/components/kiln/icon';
import { useGoogleFonts } from '@/components/studio/build/page-sketch';
import { HEAD, ROW, columnWords, shownColumns } from '@/components/studio/spec/erd-model';
import { DOT_Y, chevron, rounded } from '@/components/studio/spec/workflow-model';
import { srcUrl } from '@/lib/studio/api';
import { roleVars, toneOf } from '@/lib/studio/theater/roles';
import type {
  AreaData, CountsData, FlowsListData, LookData, MachineData, MoveEdgeData, PageNodeData, PersonData, RegionData, RelationEdgeData, SeedTableData, StateNodeData, TableData,
} from '@/lib/studio/theater/world';
import { cn } from '@/lib/utils';
import { KIND, cardState, human, plainTitle, type CardState } from './pages';
import { PageSketch } from './sketch';
import { phaseClass, useActiveRoles, usePhase, useStage, type Phase, type StageState } from './store';

const HIDDEN_HANDLE = '!h-2 !w-2 !border-0 !bg-transparent !min-w-0 !min-h-0';

/** A hairline that strokes itself on around a node as it arrives (neutral: the canvas marks nothing with a coloured edge). */
function DrawBox({ w, h, r = 12 }: { w: number; h: number; r?: number }) {
  return (
    <svg className="pointer-events-none absolute inset-0 overflow-visible" width={w} height={h} aria-hidden>
      <rect x={0.75} y={0.75} width={Math.max(0, w - 1.5)} height={Math.max(0, h - 1.5)} rx={r} pathLength={1} className="world-draw" fill="none" style={{ stroke: 'var(--line-strong)', strokeWidth: 1.25 }} />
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

/** A role's line colour, or null for a role the project does not know. */
const useRoleLine = (role: string | null | undefined) => useStage((s) => {
  const tone = role ? toneOf(s.roles, role) : null;
  return tone ? roleVars(tone).line : null;
});
/** A role's name in words. */
const useRoleName = (role: string) => useStage((s) => toneOf(s.roles, role)?.label ?? human(role.replace(/^@/, '').toLowerCase()));

/** A role's colour as a dot (grey for a role the project does not know): what marks a role on the workflows, where a chip would be loud. */
function RoleDot({ role, size = 8 }: { role: string; size?: number }) {
  const line = useRoleLine(role);
  return <span aria-hidden className="inline-block shrink-0 rounded-full" style={{ width: size, height: size, background: line ?? 'var(--text-muted)' }} />;
}

/** A role named quietly, its dot and its name (a page's people, a sign-up's, a piece's facts). */
export function RoleTag({ role, size = 'sm' }: { role: string; size?: 'sm' | 'md' }) {
  const label = useRoleName(role);
  return <span className={cn('inline-flex items-center whitespace-nowrap text-[var(--text-secondary)]', size === 'md' ? 'gap-1.5 text-[13px] leading-[22px]' : 'gap-1 text-[11px] leading-[18px]')}><RoleDot role={role} size={size === 'md' ? 8 : 6} />{label}</span>;
}

/**
 * A role in a workflow's legend, as a button (who can do what): pressed, the workflow keeps that role's stretches and stations at full strength and the
 * rest fade back, and the card says what the role can do; the pointer on it shows the same until it leaves. Pressed again (or Esc), it lets go.
 * Several pressed are compared, each in its colour.
 */
function RoleToggle({ machine, role }: { machine: string; role: string }) {
  const pressed = useStage((s) => !!s.roleFocus[machine]?.includes(role));
  const label = useRoleName(role);
  const peek = (on: boolean) => useStage.setState((s) => (on ? { peek: { machine, role } } : s.peek?.machine === machine && s.peek.role === role ? { peek: null } : {}));
  return (
    <button
      type="button" aria-pressed={pressed} aria-label={`What ${label} can do`}
      className={cn(
        'nodrag nopan inline-flex h-7 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full border-0 px-3 text-[13px] font-medium transition-[background-color,color,box-shadow] duration-[var(--dur-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]',
        pressed ? 'bg-[var(--surface-hover)] text-[var(--text)] shadow-[inset_0_0_0_1px_var(--line-strong)]' : 'bg-transparent text-[var(--text-secondary)] shadow-[inset_0_0_0_1px_var(--line)] hover:bg-[var(--surface-hover)] hover:text-[var(--text)]',
      )}
      onPointerEnter={() => peek(true)} onPointerLeave={() => peek(false)}
      onClick={(e) => {
        e.stopPropagation();
        useStage.setState((s) => {
          const on = s.roleFocus[machine] ?? [];
          // let go: what the pointer is on is not shown again until it comes back to it
          return pressed ? { roleFocus: { ...s.roleFocus, [machine]: on.filter((r) => r !== role) }, peek: null } : { roleFocus: { ...s.roleFocus, [machine]: [...on, role] } };
        });
      }}
    >
      <RoleDot role={role} />{label}
    </button>
  );
}

/** What each role shown on a workflow's card can do there, a line a role: each move's name lights its stretch when the pointer is on it. */
function RoleLines({ machine, roles }: { machine: string; roles: string[] }) {
  const moves = useStage((s) => s.roleMoves[machine]);
  const book = useStage((s) => s.roles);
  return (
    <div className="space-y-0.5" data-own-hover>
      {roles.map((r) => {
        const mine = (moves ?? []).filter((m) => m.roles.includes(r));
        return (
          <p key={r} className="m-0 flex min-w-0 items-center gap-2 text-[14px] leading-[22px] text-[var(--text-secondary)]">
            <RoleDot role={r} />
            <span className="min-w-0 truncate">
              <span className="font-semibold text-[var(--text)]">{toneOf(book, r)?.label ?? human(r.replace(/^@/, '').toLowerCase())} can:</span>{' '}
              {mine.length ? mine.map((m, i) => (
                <span key={m.key}>
                  <span className="cursor-default rounded-sm underline decoration-transparent underline-offset-4 transition-[text-decoration-color] duration-[var(--dur-hover)] hover:decoration-current" onPointerEnter={() => useStage.setState({ hover: m.key })} onPointerLeave={() => useStage.setState((s) => (s.hover === m.key ? { hover: null } : {}))}>{m.label}</span>
                  {i < mine.length - 1 ? ', ' : ''}
                </span>
              )) : 'nothing in this workflow'}
            </span>
          </p>
        );
      })}
    </div>
  );
}

/* ---------- regions ---------- */

export const RegionNode = memo(function RegionNode({ data }: NodeProps<Node<RegionData, 'region'>>) {
  const ph = usePhase(`region:${data.region}`);
  if (ph === 'hidden') return null;
  return (
    <div className={cn('pointer-events-none h-full w-full', phaseClass(ph, 'world-fade'))} data-key={`region:${data.region}`}>
      <div className="border-b border-[color:var(--line)] pb-7">
        {/* (its words take the pointer, so the character, which never stands over words, sees them) */}
        <h2 className="pointer-events-auto m-0 w-fit text-[48px] font-semibold leading-[56px] tracking-[-0.02em] text-[var(--text)]">{data.title}</h2>
      </div>
    </div>
  );
});

/* ---------- the data model ---------- */

export const TableNode = memo(function TableNode({ data, width = 0, height = 0 }: NodeProps<Node<TableData, 'table'>>) {
  const ph = usePhase(data.key);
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
              'h-full overflow-hidden rounded-xl border border-[color:var(--line)] transition-[background-color] duration-[var(--dur-base)]',
              data.base ? 'bg-[var(--surface-sunken)]' : 'bg-card',
              enter && 'world-fill', ph !== 'enter' && phaseClass(ph, ''),
            )}
          >
            <header className="flex flex-col justify-center gap-0.5 border-b border-border px-5" style={{ height: HEAD }}>
              <div className="flex min-w-0 items-center gap-2">
                {data.base && <Icon name="lock-simple" className="text-muted-foreground" />}
                <h3 className={cn('m-0 truncate text-[28px] font-semibold leading-[34px] tracking-[-0.01em]', data.base ? 'text-[var(--text-secondary)]' : 'text-[var(--text)]')}>{t.label}</h3>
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
      <path data-line d={path} fill="none" pathLength={drawing || ph === 'leave' ? 1 : undefined} className={drawing ? 'world-draw' : ph === 'leave' ? 'world-undraw' : undefined} style={{ stroke: color, strokeWidth: 1.75, strokeDasharray: drawing || ph === 'leave' ? undefined : data.optional ? '5 4' : undefined }} />
      <path d={`M ${targetX} ${targetY} L ${targetX - 10} ${targetY - 5} L ${targetX - 10} ${targetY + 5} Z`} className={drawing ? 'world-show' : undefined} style={{ fill: color }} />
    </g>
  );
}

/* ---------- the workflows ---------- */

/**
 * A workflow's card: its title, its roles as a legend (each a button: who can do what), then its line, or, while roles are shown, what each of them can
 * do. Quiet: a hairline and the card's surface; the diagram under its head (a transit map: spec/workflow-model.ts) is what has colour.
 */
export const MachineNode = memo(function MachineNode({ data }: NodeProps<Node<MachineData, 'machine'>>) {
  const ph = usePhase(data.key);
  const machine = data.key.slice(5);
  const active = useActiveRoles(machine);
  if (ph === 'hidden') return null;
  return (
    <article data-key={data.key} data-cinder-perch aria-label={`${data.label}: ${data.summary}`} className={cn('h-full w-full rounded-2xl border border-[color:var(--line)] bg-card transition-[width,height,background-color] duration-500', phaseClass(ph, 'world-fade'))}>
      <header className="px-7 pt-7">
        <h3 key={data.label} className={cn('m-0 text-[28px] font-semibold leading-[34px] tracking-[-0.01em] text-[var(--text)]', ph === 'change' && 'world-type')}>{data.label}</h3>
        {data.roles.length > 0 && <div className="mt-3 flex w-fit flex-wrap gap-1.5" role="group" aria-label="Who can do what" data-own-hover>{data.roles.map((r) => <RoleToggle key={r} machine={machine} role={r} />)}</div>}
        {/* its line, or what the roles shown can do (read out as it changes) */}
        <div className="mt-3 min-h-11" role="status" aria-live="polite">
          {active ? <RoleLines machine={machine} roles={active.split('|')} /> : <p className="m-0 text-[15px] leading-[22px] text-[var(--text-muted)]">{data.summary}</p>}
        </div>
      </header>
    </article>
  );
});

/** The workflows that aren't state machines (a sign-up, standalone actions), as a short list beside them. */
export const FlowsListNode = memo(function FlowsListNode({ data }: NodeProps<Node<FlowsListData, 'flowsList'>>) {
  const ph = usePhase(data.key);
  if (ph === 'hidden') return null;
  return (
    <article data-key={data.key} data-cinder-perch className={cn('h-full w-full rounded-2xl border border-[color:var(--line)] bg-card px-7 py-6', phaseClass(ph, 'world-fade'))}>
      <h3 className="m-0 text-[28px] font-semibold leading-[34px] tracking-[-0.01em] text-[var(--text)]">Sign-ups and actions</h3>
      <p className="m-0 mt-1.5 text-[15px] leading-5 text-[var(--text-muted)]">What people do outside a workflow</p>
      <ul className="m-0 mt-4 list-none divide-y divide-[color:var(--line)] pl-0">
        {data.items.map((x, i) => (
          <li key={x.label} className={cn('flex items-center gap-3 py-3', ph === 'enter' && 'world-rise')} style={{ animationDelay: ph === 'enter' ? `${i * 160}ms` : undefined }}>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[15px] font-medium text-[var(--text)]">{x.label}</div>
              <div className="truncate text-[13px] text-[var(--text-muted)]">{x.summary}</div>
            </div>
            <div className="flex shrink-0 items-center gap-2.5">{x.roles.slice(0, 3).map((r) => <RoleTag key={r} role={r} />)}</div>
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

/** The token: a small solid dot in ink, ringed by the card. It marks what is live or what just changed, and nothing else does. */
const TOKEN = { r: 5.5, ring: 2.5 };

/** The token travelling a stretch, from one end to the other in one step of its walk. */
function Token({ d }: { d: string }) {
  const motion = useRef<SVGAnimateMotionElement>(null);
  useEffect(() => { motion.current?.beginElement(); }, [d]);
  return (
    <circle r={TOKEN.r} fill="var(--text)" stroke="var(--card)" strokeWidth={TOKEN.ring} style={{ pointerEvents: 'none' }}>
      <animateMotion ref={motion} dur={`${TOKEN_STEP}ms`} path={d} begin="indefinite" fill="freeze" calcMode="spline" keyTimes="0;1" keySplines="0.45 0 0.2 1" />
    </circle>
  );
}

/**
 * A station: its dot on the line (the first a little larger, an end a ring, a bad end a muted ring) and its name set beside it, over the dot on the track
 * and under it on a way out. Its name sits on the card's surface, so a line passing behind it never crosses its words. While roles are shown on its
 * workflow, a station none of them moves to or from fades back. The token rests on it as it walks.
 */
export const StateNode = memo(function StateNode({ data, width = 0 }: NodeProps<Node<StateNodeData, 'state'>>) {
  const ph = usePhase(data.key);
  const raw = data.key.split(':').slice(2).join(':');
  const current = useStage((s) => tokenOf(s, data.machine).at === raw);
  const active = useActiveRoles(data.machine);
  const on = useStage((s) => (active ? !!s.stateRoles[data.key]?.some((r) => active.split('|').includes(r)) : true));
  const track = data.along >= 0;
  const y = track ? DOT_Y.track : DOT_Y.branch;
  const size = data.initial ? 16 : data.final ? 16 : 12;
  return (
    <div className="h-full w-full">
      <Handle type="target" position={Position.Top} className={HIDDEN_HANDLE} />
      <Handle type="source" position={Position.Bottom} className={HIDDEN_HANDLE} />
      {ph !== 'hidden' && (
        <div
          data-key={data.key} data-cinder-perch
          // (a mark on a station steps the ground of its name, `--station-bg`, never its whole box: the line runs on through its dot)
          className={cn('relative h-full w-full cursor-pointer !bg-transparent transition-opacity duration-[var(--dur-base)]', phaseClass(ph, 'world-pop'), current && 'world-token')}
          style={{ opacity: on ? 1 : 0.25 }}
        >
          <span
            className={cn('absolute left-1/2 max-w-full -translate-x-1/2 truncate whitespace-nowrap rounded-md px-1.5 text-[15px] font-medium leading-5 transition-[background-color] duration-[var(--dur-base)]', track ? 'top-0' : 'bottom-0', data.final && data.bad ? 'text-[var(--text-secondary)]' : 'text-[var(--text)]', ph === 'change' && 'world-type')}
            style={{ background: 'var(--station-bg, var(--card))', maxWidth: width }}
          >
            {data.label}
          </span>
          <span
            role={data.initial ? 'img' : undefined} aria-label={data.initial ? 'Starts here' : undefined}
            className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full transition-[background-color,box-shadow] duration-300"
            style={{
              left: '50%', top: y, width: size, height: size,
              background: data.final ? 'var(--card)' : 'var(--text)',
              boxShadow: data.final ? `inset 0 0 0 ${data.bad ? 2.5 : 3}px ${data.bad ? 'var(--text-muted)' : 'var(--text)'}, 0 0 0 3px var(--card)` : '0 0 0 3px var(--card)',
            }}
          />
          {current && <span aria-hidden className="world-pop absolute -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ left: '50%', top: y, width: TOKEN.r * 2, height: TOKEN.r * 2, background: 'var(--text)', boxShadow: `0 0 0 ${TOKEN.ring}px var(--card)` }} />}
          {data.loops.length > 0 && (
            <span className="absolute flex gap-2 whitespace-nowrap text-[12px] text-[var(--text-muted)]" style={{ left: `calc(50% + ${size / 2 + 8}px)`, top: y - (track ? -8 : 9) }}>
              {data.loops.slice(0, 2).map((l) => <span key={l}>↻ {l}</span>)}
            </span>
          )}
        </div>
      )}
    </div>
  );
});

/** What a move sets off that is worth a mark (every move changes its record: that one goes without saying). */
const EFFECT_ICON: Record<string, string> = { notify: 'bell', create: 'plus' };

/**
 * A move's name as it is set along its stretch: its words in ink, its marks muted (by itself, checks a rule, what it does, a wait: the facts on a press
 * say them in words), a colour dot per role that makes it, and their names while the pointer is on the move.
 */
function MoveName({ moveKey, t }: { moveKey: string; t: MachineTransition }) {
  const lit = useStage((s) => s.hover === moveKey);
  const book = useStage((s) => s.roles);
  const marks = [t.system && ['gear-six', 'Happens by itself'], t.guarded && ['shield-check', 'Checks a rule first'], ...[...new Set(t.effects)].slice(0, 3).map((k) => EFFECT_ICON[k] && [EFFECT_ICON[k], k]), t.timeout && ['hourglass', t.timeout]].filter(Boolean) as [string, string][];
  return (
    <>
      <span className="text-[var(--text)]">{t.label}</span>
      {marks.map(([icon, say]) => <span key={icon + say} role="img" aria-label={say} className="text-[var(--text-muted)]"><Icon name={icon} size="sm" /></span>)}
      {t.roles.length > 0 && (
        <span className="ml-0.5 flex items-center gap-1">
          {t.roles.map((r) => <RoleDot key={r} role={r} size={7} />)}
          {/* who makes it, in words: shown while the pointer is on the move, read out always */}
          <span className={lit ? 'ml-0.5 text-[12px] text-[var(--text-muted)]' : 'k-sr'}>{t.roles.map((r) => toneOf(book, r)?.label ?? human(r.replace(/^@/, '').toLowerCase())).join(', ')}</span>
        </span>
      )}
    </>
  );
}

/**
 * A move: a stretch of its role's line, in that role's colour; a move several roles make runs as their lines side by side, like a shared track; a move
 * that happens by itself is a dotted stretch in muted ink; a move back carries a small chevron where it arrives. Its name is set along it (under the
 * stretch on the track, on it elsewhere). While roles are shown on its workflow, a move none of them makes fades back. The token travels it.
 */
export function MoveEdge({ data }: EdgeProps<Edge<MoveEdgeData, 'move'>>) {
  const ph = usePhase(data?.key ?? '');
  const hot = useStage((s) => !!data && tokenOf(s, data.machine).move === `${data.from}>${data.t.to}`);
  const reduced = useStage((s) => s.reduced);
  const book = useStage((s) => s.roles);
  const active = useActiveRoles(data?.machine ?? '');
  if (!data || ph === 'hidden' || data.route.points.length < 2) return null;
  const t = data.t, r = data.route, label = r.label;
  const shown = active ? active.split('|') : null, mine = shown ? t.roles.filter((x) => shown.includes(x)) : t.roles, dim = !!shown && !mine.length;
  const colours = t.system || !t.roles.length ? [null] : (mine.length ? mine : t.roles).slice(0, 3).map((x) => { const tone = toneOf(book, x); return tone ? roleVars(tone).line : null; });
  const at = r.at ?? { x: 0, y: 0 };
  const [a, b] = [{ x: r.points[0].x - at.x, y: r.points[0].y - at.y }, { x: r.points[r.points.length - 1].x - at.x, y: r.points[r.points.length - 1].y - at.y }];
  const d = r.d ?? rounded(r.points.map((p) => ({ x: p.x - at.x, y: p.y - at.y })));
  // the lines side by side: offset across the stretch's way, centred on it
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1, n = { x: -(b.y - a.y) / len, y: (b.x - a.x) / len }, GAP = 3.5;
  const drawing = ph === 'enter' || ph === 'change';
  const into = a.y === b.y ? -1 : Math.sign(a.y - b.y);   // a move back arrives from over the track (an arc), or from under it (a way back up)
  return (
    <g data-key={data.key} className={ph === 'leave' ? 'world-leave' : undefined} transform={`translate(${at.x} ${at.y})`} style={{ opacity: dim ? 0.2 : 1, transition: 'opacity var(--dur-base) var(--ease-out)' }}>
      {colours.map((c, i) => {
        const o = (i - (colours.length - 1) / 2) * GAP;
        return (
          <path
            key={i} data-line d={d} fill="none" transform={o ? `translate(${n.x * o} ${n.y * o})` : undefined}
            stroke={c ?? 'var(--text-muted)'} strokeWidth={colours.length > 1 ? 2.5 : 3} strokeLinecap="round" strokeDasharray={drawing || ph === 'leave' ? undefined : t.system ? '0.1 6' : undefined}
            pathLength={drawing || ph === 'leave' ? 1 : undefined} className={drawing ? 'world-draw' : ph === 'leave' ? 'world-undraw' : undefined}
            style={{ transition: 'stroke 500ms var(--ease-out), stroke-width 200ms var(--ease-out)' }}
          />
        );
      })}
      {r.back && <path d={chevron({ x: b.x, y: b.y + into * 22 }, { x: b.x, y: b.y + into * 12 })} fill="none" stroke={colours[0] ?? 'var(--text-muted)'} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" className={drawing ? 'world-show' : undefined} />}
      {/* the stretch takes the pointer along all of it, wider than it is drawn */}
      <path data-hit d={d} fill="none" stroke="transparent" strokeWidth={18} style={{ pointerEvents: 'stroke', cursor: 'pointer' }} />
      {hot && !reduced && <Token d={d} />}
      {label && data.label && (
        <EdgeLabelRenderer>
          <div
            data-key={data.key}
            className={cn(
              // (a name takes the pointer: it lights its move and opens its facts, and the character sees its words)
              'nodrag nopan pointer-events-auto absolute flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md px-1.5 text-[13px] leading-[22px] transition-[background-color,opacity] duration-[var(--dur-base)]',
              drawing && 'world-show', ph === 'leave' && 'world-leave',
            )}
            style={{ transform: `translate(-50%, -50%) translate(${label.x + label.w / 2}px, ${label.y + label.h / 2}px)`, background: 'var(--station-bg, var(--card))', opacity: dim ? 0.25 : undefined }}
          >
            <MoveName moveKey={data.key} t={t} />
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
    <div data-key="look" className={cn('grid h-full w-full', 'grid-cols-[440px_minmax(0,1fr)] gap-14', phaseClass(ph, 'world-fade'))}>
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
    <div className={cn(ph === 'enter' && 'world-pop')} data-key={`look:swatch:${k}`}>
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
              <div className={cn('h-full rounded-full', run && 'world-bar')} style={{ width: `${(n / max) * 100}%`, background: 'var(--text-secondary)', animationDelay: run ? `${i * 90}ms` : undefined }} />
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
    <article data-key={data.key} data-cinder-perch className={cn('flex h-full gap-3 rounded-xl border border-[color:var(--line)] bg-card p-3.5 transition-[background-color] duration-[var(--dur-base)]', phaseClass(ph, 'world-pop'))}>
      <span className="grid size-10 shrink-0 place-items-center rounded-full text-[14px] font-semibold" style={v ? { background: v.chip, color: v.ink } : { background: 'var(--muted)', color: 'var(--muted-foreground)' }}>{initials}</span>
      <div className="min-w-0">
        <div className="truncate text-[15px] font-medium text-[var(--text)]">{data.name}</div>
        <div className="mt-0.5 flex items-center gap-1.5 text-[13px] text-[var(--text-secondary)]"><RoleDot role={data.roleName} />{tone?.label ?? human(data.roleName.toLowerCase())}</div>
        <div className="mt-1 truncate font-mono text-[11px] text-faint">{data.email}</div>
      </div>
    </article>
  );
});

/* ---------- the site map, then the pages ---------- */

/** A page's state, in words: quiet while it is planned, made or ready (its spinner says it is at work), in Kiln's tones only when it needs the person. */
const TONE: Record<CardState['tone'], string> = {
  quiet: 'bg-muted text-muted-foreground',
  work: 'bg-muted text-[var(--text)]',
  warn: 'bg-warning-soft text-[var(--warning)]',
  bad: 'bg-danger-soft text-danger',
  ok: 'bg-muted text-[var(--text-secondary)]',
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
      // a role's lane: a hairline round it, its role's colour only as a thin edge along its top (the public site has none)
      className={cn('h-full w-full overflow-hidden rounded-2xl border border-[color:var(--line)] bg-card/40 transition-[background-color] duration-[var(--dur-base)]', phaseClass(ph, 'world-fade'))}
      style={{ boxShadow: v ? `inset 0 3px 0 ${v.line}` : undefined }}
    >
      <header className="flex h-[104px] items-center justify-between gap-6 border-b border-[color:var(--line)] bg-[var(--surface-sunken)] px-6" data-cinder-perch>
        <div className="min-w-0">
          <h3 className="m-0 flex min-w-0 items-center gap-2.5 text-[28px] font-semibold leading-[34px] tracking-[-0.01em] text-[var(--text)]">{data.role && <RoleDot role={data.role} size={10} />}<span className="truncate">{data.title}</span></h3>
          <p className="m-0 mt-1 truncate text-[15px] leading-5 text-[var(--text-muted)]"><span className="font-mono">{data.basePath || '/'}</span> · {data.access}</p>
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
    <span className="world-pop absolute -top-4 right-3 flex items-center gap-1.5 rounded-full bg-card py-0.5 pr-2.5 pl-2 text-[12px] font-medium text-[var(--text-secondary)] shadow-[inset_0_0_0_1px_var(--line-strong),var(--shadow-sm)]">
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
  if (ph === 'hidden') return null;
  const p = data.page;
  const writing = !!draft?.sketch.length && (!b?.state || b.state === 'planned' || b.state === 'writing');
  const state = cardState(p, b, writing, null, mapping);
  const sketch = writing ? draft!.sketch : b?.sketch?.length && b.state !== 'planned' ? b.sketch : null;
  const sections = p.map?.sections ?? [];
  // a hairline whatever its state (its pill says it); one that needs the person keeps Kiln's tone
  const edge = state.tone === 'bad' ? 'color-mix(in oklab, var(--danger) 45%, transparent)' : 'var(--line)';
  return (
    // a page is a button a keyboard reaches (Enter presses it as a click does: the view opens it); `data-state` says where it is
    <div
      data-key={data.key} data-cinder-perch data-state={writing ? 'writing' : b?.state ?? 'planned'}
      className={cn('relative h-full w-full rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background', phaseClass(ph, 'world-pop'))}
      role="button" tabIndex={0} aria-label={`${plainTitle(p)}, ${state.label}`}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.click(); } }}
    >
      {!grown ? (
        <article className="flex h-full flex-col overflow-hidden rounded-xl border bg-card transition-[border-color,background-color] duration-[var(--dur-base)]" style={{ borderColor: edge }}>
          <header className="border-b border-border px-3.5 pt-2.5 pb-2">
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate text-[17px] font-semibold text-foreground">{plainTitle(p)}</span>
              <span className="min-w-0 shrink-[1000] truncate font-mono text-[11px] text-faint">{p.path}</span>
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1">
              <span className="rounded-full border border-border px-1.5 text-[11px] leading-[18px] text-muted-foreground">{KIND[p.kind] ?? p.kind}</span>
              {data.roles.slice(0, 3).map((r) => <RoleTag key={r} role={r} />)}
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
          className={cn('world-grow h-full transition-[border-color,box-shadow] duration-500', focused && 'border-[color:var(--line-strong)] shadow-[var(--shadow-lift)]')}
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
