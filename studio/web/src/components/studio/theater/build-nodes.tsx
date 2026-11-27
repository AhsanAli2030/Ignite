'use client';

/**
 * The Build's technical film, on the canvas (the Build view's world only: the Brief view's film never draws a data model, demo data or a look), in the
 * film's glass (app/globals.css `.world-glass`): the app's database powering on as the Build makes it (`DbCardNode`: a cylinder that lights step by step,
 * its steps ticked from the run's real `spec.db` moments and from what the canvas has drawn, never before both), its tables drawing in one after another
 * (`BuildTableNode`: the title types in, the fields rise, their key and link marks pop), the demo data on those tables as it loads (each table's card grows a
 * panel under its fields, `SeedRows`: waiting while the rows go into the database, then its real rows typing in, its counter ticking up), the demo data's own
 * region (`DemoSummaryNode`: every table's count; `PeopleNode`: the people you can sign in as), and the look (`BuildLookNode`: the palette washing in, the
 * heading and body type, a sample screen painted in the app's colours). Every word whole
 * (they wrap, never cut), Kiln's tokens, light and dark; with reduced motion every piece is drawn at its end state (globals.css). Each piece reads its own
 * phase from the stage store, as ./nodes.tsx's do.
 */
import { memo, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Handle, Position, getSmoothStepPath, type Edge, type EdgeProps, type Node, type NodeProps } from '@xyflow/react';
import type { Sketch } from 'studio-shared';
import { Icon } from '@/components/kiln/icon';
import { useGoogleFonts } from '@/components/studio/build/page-sketch';
import { HEAD, ROW, columnWords, shownColumns } from '@/components/studio/spec/erd-model';
import { roleVars, toneOf } from '@/lib/studio/theater/roles';
import type { DbFrame } from '@/lib/studio/theater/types';
import { SEED, demoHead, demoText, demoWords, type CountsData, type DbData, type LookData, type PeopleData, type RelationEdgeData, type SeedPanel as SeedPanelData, type TableData } from '@/lib/studio/theater/world';
import { cn } from '@/lib/utils';
import { DrawBox, LOOK, Reveal, RoleDot } from './nodes';
import { PageSketch } from './sketch';
import { phaseClass, phaseOf, usePhase, useStage, type StageState } from './store';

const HIDDEN_HANDLE = '!h-2 !w-2 !border-0 !bg-transparent !min-w-0 !min-h-0';
const words = (model: string) => model.replace(/([a-z0-9])([A-Z])/g, '$1 $2');
/** The database a run that tells none of it shows: made (a finished app at rest, an older run). */
const MADE: DbFrame = { state: 'ready', failedAt: 0, fresh: true, tables: 0, rows: 0, people: 0 };
/** A database not told of yet with no tables to make (a replay's first moment, before its run is read): what comes next, never "0 tables created". */
const NEXT: DbFrame = { state: 'waiting', failedAt: 0, fresh: true, tables: 0, rows: 0, people: 0 };

/** How many of the pieces whose keys start with `prefix` are still to be drawn (their time has not come): a number, so a tick re-renders only when it changes. */
const hiddenOf = (s: Pick<StageState, 't' | 'reveal'>, prefix: string) => {
  let n = 0;
  for (const [k, at] of Object.entries(s.reveal)) if (k.startsWith(prefix) && (!Number.isFinite(at) || s.t < at)) n++;
  return n;
};

/** A number that glides to its value whenever it changes (≈ 600 ms), from `from` as it arrives; with reduced motion it is simply there. */
function Ticker({ value, from, className }: { value: number; from?: number; className?: string }) {
  const reduced = useStage((s) => s.reduced);
  const [shown, setShown] = useState(from ?? value);
  const at = useRef(from ?? value);
  useEffect(() => {
    const start = at.current;
    let raf = 0;
    const t0 = performance.now();
    const step = (now: number) => {
      const k = reduced ? 1 : Math.min(1, (now - t0) / 600);
      at.current = Math.round(start + (value - start) * (1 - (1 - k) ** 3));
      setShown(at.current);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    if (start !== value) raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, reduced]);
  return <span className={cn('k-num', className)}>{(reduced ? value : shown).toLocaleString()}</span>;
}

/* ---------- the database ---------- */

type StepS = 'todo' | 'doing' | 'done' | 'failed';
/** A step's mark, drawn at the canvas's size: a ring to come, heat while it runs, a tick once done, the warning where it failed. */
function StepMark({ s }: { s: StepS }) {
  if (s === 'done') return <span className="s-db-mark s-db-mark--done"><Icon name="check" size="sm" /></span>;
  if (s === 'failed') return <span className="s-db-mark s-db-mark--failed"><Icon name="warning-circle" size="sm" /></span>;
  return <span className={cn('s-db-mark', s === 'doing' && 's-db-mark--doing')} aria-hidden />;
}

/**
 * The database's cylinder: drawn on as the card arrives, its discs lighting one after another as its steps are done (`lit`: 0 to 5, its top lit at 4), a soft
 * glow breathing under it while it works (`working`), settled and ticked once the demo rows are in it.
 */
function Cylinder({ lit, working, failed }: { lit: number; working: boolean; failed: boolean }) {
  const discs = [70, 52, 34];
  return (
    <span className={cn('s-db-cyl', working && 's-db-cyl--working', failed && 's-db-cyl--failed')} style={{ '--lit': lit } as CSSProperties} aria-hidden>
      <svg viewBox="0 0 96 112" width={96} height={112} className="overflow-visible">
        <path d="M8 18 V90 C8 100 28 106 48 106 C68 106 88 100 88 90 V18" pathLength={1} className="s-db-cyl__body world-draw-slow" />
        {discs.map((y, i) => (
          <path key={y} d={`M8 ${y} C8 ${y + 10} 28 ${y + 16} 48 ${y + 16} C68 ${y + 16} 88 ${y + 10} 88 ${y}`} pathLength={1} className="s-db-cyl__band world-draw-slow" data-on={lit > 2 - i ? '' : undefined} style={{ animationDelay: `${200 + i * 160}ms` }} />
        ))}
        <ellipse cx={48} cy={18} rx={40} ry={12} className="s-db-cyl__top" data-on={lit >= 4 ? '' : undefined} />
      </svg>
      {lit >= 5 && !failed && <span className="s-db-cyl__ok world-pop"><Icon name="check" size="sm" /></span>}
    </span>
  );
}

/**
 * The app's database (`db`): a glass card with its cylinder, its name and its state, and five steps — Creating the database, Creating its tables (as they
 * draw in, so many of so many), Linking them, Ready for the demo data, Loading the demo data (its rows, then in) — each ticked only once the run has told it
 * (`spec.db`: creating, pushed, loaded) and the canvas has drawn it. While the run has not begun making it, it says what is happening (the data model checked
 * first); a refusal says which step and why.
 */
export const DbCardNode = memo(function DbCardNode({ data }: NodeProps<Node<DbData, 'db'>>) {
  const ph = usePhase('db');
  // (none told is a database made, an older run's; but with no table to make, nothing was made yet: a replay before its run is read)
  const db = useStage((s) => s.db) ?? (data.tables > 0 ? MADE : NEXT);
  const hiddenTables = useStage((s) => hiddenOf(s, 'table:'));
  const hiddenLinks = useStage((s) => hiddenOf(s, 'rel:'));
  if (ph === 'hidden') return null;
  const total = data.tables, drawn = Math.max(0, total - hiddenTables);
  const made = db.state === 'loading' || db.state === 'ready' || (db.state === 'failed' && db.failedAt === 1);
  const refused = db.state === 'failed' && db.failedAt === 0;
  const s1: StepS = db.state === 'waiting' ? 'todo' : drawn > 0 || made ? 'done' : refused ? 'failed' : 'doing';
  const s2: StepS = s1 !== 'done' ? 'todo' : drawn < total ? (refused ? 'failed' : 'doing') : 'done';
  const s3: StepS = s2 !== 'done' ? 'todo' : hiddenLinks > 0 || !made ? (refused ? 'failed' : 'doing') : 'done';
  const s4: StepS = s3 === 'done' && made ? 'done' : 'todo';
  // (the demo rows going in: while the run loads them, refused where they did not fit, in once it has told so)
  const s5: StepS = s4 !== 'done' ? 'todo' : db.state === 'ready' ? 'done' : db.state === 'failed' ? 'failed' : 'doing';
  const lit = [s1, s2, s3, s4, s5].filter((x) => x === 'done').length;
  // (no table known yet, a replay's first moment: "the tables", never "0 tables")
  const N = total ? `${total} ${total === 1 ? 'table' : 'tables'}` : 'the tables';
  const Cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
  const links = data.links;
  const rows = db.rows ? `${db.rows.toLocaleString()} demo ${db.rows === 1 ? 'row' : 'rows'}` : null;
  const steps: { s: StepS; label: string; sub?: string }[] = [
    { s: s1, label: s1 === 'done' ? (db.fresh ? 'Database created' : 'Database brought up to date') : s1 === 'doing' ? (db.fresh ? 'Creating the database' : 'Bringing the database up to date') : db.fresh ? 'Create the database' : 'Bring the database up to date' },
    { s: s2, label: s2 === 'done' ? Cap(`${N} created`) : s2 === 'doing' ? `Creating ${N}` : `Create ${N}`, ...(s2 === 'doing' && total ? { sub: `${drawn} of ${total}` } : {}) },
    { s: s3, label: s3 === 'done' ? (links ? `${links} ${links === 1 ? 'link' : 'links'} between them` : 'Every table in place') : s3 === 'doing' ? 'Linking them' : 'Link them' },
    { s: s4, label: s4 === 'done' ? 'Ready for the demo data' : 'Ready' },
    { s: s5, label: s5 === 'done' ? (rows ? `${rows} in` : 'Demo data in') : s5 === 'doing' ? 'Loading the demo data' : s5 === 'failed' ? 'The demo data didn’t fit' : 'Load the demo data', ...(s5 === 'doing' && db.rows ? { sub: `${db.rows.toLocaleString()} rows` } : {}) },
  ];
  const status = refused || s5 === 'failed' ? 'Fixing' : db.state === 'waiting' ? 'Next' : s5 === 'done' ? 'Ready' : s5 === 'doing' ? 'Loading' : 'Working';
  const line = refused ? (db.reason ? `${db.reason}. Studio is fixing the data model.` : 'The tables couldn’t be made. Studio is fixing the data model.')
    : db.state === 'failed' ? 'The demo data didn’t fit. Studio is fixing it; the tables stay.'
    : db.state === 'waiting' ? 'Checking the data model first, then the database is created.'
    : s5 === 'done' ? `${Cap(N)}, ${links} ${links === 1 ? 'link' : 'links'}${rows ? ` and ${rows}` : ''}, made from your brief.`
    : s5 === 'doing' ? 'The demo rows go into every table, from your brief.'
    : s3 === 'doing' ? 'Linking the tables and checking every key.'
    : 'Each table is made from your brief.';
  const slug = data.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'app';
  return (
    <article
      data-key="db" data-cinder-perch data-state={status.toLowerCase()} aria-label={`The database: ${status}`}
      className={cn('world-glass s-db-card flex h-full w-full flex-col rounded-[28px] p-8', phaseClass(ph, 'world-fade'), ph === 'enter' && 'world-land')}
    >
      <header className="flex items-center gap-6">
        <Cylinder lit={lit} working={status === 'Working' || status === 'Loading'} failed={refused} />
        <div className="min-w-0 flex-1">
          <p className="m-0 text-[15px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">MySQL database</p>
          <h3 className="m-0 mt-1 font-mono text-[26px] font-semibold leading-[32px] text-[var(--text)] [overflow-wrap:anywhere]">{slug}</h3>
          <span className="s-db-pill mt-2.5" data-s={status.toLowerCase()}>{status === 'Working' || status === 'Loading' ? <span className="k-spinner k-spinner--heat size-3" aria-hidden /> : null}{status}</span>
        </div>
      </header>
      <ol className="m-0 mt-7 flex list-none flex-col gap-1 pl-0" aria-label="The database's steps">
        {steps.map((x, i) => (
          <li key={i} className="s-db-step" data-s={x.s} aria-current={x.s === 'doing' ? 'step' : undefined}>
            <StepMark s={x.s} />
            <span className="min-w-0 flex-1 text-[19px] leading-[26px] [overflow-wrap:anywhere]">{x.label}</span>
            {x.sub && <span className="k-num shrink-0 text-[16px] text-[var(--text-muted)]">{x.sub}</span>}
          </li>
        ))}
      </ol>
      <p className="m-0 mt-auto border-t border-[color:var(--glass-edge)] pt-4 text-[16px] leading-[24px] text-[var(--text-secondary)] [overflow-wrap:anywhere]">{line}</p>
    </article>
  );
});

/* ---------- the schema ---------- */

/**
 * A table of the schema: a pane of glass whose hairline strokes on, its title typing in, then its fields rising one after another, their key and link
 * marks popping in after them. A built-in table (sign-in, roles) is the sunken glass, with its lock. A table with demo rows (`data.seed`) is laid out with room
 * under its fields for them: the card is its fields alone until its panel opens, then unfolds into that room (`SeedRows`; its height is the room's at once,
 * uncovered from its fields down: build-view.css); its links keep to its fields.
 */
export const BuildTableNode = memo(function BuildTableNode({ data, width = 0, height = 0 }: NodeProps<Node<TableData, 'table'>>) {
  const ph = usePhase(data.key);
  const t = data.table;
  const seed = data.seed;
  const open = useSeedOpen(seed ? t.id : null);
  const plain = data.detail === 'words';
  const cols = shownColumns(t, data.detail);
  const enter = ph === 'enter';
  // (its links meet it in the middle of its fields, where they met it before it had a panel)
  const mid = seed ? { top: seed.top / 2 } : undefined;
  return (
    <div className="relative h-full w-full">
      {/* (the schema reads from the database's card outwards: a table stands right of the tables it points at, world.ts, so its links leave from its left) */}
      <Handle type="target" position={Position.Right} className={HIDDEN_HANDLE} style={mid} />
      <Handle type="source" position={Position.Left} className={HIDDEN_HANDLE} style={mid} />
      {ph !== 'hidden' && (
        <>
          <article
            data-key={data.key === 'base' ? `table:${t.id}` : data.key}
            data-cinder-perch
            data-seed={seed ? (open ? 'open' : 'shut') : undefined}
            aria-label={`${t.label}: ${cols.length} ${plain ? 'fields' : 'columns'}${seed ? `, ${seed.total} demo ${seed.total === 1 ? 'row' : 'rows'}` : ''}`}
            className={cn(
              'world-glass world-glass--flat overflow-hidden rounded-2xl',
              seed ? 's-seed-card' : 'h-full',
              data.base && 's-table--base',
              enter && 'world-table-in world-land', ph !== 'enter' && phaseClass(ph, ''),
            )}
            // (its room opens at once, the card unfolding into it as it is uncovered: build-view.css, never an animated height)
            style={seed ? ({ height: open ? height : seed.top, '--seed-cut': `${Math.max(0, height - seed.top)}px` } as CSSProperties) : undefined}
          >
            <header className="flex items-center gap-3 border-b border-[color:var(--glass-edge)] px-5" style={{ height: HEAD }}>
              <span className={cn('world-well grid size-10 shrink-0 place-items-center rounded-xl', enter && 'world-pop')} aria-hidden>
                <Icon name={data.base ? 'lock-simple' : t.kind === 'enum' ? 'list-bullets' : 'table'} className={data.base ? 'text-[var(--text-muted)]' : 'text-[var(--theater-accent)]'} />
              </span>
              <div className="min-w-0 flex-1">
                <h3 className={cn('m-0 text-[26px] font-semibold leading-[32px] tracking-[-0.01em] [overflow-wrap:anywhere]', data.base ? 'text-[var(--text-secondary)]' : 'text-[var(--text)]', enter && 'world-type')}>{t.label}</h3>
                <p className={cn('m-0 text-[14px] leading-5 text-[var(--text-muted)]', enter && 'world-show')}>
                  {data.base ? 'Every app has this' : t.kind === 'enum' ? `${cols.length} choices` : plain ? `${cols.length} ${cols.length === 1 ? 'field' : 'fields'}` : `${t.columns.length} columns`}
                </p>
              </div>
            </header>
            <ul className="m-0 list-none py-2 pl-0">
              {cols.map((c, i) => (
                <li key={c.name} className={cn('flex items-center gap-2 px-5', enter && 'world-rise')} style={{ height: ROW, animationDelay: enter ? `${320 + Math.min(i, 14) * 55}ms` : undefined }}>
                  <span className="grid w-4 shrink-0 place-items-center">
                    {c.pk ? <Icon name="key" size="sm" className={cn('text-[var(--warning)]', enter && 'world-pop')} /> : c.fk ? <Icon name="link-simple" size="sm" className={cn('text-[var(--theater-accent)]', enter && 'world-pop')} /> : <span className="size-1.5 rounded-full bg-[var(--line-strong)]" />}
                  </span>
                  {plain ? (
                    <span className={cn('min-w-0 text-[15px] leading-5', c.system ? 'text-[var(--text-subtle)]' : 'text-[var(--text)]')}>{columnWords(c.name)}</span>
                  ) : (
                    <>
                      <span className={cn('min-w-0 font-mono text-[13px]', c.system ? 'text-[var(--text-subtle)]' : 'text-[var(--text)]')}>{c.name}</span>
                      {t.kind !== 'enum' && <span className="ml-auto shrink-0 font-mono text-[12px] text-[var(--text-muted)]">{c.type}{c.nullable ? '?' : ''}{c.unique && !c.pk ? ' ·u' : ''}</span>}
                    </>
                  )}
                </li>
              ))}
            </ul>
            {seed && open && <SeedRows model={t.id} p={seed} detail={data.detail} />}
          </article>
          {enter && <DrawBox w={width} h={seed ? seed.top : height} r={16} />}
        </>
      )}
    </div>
  );
});

/* ---------- the demo rows, on the schema ---------- */

/**
 * Whether the database has a table's demo rows to show (`db`, as the run tells it: none told is a database made): its tables are in, so its panel may open
 * and wait (`tables`); its rows are in, so they may type in (`rows`).
 */
const dbHas = (db: DbFrame | null) => ({
  tables: !db || db.state === 'loading' || db.state === 'ready' || (db.state === 'failed' && db.failedAt === 1),
  rows: !db || db.state === 'ready',
});

/** Whether a table's demo rows panel is open (`seed:<Model>`): its time has come and the database has its tables. */
function useSeedOpen(model: string | null) {
  return useStage((s) => !!model && phaseOf(s, `seed:${model}`) !== 'hidden' && dbHas(s.db).tables);
}

/** A value with a soft break after an address's @ and before its dots, so it wraps whole where it can (world.ts `demoWords` measures it so); any other as it is. */
function soft(text: string) {
  const parts = demoWords(text);
  if (/\s/.test(text) || parts.length < 2) return text;
  return parts.flatMap((part, i) => (i ? [<wbr key={i} />, part] : [part]));
}

/** A demo row in its table's panel: a faint line in each cell while it waits, then its cells typed in one after another as the database has it. */
function SeedRow({ model, i, row, p, ghost }: { model: string; i: number; row: Record<string, unknown>; p: SeedPanelData; ghost: boolean }) {
  const ph = usePhase(`demo:${model}:${i}`);
  const h = p.rowH[i] ?? 37;
  if (ghost || ph === 'hidden') {
    return (
      <tr className="border-t border-[color:var(--glass-edge)] align-top" style={{ height: h }} aria-hidden>
        {p.columns.map((c, k) => <td key={c} className="px-3 py-2"><span className="s-seed-ghost" style={{ width: `${44 + ((i * 29 + k * 41) % 46)}%`, animationDelay: `${(i * 3 + k) * 90}ms` }} /></td>)}
      </tr>
    );
  }
  const enter = ph === 'enter';
  return (
    <tr className={cn('border-t border-[color:var(--glass-edge)] align-top', enter && 's-demo-row-in')} style={{ height: h }}>
      {p.columns.map((c, k) => (
        <td key={c} className={cn('px-3 py-2 text-[14px] leading-5 text-[var(--text)] [overflow-wrap:anywhere]', p.types[c] === 'money' && 'text-right')}>
          <span className={cn('inline-block', enter && 'world-type')} style={{ animationDelay: enter ? `${k * 110}ms` : undefined }}>{soft(demoText(row[c], p.types[c]))}</span>
        </td>
      ))}
    </tr>
  );
}

/**
 * A table's demo rows (`seed:<Model>`), the panel its card grows under its fields: "Demo rows" and a counter that ticks up to the table's count as its rows
 * type in; a compact grid of its first rows (their columns in words in Simple, by name in Technical), each typing in on its own moment (`demo:<Model>:<i>`),
 * a faint line in each cell while the rows load into the database (never a row before it has them: `db`); "+N more rows" once the last is in. Its heights are
 * world.ts's (`SEED`), so it fills the room kept for it.
 */
function SeedRows({ model, p, detail }: { model: string; p: SeedPanelData; detail: TableData['detail'] }) {
  const ph = usePhase(`seed:${model}`);
  const db = useStage((s) => s.db);
  const shown = useStage((s) => p.rows.filter((_, i) => phaseOf(s, `demo:${model}:${i}`) !== 'hidden').length);
  const has = dbHas(db);
  const typed = has.rows ? shown : 0;
  const all = typed === p.rows.length;
  const more = p.total - p.rows.length;
  return (
    <section
      className={cn('world-glass-well s-seed overflow-hidden px-4 pb-4 pt-[14px]', ph === 'enter' && 's-seed-in')}
      style={{ height: p.h }}
      aria-label={`${words(model)}: demo rows`}
    >
      <div className="flex h-6 items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-[13px] font-medium uppercase leading-none tracking-[0.08em] text-[var(--text-muted)]"><Icon name="rows" size="sm" className="text-[var(--theater-accent)]" />Demo rows</span>
        {typed ? (
          <span className="text-[14px] leading-none text-[var(--text-secondary)]"><Ticker value={Math.round((p.total * typed) / Math.max(1, p.rows.length))} className="font-semibold text-[var(--text)]" /> {p.total === 1 ? 'row' : 'rows'}</span>
        ) : (
          <span className="flex items-center gap-2 text-[13px] leading-none text-[var(--ember-text)]"><span className="k-spinner k-spinner--heat size-3" aria-hidden />{db?.state === 'failed' ? 'Being fixed' : 'Loading'}</span>
        )}
      </div>
      <div className="world-glass world-glass--inset mt-[11px] overflow-hidden rounded-xl">
        <table className="w-full table-fixed border-collapse text-left">
          <colgroup>{p.widths.map((w, k) => <col key={p.columns[k]} style={{ width: `${(w * 100).toFixed(3)}%` }} />)}</colgroup>
          <thead>
            <tr style={{ height: SEED.head }}>
              {p.columns.map((c) => <th key={c} className={cn('truncate px-3 text-[13px] font-medium text-[var(--text-muted)]', detail === 'all' && 'font-mono text-[12px]', p.types[c] === 'money' && 'text-right')}>{demoHead(c, detail)}</th>)}
            </tr>
          </thead>
          <tbody>{p.rows.map((r, i) => <SeedRow key={i} model={model} i={i} row={r} p={p} ghost={!has.rows} />)}</tbody>
        </table>
      </div>
      {more > 0 && (
        <p className={cn('m-0 flex items-end text-[13px] leading-5 text-[var(--text-muted)]', all ? 's-seed-more' : 'invisible')} style={{ height: SEED.more }}>
          <span className="k-num">+{more.toLocaleString()}</span>&nbsp;more {more === 1 ? 'row' : 'rows'}
        </p>
      )}
    </section>
  );
}

/**
 * A link between two tables: drawn on in the canvas's accent as both its tables are in, then settling to a hairline (a dashed one where the link may be
 * empty), its arrow on the table it points at, whichever side that is.
 */
export function BuildRelationEdge({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data }: EdgeProps<Edge<RelationEdgeData, 'relation'>>) {
  const ph = usePhase(data?.key ?? '');
  if (!data || ph === 'hidden') return null;
  const dir = targetPosition === Position.Right ? -1 : 1;
  const [path] = getSmoothStepPath({ sourceX, sourceY, targetX: targetX - 9 * dir, targetY, sourcePosition, targetPosition, borderRadius: 14 });
  const drawing = ph === 'enter' || ph === 'change';
  const color = drawing ? 'var(--theater-accent)' : 'var(--line-strong)';
  return (
    <g data-key={data.key} className={ph === 'leave' ? 'world-leave' : undefined}>
      <path data-line d={path} fill="none" pathLength={drawing || ph === 'leave' ? 1 : undefined} className={drawing ? 'world-draw-slow' : ph === 'leave' ? 'world-undraw' : undefined} style={{ stroke: color, strokeWidth: 2, transition: 'stroke 900ms var(--ease-quiet)', strokeDasharray: drawing || ph === 'leave' ? undefined : data.optional ? '6 5' : undefined }} />
      <path d={`M ${targetX} ${targetY} L ${targetX - 11 * dir} ${targetY - 5.5} L ${targetX - 11 * dir} ${targetY + 5.5} Z`} className={drawing ? 'world-show' : undefined} style={{ fill: color, transition: 'fill 900ms var(--ease-quiet)' }} />
    </g>
  );
}

/* ---------- the demo data ---------- */

/** The share of the demo rows typed in so far (0 to 1), in tenths of a percent: a tick re-renders only when it moves. */
const rowsIn = (s: Pick<StageState, 't' | 'reveal'>) => {
  let all = 0, shown = 0;
  for (const [k, at] of Object.entries(s.reveal)) {
    if (!k.startsWith('demo:') || k.split(':').length !== 3) continue;
    all++;
    if (Number.isFinite(at) && s.t >= at) shown++;
  }
  return all ? Math.round((shown / all) * 1000) / 1000 : 1;
};

/**
 * The demo data's summary (`counts`), a strip over the people you can sign in as: its rows counted up as it lands, in how many tables, how many people, and
 * whether it is in the database (live with the run's `spec.db`: loading, then in). Each table's own count is on its card on the schema.
 */
export const DemoSummaryNode = memo(function DemoSummaryNode({ data }: NodeProps<Node<CountsData, 'counts'>>) {
  const ph = usePhase('counts');
  const frac = useStage(rowsIn);
  const db = useStage((s) => s.db) ?? MADE;
  if (ph === 'hidden') return null;
  const total = data.tables.reduce((n, [, x]) => n + x, 0);
  const run = ph === 'enter';
  const state = db.state === 'ready' ? 'in' : db.state === 'loading' ? 'loading' : db.state === 'failed' ? 'fixing' : 'waits';
  const n = data.tables.length;
  return (
    <article data-key="counts" data-cinder-perch className={cn('world-glass flex h-full w-full items-center gap-6 rounded-[28px] px-8', phaseClass(ph, 'world-fade'), run && 'world-land')}>
      <span className="world-well grid size-14 shrink-0 place-items-center rounded-2xl" aria-hidden><Icon name="database" className="text-[var(--theater-accent)]" /></span>
      <div className="min-w-0 flex-1">
        <p className="m-0 text-[15px] font-medium uppercase tracking-[0.08em] text-[var(--text-muted)]">Demo data</p>
        <p className="m-0 mt-1 flex flex-wrap items-baseline gap-x-3 text-[var(--text)]">
          <Ticker value={Math.round(total * frac)} from={run ? 0 : undefined} className="text-[52px] font-semibold leading-[56px] tracking-[-0.03em]" />
          <span className="text-[20px] leading-7 text-[var(--text-secondary)]">rows in {n} {n === 1 ? 'table' : 'tables'}{data.people ? `, with ${data.people} ${data.people === 1 ? 'person' : 'people'} to sign in as` : ''}</span>
        </p>
      </div>
      <p className="s-demo-state shrink-0" style={{ margin: 0 }} data-s={state}>
        {state === 'loading' ? <span className="k-spinner k-spinner--heat size-3.5" aria-hidden /> : <Icon name={state === 'in' ? 'check-circle' : state === 'fixing' ? 'warning-circle' : 'database'} size="sm" />}
        {state === 'in' ? 'In the database' : state === 'loading' ? 'Loading into the database' : state === 'fixing' ? 'Studio is fixing the demo data' : 'Goes in once the tables are made'}
      </p>
    </article>
  );
});

/** A person you can sign in as: their initials in their role's colour, their name, their role, the email they sign in with. */
function PersonCard({ p, w, h }: { p: PeopleData['people'][number]; w: number; h: number }) {
  const ph = usePhase(`person:${p.email}`);
  const tone = useStage((s) => toneOf(s.roles, p.roleName));
  if (ph === 'hidden') return <div style={{ width: w, height: h }} aria-hidden />;
  const v = tone ? roleVars(tone) : null;
  const initials = p.name.split(/\s+/).map((x) => x[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();
  const first = p.name.split(/\s+/)[0] || p.name;
  return (
    <article data-key={`person:${p.email}`} className={cn('world-glass world-glass--inset flex gap-4 rounded-2xl p-4', ph === 'enter' && 'world-pop world-land')} style={{ width: w, height: h }}>
      <span className="grid size-14 shrink-0 place-items-center rounded-full text-[19px] font-semibold" style={v ? { background: v.chip, color: v.ink } : { background: 'var(--surface-sunken)', color: 'var(--text-secondary)' }}>{initials}</span>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="text-[18px] font-semibold leading-6 text-[var(--text)] [overflow-wrap:anywhere]">{p.name}</div>
        <div className="mt-0.5 flex items-center gap-1.5 text-[14px] leading-5 text-[var(--text-secondary)]"><RoleDot role={p.roleName} />{tone?.label ?? p.role}</div>
        <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="s-demo-signin"><Icon name="key" size="sm" />Sign in as {first}</span>
          <span className="font-mono text-[12px] leading-4 text-[var(--text-muted)] [overflow-wrap:anywhere]">{p.email}</span>
        </div>
      </div>
    </article>
  );
}

/** The demo people (`people`): a card each, three to a row, each arriving in turn. */
export const PeopleNode = memo(function PeopleNode({ data }: NodeProps<Node<PeopleData, 'people'>>) {
  const first = usePhase(`person:${data.people[0]?.email ?? ''}`);
  if (first === 'hidden') return null;
  return (
    <section data-key="people" data-cinder-perch className={cn('h-full w-full', phaseClass(first, 'world-fade'))} aria-label="The people you can sign in as">
      <div className="flex items-center gap-3" style={{ height: 64 }}>
        <span className="world-well grid size-10 place-items-center rounded-xl" aria-hidden><Icon name="users-three" className="text-[var(--theater-accent)]" /></span>
        <div>
          <h3 className="m-0 text-[22px] font-semibold leading-7 text-[var(--text)]">Sign in as anyone</h3>
          <p className="m-0 text-[14px] leading-5 text-[var(--text-muted)]">The demo people, one for every kind of person</p>
        </div>
      </div>
      <div className="grid gap-x-7 gap-y-4" style={{ gridTemplateColumns: `repeat(${data.cols}, ${data.cardW}px)` }}>
        {data.people.map((p) => <PersonCard key={p.email} p={p} w={data.cardW} h={data.cardH} />)}
      </div>
    </section>
  );
});

/* ---------- the look ---------- */

/** A page in the app's look, drawn while the real pages are still to come: its name, words, buttons, cards. */
const sampleSketch = (name: string): Sketch[] => [
  { k: 'nav' },
  { k: 'section', c: [{ k: 'text', n: 1 }, { k: 'heading', level: 1, t: name }, { k: 'text', n: 2 }, { k: 'row', c: [{ k: 'button', t: 'Get started', tone: 'primary' }, { k: 'button', t: 'Learn more' }] }] },
  { k: 'grid', n: 3, c: [{ k: 'section', n: 3, tone: 'muted' }, { k: 'section', n: 3, tone: 'muted' }, { k: 'section', n: 3, tone: 'muted' }] },
];

/** A colour of the look: a well while it is decided, then its colour washing in from below, its name and value under it. */
function Swatch({ k, name, hex, i }: { k: string; name: string; hex?: string; i: number }) {
  const ph = usePhase(`look:swatch:${k}`);
  const on = ph !== 'hidden' && !!hex;
  return (
    <div data-key={on ? `look:swatch:${k}` : undefined}>
      <div className="world-well relative h-[104px] overflow-hidden rounded-2xl">
        {on && <div className={cn('absolute inset-0 rounded-2xl shadow-[inset_0_0_0_1px_var(--glass-edge)]', ph === 'enter' && 'world-swatch')} style={{ background: hex, animationDelay: ph === 'enter' ? `${i * 40}ms` : undefined }} />}
      </div>
      <div className="mt-2.5 text-[16px] leading-5 text-[var(--text)]">{name}</div>
      <div className={cn('font-mono text-[13px] uppercase leading-5', on ? 'text-[var(--text-muted)]' : 'text-[var(--text-subtle)]')}>{on ? hex : 'Choosing'}</div>
    </div>
  );
}

/**
 * The look (`look`): the palette washing in, swatch after swatch; the heading and body type as specimens in their own faces; a sample screen drawn in ink,
 * then washed in the app's colours; the direction's words under it.
 */
export const BuildLookNode = memo(function BuildLookNode({ data }: NodeProps<Node<LookData, 'look'>>) {
  const design = useStage((s) => s.design);
  const thinking = useStage((s) => s.thinking);
  const ph = usePhase('region:look');
  const decided = usePhase('look:direction') !== 'hidden' && !!design;
  useGoogleFonts([design?.fonts.headingFamily, design?.fonts.bodyFamily]);
  if (ph === 'hidden') return null;
  const c = design?.colors ?? {};
  const face = (f?: string) => (f ? `"${f}", ui-sans-serif, system-ui` : undefined);
  const swatches = decided ? LOOK.filter(([k]) => c[k]) : LOOK;
  const heading = design?.fonts.headingFamily ?? design?.fonts.heading ?? 'Heading';
  const body = design?.fonts.bodyFamily ?? design?.fonts.body ?? 'Body';
  return (
    <div data-key="look" className={cn('grid h-full w-full grid-cols-[480px_minmax(0,1fr)] gap-12', phaseClass(ph, 'world-fade'))}>
      <div className="flex min-w-0 flex-col gap-8" data-cinder-perch>
        <section className="world-glass rounded-[28px] p-7">
          <div className="flex items-center gap-3">
            <span className="world-well grid size-10 place-items-center rounded-xl" aria-hidden><Icon name="swatches" className="text-[var(--theater-accent)]" /></span>
            <h3 className="m-0 flex-1 text-[24px] font-semibold leading-8 text-[var(--text)]">Palette</h3>
            {!decided && <span className="flex items-center gap-2 text-[15px] text-[var(--ember-text)]"><span className="k-spinner k-spinner--heat size-3" aria-hidden />Designing</span>}
          </div>
          <div className="mt-5 grid grid-cols-3 gap-4">
            {swatches.map(([k, name], i) => <Swatch key={k} k={k} name={name} hex={decided ? c[k] : undefined} i={i} />)}
          </div>
        </section>
        <section className="world-glass rounded-[28px] p-7">
          <div className="flex items-center gap-3">
            <span className="world-well grid size-10 place-items-center rounded-xl" aria-hidden><Icon name="text-aa" className="text-[var(--theater-accent)]" /></span>
            <h3 className="m-0 text-[24px] font-semibold leading-8 text-[var(--text)]">Type</h3>
          </div>
          {decided ? (
            <Reveal k="look:type" className="world-fade-up">
              <div className="mt-5 flex items-end gap-5">
                <span className="text-[88px] leading-[0.9] text-[var(--text)]" style={{ fontFamily: face(design?.fonts.headingFamily) }}>Aa</span>
                <div className="min-w-0 pb-1">
                  <div className="text-[13px] uppercase tracking-[0.08em] text-[var(--text-muted)]">Headings</div>
                  <div className="text-[20px] leading-7 text-[var(--text)] [overflow-wrap:anywhere]">{heading}</div>
                </div>
              </div>
              <div className="mt-5 border-t border-[color:var(--glass-edge)] pt-4">
                <div className="text-[13px] uppercase tracking-[0.08em] text-[var(--text-muted)]">Body · {body}</div>
                <p className="m-0 mt-1.5 text-[18px] leading-[28px] text-[var(--text-secondary)]" style={{ fontFamily: face(design?.fonts.bodyFamily) }}>
                  Every table, form and word people read in {data.name}.
                </p>
              </div>
            </Reveal>
          ) : (
            <div className="mt-5 space-y-3" aria-hidden>
              <div className="s-demo-ghost h-16 w-40" />
              <div className="s-demo-ghost h-4 w-72" />
              {thinking && <p className="m-0 text-[15px] leading-relaxed text-[var(--text-muted)]">{thinking}</p>}
            </div>
          )}
        </section>
      </div>
      <div className="flex min-w-0 flex-col gap-6">
        <div className="world-glass flex flex-col overflow-hidden rounded-[22px]">
          <div className="flex h-11 shrink-0 items-center gap-2 border-b border-[color:var(--glass-edge)] px-4">
            <span className="flex gap-1.5" aria-hidden>{[0, 1, 2].map((i) => <span key={i} className="size-2.5 rounded-full bg-[color:var(--glass-edge)]" />)}</span>
            <span className="ml-3 min-w-0 text-[14px] font-medium text-[var(--text)]">{data.name}</span>
            <span className="min-w-0 font-mono text-[13px] text-[var(--text-muted)]">{data.name.toLowerCase().replace(/[^a-z0-9]+/g, '')}.app</span>
          </div>
          {/* drawn in ink while the look is decided, then washed in the app's own colours */}
          <div className="relative">
            <div className="grayscale"><PageSketch sketch={sampleSketch(data.name)} design={null} building={!decided} /></div>
            {decided && (
              <Reveal k="look:wash" className="world-wash" base="absolute inset-0">
                <PageSketch sketch={sampleSketch(data.name)} design={design} />
              </Reveal>
            )}
          </div>
        </div>
        {decided && (
          <Reveal k="look:name" className="world-type">
            <div className="text-[52px] leading-[1.05] text-[var(--text)] [overflow-wrap:anywhere]" style={{ fontFamily: face(design?.fonts.headingFamily) }}>{data.name}</div>
          </Reveal>
        )}
        {data.facets.length > 0 && (
          <Reveal k="look:direction" className="world-fade">
            <ul className="m-0 flex list-none flex-wrap gap-2 pl-0">
              {data.facets.map((f) => <li key={f} className="world-glass world-glass--inset rounded-full px-3.5 py-1.5 text-[14px] text-[var(--text-secondary)]">{f}</li>)}
            </ul>
          </Reveal>
        )}
      </div>
    </div>
  );
});

/** The Build's pieces, in place of the plainer ones of ./nodes.tsx (the Build's world is the only one that draws them). */
export const buildNodeTypes = { db: DbCardNode, table: BuildTableNode, counts: DemoSummaryNode, people: PeopleNode, look: BuildLookNode };
export const buildEdgeTypes = { relation: BuildRelationEdge };
