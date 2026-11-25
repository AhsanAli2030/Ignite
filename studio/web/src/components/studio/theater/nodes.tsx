'use client';

/**
 * What the canvas is made of, drawn in Kiln: each node is laid out once and reads its own phase from the stage store —
 * hidden until it is revealed, then drawn in (a hairline strokes on, the face fills, rows type in), changed (its colour
 * moves, its name retypes, its surface steps and fades back), or leaving (it fades, its line undraws) — then settled, so a node that
 * comes into view later is simply there, never performed twice. Every piece carries `data-key` (the world's key, for the
 * Brief view to light it from a sentence) and `data-cinder-perch` (the character sits on it). Quiet everywhere but the workflows:
 * neutral surfaces, hairlines, ink, and no coloured edge for any state. A role's colour is the same everywhere it appears: the moves
 * it makes on a workflow (the one rich thing on the canvas), its dot in a legend, on a page, a demo person, the thin top edge of its area.
 */
import { memo, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { EdgeLabelRenderer, Handle, Position, getSmoothStepPath, useStore, type Edge, type EdgeProps, type Node, type NodeProps } from '@xyflow/react';
import type { MachineTransition, PageMapSection, Sketch } from 'studio-shared';
import { Icon } from '@/components/kiln/icon';
import { useGoogleFonts } from '@/components/studio/build/page-sketch';
import { HEAD, ROW, columnWords, shownColumns } from '@/components/studio/spec/erd-model';
import { ARROW, boxWidth } from '@/components/studio/spec/workflow-model';
import { srcUrl } from '@/lib/studio/api';
import { LIST } from '@/lib/studio/theater/film-world';
import { roleVars, toneOf } from '@/lib/studio/theater/roles';
import type {
  AreaData, CountsData, FlowsListData, LookData, MachineData, MoveEdgeData, PageNodeData, PersonData, RegionData, RelationEdgeData, SeedTableData, StateNodeData, TableData,
} from '@/lib/studio/theater/world';
import { cn } from '@/lib/utils';
import { KIND, cardState, human, plainTitle, type CardState } from './pages';
import { PageSketch } from './sketch';
import { phaseClass, useActiveRoles, usePhase, useStage, type Phase, type StageState } from './store';

const HIDDEN_HANDLE = '!h-2 !w-2 !border-0 !bg-transparent !min-w-0 !min-h-0';

/** A hairline that strokes itself on around a node as it arrives (neutral: the canvas marks nothing with a coloured edge). The film's cards draw with it too (./film-nodes.tsx). */
export function DrawBox({ w, h, r = 12 }: { w: number; h: number; r?: number }) {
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
export function RoleDot({ role, size = 8 }: { role: string; size?: number }) {
  const line = useRoleLine(role);
  return <span aria-hidden className="inline-block shrink-0 rounded-full" style={{ width: size, height: size, background: line ?? 'var(--text-muted)' }} />;
}

/** A role named quietly, its dot and its name (a page's people, a sign-up's, a piece's facts; `lg`: a one-step action's in a part's lane of the film). */
export function RoleTag({ role, size = 'sm' }: { role: string; size?: 'sm' | 'md' | 'lg' }) {
  const label = useRoleName(role);
  return <span className={cn('inline-flex items-center whitespace-nowrap text-[var(--text-secondary)]', size === 'lg' ? 'gap-2 text-[15px] leading-[22px]' : size === 'md' ? 'gap-1.5 text-[13px] leading-[22px]' : 'gap-1 text-[11px] leading-[18px]')}><RoleDot role={role} size={size === 'lg' ? 10 : size === 'md' ? 8 : 6} />{label}</span>;
}

/**
 * A role in a workflow's legend, as a button (who can do what): pressed, the workflow keeps that role's moves and boxes at full strength and the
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

/** What each role shown on a workflow's card can do there, a line a role: each move's name lights its move when the pointer is on it. */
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

/**
 * A region: its heading over a hairline, when it has one (the film's first scene, the app, is bare: its name is its heading). In the film a heading has
 * its step over it (`eyebrow`, in Studio's ember) and a line under it that says what the region shows (theater/film-world.ts `bandOf` sizes them).
 */
export const RegionNode = memo(function RegionNode({ data }: NodeProps<Node<RegionData, 'region'>>) {
  const ph = usePhase(`region:${data.region}`);
  if (ph === 'hidden') return null;
  // a scene of the film (its step over its heading, or the app's, bare) has a slow glow behind it, lit while the camera is on it (app/globals.css `.world-aura`)
  const scene = !!data.eyebrow || data.region === 'intro';
  return (
    <div className={cn('pointer-events-none relative h-full w-full', phaseClass(ph, 'world-fade'))} data-key={`region:${data.region}`}>
      {scene && <div aria-hidden className="world-aura" />}
      {data.title && (
        <div className={cn('border-b border-[color:var(--line)]', data.eyebrow ? 'pb-8' : 'pb-7')}>
          {/* (its words take the pointer, so the character, which never stands over words, sees them) */}
          {data.eyebrow && (
            <p className="pointer-events-auto m-0 mb-2 flex w-fit items-center gap-3 text-[22px] font-semibold leading-[30px] text-[var(--ember-text)]">
              <span aria-hidden className="h-[3px] w-8 rounded-full bg-[var(--ember)]" />{data.eyebrow}
            </p>
          )}
          <h2 className="pointer-events-auto m-0 w-fit text-[48px] font-semibold leading-[56px] tracking-[-0.02em] text-[var(--text)]">{data.title}</h2>
          {data.line && <p className="pointer-events-auto m-0 mt-2.5 w-fit max-w-full text-[22px] leading-[32px] text-[var(--text-muted)] [overflow-wrap:anywhere]">{data.line}</p>}
        </div>
      )}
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
 * A workflow's card: its title, its line under it, its roles as a legend (each a button: who can do what), what the roles shown can do, then its diagram
 * (spec/workflow-model.ts): boxes and the moves between them, the one thing on the card with colour. Quiet: a hairline and the card's surface. Where the
 * world draws the interview's film, its line in Simple is the film's (`caption`: "A booking goes: Booked → In progress → Completed"); Technical, and every
 * other world, keeps its count of states and moves.
 */
export const MachineNode = memo(function MachineNode({ data }: NodeProps<Node<MachineData, 'machine'>>) {
  const ph = usePhase(data.key);
  const machine = data.key.slice(5);
  const active = useActiveRoles(machine);
  const simple = useStage((s) => s.detail === 'simple');
  if (ph === 'hidden') return null;
  const line = simple && data.caption ? data.caption : data.summary;
  // in the film (Simple), the workflow's name in plain words: "Appointment lifecycle" reads as "Appointments", never the jargon; its line says how its
  // record goes, its way through as chips under it
  const title = data.film && simple ? plainFlow(data.label) : data.label;
  const path = data.film ? data.path ?? [] : [];
  const said = simple && data.goes && path.length ? `${data.goes}:` : line;
  return (
    <article
      data-key={data.key} data-cinder-perch aria-label={`${data.label}: ${line}`}
      // (in the film, a pane of the film's glass in its module's card, blooming as it lands: app/globals.css `.world-glass`)
      className={cn('h-full w-full rounded-2xl transition-[width,height,background-color] duration-500', data.film ? 'world-glass world-glass--flat' : 'border border-[color:var(--line)] bg-card', phaseClass(ph, 'world-fade'), data.film && ph === 'enter' && 'world-land')}
    >
      {/* (its padding is the drawing's, spec/workflow-model.ts `PAD_X`: the first box stands under the title) */}
      <header className="px-7 pt-7">
        {/* (in the film, every word whole: the card's head is as tall as they need, theater/film-world.ts `machineHeadH`) */}
        <h3 key={data.label} className={cn('m-0 text-[28px] font-semibold leading-[34px] tracking-[-0.01em] text-[var(--text)]', data.film ? '[overflow-wrap:anywhere]' : 'truncate', ph === 'change' && 'world-type')}>{title}</h3>
        <p className={cn('m-0 mt-1 text-[15px] leading-[22px] text-[var(--text-muted)]', data.film ? '[overflow-wrap:anywhere]' : 'truncate')}>{said}</p>
        {path.length > 0 && (
          <ol className="m-0 mt-2 flex list-none flex-wrap gap-1.5 pl-0" aria-label="Its way through">
            {path.map((x, i) => (
              <li key={`${i}:${x}`} className="flex max-w-full items-center gap-1.5">
                {i > 0 && <Icon name="arrow-right" size="sm" className="shrink-0 text-[var(--text-subtle)]" />}
                <span className="min-w-0 rounded-md border border-[color:var(--line)] bg-[var(--surface-sunken)] px-2.5 py-0.5 text-[15px] font-medium leading-[22px] text-[var(--text-secondary)] [overflow-wrap:anywhere]">{x}</span>
              </li>
            ))}
          </ol>
        )}
        {data.roles.length > 0 && <div className="mt-4 flex w-fit flex-wrap gap-1.5" role="group" aria-label="Who can do what" data-own-hover>{data.roles.map((r) => <RoleToggle key={r} machine={machine} role={r} />)}</div>}
        {/* what the roles shown can do (read out as it changes): the drawing leaves room over its boxes for a line a role */}
        <div className="mt-3" role="status" aria-live="polite">{active && <RoleLines machine={machine} roles={active.split('|')} />}</div>
      </header>
    </article>
  );
});

/**
 * The workflows that aren't state machines (a sign-up, standalone actions), as a short list beside them. In a part's lane of the film (`film`: its one-step
 * actions, `title` and `line`) each reads at 15 px, 12 on screen at the workflows' floor (canvas.tsx `FLOOR`): its name, what it is done on, then who does it
 * on a line of their own, every word and every role whole (wrapping onto more lines).
 */
export const FlowsListNode = memo(function FlowsListNode({ data }: NodeProps<Node<FlowsListData, 'flowsList'>>) {
  const ph = usePhase(data.key);
  if (ph === 'hidden') return null;
  if (data.film) return <FilmList data={data} ph={ph} />;
  return (
    <article data-key={data.key} data-cinder-perch className={cn('h-full w-full rounded-2xl border border-[color:var(--line)] bg-card px-7 py-6', phaseClass(ph, 'world-fade'))}>
      <h3 className="m-0 text-[28px] font-semibold leading-[34px] tracking-[-0.01em] text-[var(--text)]">{data.title ?? 'Sign-ups and quick actions'}</h3>
      <p className="m-0 mt-1.5 text-[15px] leading-5 text-[var(--text-muted)]">{data.line ?? 'Things people do in one click'}</p>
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

/**
 * A module's quick actions in the film (`flows:<part>`, theater/film-world.ts `LIST`, `laneListH`: the same numbers): its heading beside its icon, then a
 * tidy row per action, its icon, its name, what it is done on, who does it, every word and every role whole (wrapping onto more lines). The rows rise one
 * after another as the list arrives.
 */
function FilmList({ data, ph }: { data: FlowsListData; ph: Phase }) {
  return (
    <article
      data-key={data.key} data-cinder-perch
      className={cn('h-full w-full rounded-2xl world-glass world-glass--flat', phaseClass(ph, 'world-fade'), ph === 'enter' && 'world-land')}
      style={{ padding: `${LIST.padTop}px ${LIST.padX}px ${LIST.padBottom}px` }}
    >
      <header className="flex items-start" style={{ gap: LIST.gap }}>
        <span className="world-well grid shrink-0 place-items-center rounded-xl text-[var(--text-muted)]" style={{ width: LIST.icon, height: LIST.icon }}>
          <Icon name="cursor-click" size="lg" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="m-0 text-[22px] font-semibold leading-[30px] text-[var(--text)] [overflow-wrap:anywhere]">{data.title ?? 'Quick actions'}</h3>
          <p className="m-0 text-[15px] leading-[22px] text-[var(--text-muted)] [overflow-wrap:anywhere]">{data.line ?? 'Things people do in one click'}</p>
        </div>
      </header>
      <ul className="m-0 mt-4 list-none divide-y divide-[color:var(--line)] border-t border-[color:var(--line)] pl-0">
        {data.items.map((x, i) => (
          <li key={x.label} className={cn('flex items-start py-3', ph === 'enter' && 'world-rise')} style={{ gap: LIST.gap, animationDelay: ph === 'enter' ? `${i * 160}ms` : undefined }}>
            <span className="grid shrink-0 place-items-center rounded-full bg-[var(--surface-active)] text-[var(--text-muted)]" style={{ width: LIST.dot, height: LIST.dot }}>
              <Icon name="arrow-right" size="sm" />
            </span>
            {/* (every word whole, every role's tag: the list is as tall as they need) */}
            <div className="min-w-0 flex-1">
              <div className="text-[16px] font-semibold leading-[24px] text-[var(--text)] [overflow-wrap:anywhere]">{x.label}</div>
              <div className="text-[15px] leading-[22px] text-[var(--text-muted)] [overflow-wrap:anywhere]">{x.summary}</div>
              {x.roles.length > 0 && <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">{x.roles.map((r) => <RoleTag key={r} role={r} size="lg" />)}</div>}
            </div>
          </li>
        ))}
      </ul>
    </article>
  );
}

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
const TOKEN = { r: 4.5, ring: 2 };

/** The token travelling a move, from the edge of one box to the edge of the next in one step of its walk (and resting there). */
function Token({ d }: { d: string }) {
  const motion = useRef<SVGAnimateMotionElement>(null);
  useEffect(() => { motion.current?.beginElement(); }, [d]);
  return (
    <circle r={TOKEN.r} fill="var(--text)" stroke="var(--card)" strokeWidth={TOKEN.ring} style={{ pointerEvents: 'none' }}>
      <animateMotion ref={motion} dur={`${TOKEN_STEP}ms`} path={d} begin="indefinite" fill="freeze" calcMode="spline" keyTimes="0;1" keySplines="0.45 0 0.2 1" />
    </circle>
  );
}

/** The roles of the moves out of a state (who moves it on), as one string. */
const useMovedOnBy = (machine: string, state: string) => useStage((s) => [...new Set((s.roleMoves[machine] ?? []).filter((m) => m.key.startsWith(`move:${machine}:${state}>`)).flatMap((m) => m.roles))].join('|'));

/**
 * A state: a box on the card's raised surface with a hairline of ink round it, its name, and one quiet line under it saying what happens there: it
 * starts here, it ends here, it stops here, else it waits for whoever moves it on (their dots, their names read out; its facts name them). The first has a small ink dot
 * before its name, a good end an ink edge inside its hairline, a bad end its name muted. Every box of a workflow is as wide as its widest: the world
 * gives a state's node its own name's width, and the box is drawn around the same middle as wide as the workflow's widest node. While roles are shown
 * on its workflow, a box none of them moves to or from fades back. The pointer on it, or on one of its moves, lights it with a step of the surface
 * (app/globals.css); the token marks the box it is on the same way.
 */
export const StateNode = memo(function StateNode({ data, width = 0 }: NodeProps<Node<StateNodeData, 'state'>>) {
  const ph = usePhase(data.key);
  const raw = data.key.split(':').slice(2).join(':');
  const current = useStage((s) => tokenOf(s, data.machine).at === raw);
  const active = useActiveRoles(data.machine);
  const on = useStage((s) => (active ? !!s.stateRoles[data.key]?.some((r) => active.split('|').includes(r)) : true));
  const technical = useStage((s) => s.detail === 'technical');
  // lit: the pointer on it or its facts open; softer, the pointer on one of its moves (`move:<machine>:<from>><to>:<action>`)
  const lit = useStage((s) => {
    if (s.hover === data.key || s.open === data.key) return 'on';
    const [kind, machine, ends = ''] = (s.hover ?? '').split(':');
    return kind === 'move' && machine === data.machine && ends.split('>').includes(raw) ? 'soft' : undefined;
  });
  const by = useMovedOnBy(data.machine, raw);
  const book = useStage((s) => s.roles);
  // (as wide as the layout made every box of its workflow: spec/workflow-model.ts `boxWidth` of the workflow's states, read from the world's nodes)
  const w = useStore((s) => {
    const states: string[] = [];
    let initial = '';
    for (const x of s.nodeLookup.values()) {
      const d = x.data as StateNodeData, name = d.key?.split(':').slice(2).join(':');
      if (x.type !== 'state' || d.machine !== data.machine || !name) continue;
      states.push(name);
      if (d.initial) initial = name;
    }
    return boxWidth({ states, initial });
  });
  const who = by ? by.split('|') : [];
  const said = technical ? raw : data.initial ? 'Start' : data.final ? (data.bad ? 'Stops here' : 'Ends here') : null;
  const dots = !technical && !data.initial && !data.final && who.length > 0;
  return (
    <div className="relative h-full w-full">
      <Handle type="target" position={Position.Top} className={HIDDEN_HANDLE} />
      <Handle type="source" position={Position.Bottom} className={HIDDEN_HANDLE} />
      {ph !== 'hidden' && (
        <div
          data-key={data.key} data-cinder-perch data-lit={lit}
          // (its ground is a class, so a mark from elsewhere, a step of the surface, is drawn over it; `left`, not a transform: it arrives with a scale)
          className={cn('wf-box absolute top-0 flex h-full cursor-pointer flex-col justify-center rounded-xl border px-4 transition-[opacity,background-color] duration-[var(--dur-base)]', data.final && !data.bad && 'wf-box--end', phaseClass(ph, 'world-pop'), current && 'world-token')}
          style={{ width: w, left: (width - w) / 2, opacity: on ? undefined : 0.2 }}
        >
          <span className={cn('flex min-w-0 items-center gap-2 text-[15px] font-medium leading-5', data.final && data.bad ? 'text-[var(--text-muted)]' : 'text-[var(--text)]', ph === 'change' && 'world-type')}>
            {data.initial && <span role="img" aria-label="Starts here" className="size-2 shrink-0 rounded-full bg-[var(--text)]" />}
            <span className="truncate">{data.label}</span>
          </span>
          <span className="mt-1 flex h-4 min-w-0 items-center gap-1.5 whitespace-nowrap text-[12px] leading-4 text-[var(--text-muted)]">
            {said && <span className={cn('truncate', technical && 'font-mono text-[11px]')}>{said}</span>}
            {dots && (
              <>
                <span aria-hidden>Waits for</span>
                <span className="flex shrink-0 items-center gap-1">{who.map((r) => <RoleDot key={r} role={r} />)}</span>
                <span className="k-sr">Waits for {who.map((r) => toneOf(book, r)?.label ?? human(r.replace(/^@/, '').toLowerCase())).join(', ')}</span>
              </>
            )}
            {data.loops.length > 0 && <span className="min-w-0 truncate">↻ {data.loops.join(', ')}</span>}
          </span>
        </div>
      )}
    </div>
  );
});

/** A move's name on its line: its words, then a dot per role that makes it (faded for a role not shown while roles are), and their names read out. */
function MoveName({ t, shown }: { t: MachineTransition; shown: string[] | null }) {
  const book = useStage((s) => s.roles);
  return (
    <>
      <span>{t.label}</span>
      {t.roles.length > 0 && (
        <span className="flex items-center gap-1">
          {t.roles.map((r) => <span key={r} className="flex transition-opacity duration-[var(--dur-base)]" style={{ opacity: shown && !shown.includes(r) ? 0.3 : undefined }}><RoleDot role={r} size={7} /></span>)}
        </span>
      )}
      <span className="k-sr">{t.system ? 'Happens by itself' : t.roles.map((r) => toneOf(book, r)?.label ?? human(r.replace(/^@/, '').toLowerCase())).join(', ')}</span>
    </>
  );
}

/**
 * A move: a connector from the edge of one box to the edge of another, in the colour of the role that makes it (the first of several, whose others are dots
 * on its name; while roles are shown, the first of them that makes it), dotted in muted ink for a move that happens by itself, with a small solid arrowhead
 * on the edge of the box it arrives at. Its name sits on it, on a plate of the card's surface, the line passing behind. The pointer on it, on its name or on
 * one of its boxes, or its facts open, lights it (a step wider, in ink for a dotted one: app/globals.css); while roles are shown on its workflow, a move none
 * of them makes fades back. The token travels it, and rests at the end of the last.
 */
export function MoveEdge({ data }: EdgeProps<Edge<MoveEdgeData, 'move'>>) {
  const ph = usePhase(data?.key ?? '');
  const token = useStage((s) => {
    if (!data) return null;
    const k = tokenOf(s, data.machine), p = s.paths[data.machine];
    return k.move === `${data.from}>${data.t.to}` ? 'travel' : !k.move && k.at === data.t.to && p?.[p.length - 2] === data.from ? 'rest' : null;
  });
  const lit = useStage((s) => !!data && [data.key, `state:${data.machine}:${data.from}`, `state:${data.machine}:${data.t.to}`].includes(s.hover ?? '') || (!!data && s.open === data.key));
  const reduced = useStage((s) => s.reduced);
  const book = useStage((s) => s.roles);
  const active = useActiveRoles(data?.machine ?? '');
  if (!data || ph === 'hidden' || data.route.points.length < 2) return null;
  const t = data.t, r = data.route, label = r.label, at = r.at ?? { x: 0, y: 0 };
  const shown = active ? active.split('|') : null, mine = shown ? t.roles.filter((x) => shown.includes(x)) : t.roles, dim = !!shown && !mine.length;
  const lead = t.system ? null : mine[0] ?? t.roles[0];
  const tone = lead ? toneOf(book, lead) : null;
  const colour = tone ? roleVars(tone).line : lit ? 'var(--text)' : 'var(--text-muted)';
  // the arrowhead: its tip on the box's edge, its foot where the line ends
  const { tip, dir } = r, f = { x: tip.x - dir.x * ARROW.len, y: tip.y - dir.y * ARROW.len }, [nx, ny] = [-dir.y * ARROW.half, dir.x * ARROW.half];
  const drawing = ph === 'enter' || ph === 'change';
  return (
    // (the drawing's place is the outer group's: a move that leaves shrinks a little about its own middle, and that transform would replace it)
    <g transform={`translate(${at.x} ${at.y})`}>
      <g data-key={data.key} data-move data-lit={lit || undefined} className={ph === 'leave' ? 'world-leave' : undefined} style={{ opacity: dim ? 0.2 : undefined, transition: 'opacity var(--dur-base) var(--ease-out)', transformBox: 'fill-box', transformOrigin: 'center' }}>
        <path
          data-line d={r.d} fill="none" stroke={colour} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={drawing || ph === 'leave' ? undefined : t.system ? '0.1 5' : undefined}
          pathLength={drawing || ph === 'leave' ? 1 : undefined} className={drawing ? 'world-draw' : ph === 'leave' ? 'world-undraw' : undefined}
        />
        <path d={`M ${tip.x} ${tip.y} L ${f.x + nx} ${f.y + ny} L ${f.x - nx} ${f.y - ny} Z`} fill={colour} className={drawing ? 'world-show' : undefined} style={{ transition: 'fill 500ms var(--ease-out)' }} />
        {/* the line takes the pointer along all of it, wider than it is drawn */}
        <path data-hit d={r.d} fill="none" stroke="transparent" strokeWidth={16} style={{ pointerEvents: 'stroke', cursor: 'pointer' }} />
        {token === 'travel' && !reduced && <Token d={`${r.d} L ${tip.x} ${tip.y}`} />}
        {token === 'rest' && <circle cx={tip.x} cy={tip.y} r={TOKEN.r} fill="var(--text)" stroke="var(--card)" strokeWidth={TOKEN.ring} style={{ pointerEvents: 'none' }} />}
        {label && data.label && (
          <EdgeLabelRenderer>
            {/* (its place is the wrapper's: a name that leaves shrinks a little, and that transform would replace it) */}
            <div className="pointer-events-none absolute" style={{ transform: `translate(-50%, -50%) translate(${label.x + label.w / 2}px, ${label.y + label.h / 2}px)` }}>
              <div
                data-key={data.key}
                className={cn(
                  // (a name takes the pointer: it lights its move and opens its facts, and the character sees its words)
                  'nodrag nopan pointer-events-auto flex h-6 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-[6px] px-2 text-[13px] font-medium leading-6 text-[var(--text)] transition-[background-color,opacity] duration-[var(--dur-base)]',
                  drawing && 'world-show', ph === 'leave' && 'world-leave',
                )}
                style={{ background: 'var(--station-bg, var(--card))', opacity: dim ? 0.2 : undefined }}
              >
                <MoveName t={t} shown={shown} />
              </div>
            </div>
          </EdgeLabelRenderer>
        )}
      </g>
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

/** Shows its children from the moment `k` is revealed; `className` plays while it arrives, `base` always applies. The film's pieces reveal their parts with it (./film-nodes.tsx). */
export function Reveal({ k, className, base, children, style }: { k: string; className?: string; base?: string; children: ReactNode; style?: CSSProperties }) {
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

/** A workflow's name without the builder's words: "Appointment lifecycle" → "Appointments", "Order workflow" → "Orders". */
function plainFlow(label: string): string {
  const base = label.replace(/\s+(lifecycle|life cycle|workflow|flow|process|state machine)$/i, '').trim();
  if (!base || base === label) return label;
  return /s$/i.test(base) ? base : `${base}s`;
}
