'use client';

/**
 * What the Build view places over and around the canvas (one-canvas design §3.6), drawn in Kiln: the scenes in order
 * (where the build is, each one a way to fly there), the controls (Skip, Follow, Overview, Watch the build, the replay's
 * speed), the close-up of the page being written, the database's steps while it is made, and the launch's steps. The agents
 * rail is ./agents-rail.tsx. Not here: the line saying what Studio is doing now (the thread's job) and the Ready and Stopped
 * panels (the Build view's own).
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '@/components/kiln/icon';
import { Seg, SegItem } from '@/components/kiln/seg';
import { Mark, Steps, type MarkState, type StepItem, type StepState } from '@/components/kiln/steps';
import { tip } from '@/components/kiln/tooltip-attrs';
import type { Clock, Speed } from '@/lib/studio/theater/use-theater-clock';
import type { DbFrame, Frame, SceneKey } from '@/lib/studio/theater/types';
import { cn } from '@/lib/utils';
import { Shot } from './nodes';
import { plainTitle } from './pages';
import { PageSketch } from './sketch';
import { useStage } from './store';

/* ---------- the scenes ---------- */

/** Each scene's mark, Kiln's step marks (a dot of ink once done, heat while it plays): the rail reads as done without a row of ticks. */
const GLYPH: Record<Frame['rail'][number]['status'], MarkState> = { done: 'done', playing: 'live', live: 'live', waiting: 'waiting', failed: 'failed', skipped: 'skipped', upcoming: 'next' };

/**
 * The scenes in order (an app's, or any scene keys with a label, a status and a line); a press flies there. Where they do not all fit, the past and the
 * coming ones fold to their marks (their names are their tooltips) and only the one playing (else the one picked, else the last) keeps its name and line;
 * where even that does not fit (a phone), that one is the rail, then without its line.
 */
export function SceneRail<K extends string = SceneKey>({ rail, onPick, picked, className }: { rail: { scene: K; label: string; status: Frame['rail'][number]['status']; text: string }[]; onPick: (s: K) => void; picked: K | null; className?: string }) {
  const list = useRef<HTMLOListElement>(null);
  // how far it folds (0: not, 1: to marks, 2: the one scene, 3: without its line), measured from unfolded each time the scenes or the room change,
  // before the frame is drawn (the person never sees it cut)
  const [fold, setFold] = useState<number | null>(null);
  const trying = useRef(false);
  const said = rail.map((r) => `${r.label}:${r.status}:${r.text}`).join('|');
  useLayoutEffect(() => setFold(null), [said]);
  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const over = el.scrollWidth > el.clientWidth + 1;
    if (fold === null) { trying.current = over; setFold(over ? 1 : 0); }
    else if (trying.current) { if (over && fold < 3) setFold(fold + 1); else trying.current = false; }
    // (a head that changes width, as Simple and Technical swap, is measured again once it has: never in the frames of the swap)
    let w = el.clientWidth, again: ReturnType<typeof setTimeout> | undefined;
    const ro = new ResizeObserver(() => { if (el.clientWidth !== w) { w = el.clientWidth; clearTimeout(again); again = setTimeout(() => setFold(null), 250); } });
    ro.observe(el);
    return () => { ro.disconnect(); clearTimeout(again); };
  }, [fold]);
  const playing = rail.findIndex((r) => r.status === 'playing' || r.status === 'live');
  const kept = playing >= 0 ? playing : picked ? rail.findIndex((r) => r.scene === picked) : rail.length - 1;
  return (
    <ol ref={list} data-fold={fold || undefined} className={cn('m-0 flex min-w-0 list-none items-stretch gap-0.5 overflow-x-auto rounded-xl border border-border bg-card p-1 shadow-[var(--shadow-sm)] [scrollbar-width:none]', className)} aria-label="The scenes of the build">
      {rail.map((r, i) => {
        const now = r.status === 'playing' || r.status === 'live';
        const folded = !!fold && i !== kept;
        return (
          <li key={r.scene} className={cn('shrink-0 items-center', (fold ?? 0) >= 2 && i !== kept ? 'hidden' : 'flex')}>
            {i > 0 && <span className={cn('mx-0.5 h-px w-3', r.status === 'upcoming' ? 'bg-border' : 'bg-border-strong')} aria-hidden />}
            <button
              type="button"
              onClick={() => onPick(r.scene)}
              aria-current={now ? 'step' : undefined}
              aria-pressed={picked === r.scene}
              className={cn('flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors duration-[var(--dur-hover)] hover:bg-muted', picked === r.scene && 'bg-muted', folded && 'px-1.5')}
              {...tip(folded ? r.label : null)}
            >
              <span className="grid size-4 shrink-0 place-items-center" aria-hidden><Mark s={GLYPH[r.status]} /></span>
              <span className={cn('leading-tight', folded && 'k-sr')}>
                <span className={cn('block text-[13px] font-medium', r.status === 'upcoming' ? 'text-muted-foreground' : 'text-foreground')}>{r.label}</span>
                <span className={cn('k-num s-scene__n block text-[12px] text-muted-foreground', fold === 3 && 'k-sr')}>{r.text}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/* ---------- the controls ---------- */

function Btn({ icon, label, onClick, title, primary }: { icon: string; label: string; onClick: () => void; title?: string; primary?: boolean }) {
  return (
    <button type="button" onClick={onClick} title={title} className={cn('k-btn k-btn--sm', primary ? 'k-btn--primary' : 'k-btn--secondary')}>
      <span className="k-btn__label"><Icon name={icon} size="sm" />{label}</span>
    </button>
  );
}

/**
 * The canvas's foot: Follow (after looking around), Overview, Skip (while something is performed), and on a finished
 * build Watch the build, or the replay's play, restart and speed with Done watching. `extra`: what the view adds (Stop,
 * the agents' button where their rail has no room).
 */
export function Controls({ follow, onFollow, onOverview, canSkip, onSkip, replay, clock, onWatch, onDone, extra, className }: {
  /** `onOverview` absent: a stage that always shows everything (a website's wall of pages): no Overview, and nothing to Follow back from. */
  follow: boolean; onFollow: () => void; onOverview?: () => void; canSkip: boolean; onSkip: () => void;
  replay: boolean; clock?: Clock; onWatch?: () => void; onDone?: () => void; extra?: ReactNode; className?: string;
}) {
  const speeds: Speed[] = [1, 2, 4];
  return (
    <div className={cn('flex flex-wrap items-center justify-end gap-2', className)}>
      {!follow && onOverview && <Btn icon="crosshair" label="Follow" onClick={onFollow} title="Go back to what is being built now" primary />}
      {onOverview && <Btn icon="corners-out" label="Overview" onClick={onOverview} title="See everything made so far" />}
      {canSkip && <Btn icon="arrow-right" label="Skip" onClick={onSkip} title="Show what is ready at once and go to what is being built now" />}
      {replay && clock && (
        <span className="flex items-center gap-1 rounded-lg border border-border bg-card p-0.5">
          <button type="button" className="k-iconbtn k-iconbtn--xs" onClick={() => (clock.playing ? clock.pause() : clock.play())} aria-label={clock.playing ? 'Pause' : 'Play'}><Icon name={clock.playing ? 'pause' : 'play'} size="sm" /></button>
          <button type="button" className="k-iconbtn k-iconbtn--xs" onClick={() => clock.seek(0)} aria-label="From the start"><Icon name="arrow-counter-clockwise" size="sm" /></button>
          <Seg label="Speed" size="sm">
            {speeds.map((s) => <SegItem key={s} pressed={clock.speed === s} onClick={() => clock.setSpeed(s)}><span className="k-num">{s}×</span></SegItem>)}
          </Seg>
        </span>
      )}
      {replay && onDone && <Btn icon="x" label="Done watching" onClick={onDone} />}
      {!replay && onWatch && <Btn icon="play" label="Watch the build" onClick={onWatch} />}
      {extra}
    </div>
  );
}

/* ---------- the close-up ---------- */

/** The page in focus, large: its picture once photographed, else what its writer has written so far. It rises once, then
 *  takes each page in place (in a replay with its waits shortened the focus can move several times a second). With `onMinimize` it can be
 *  minimized: then it is a chip in its corner (the page's name, how it is going, and Show), until the person shows it again. */
export function CloseUp({ titleOf, className, minimized = false, onMinimize }: { titleOf: (id: string) => { title: string; path: string } | null; className?: string; minimized?: boolean; onMinimize?: (min: boolean) => void }) {
  const focus = useStage((s) => s.focus);
  const page = useStage((s) => (s.focus ? s.pages[s.focus] : undefined));
  const draft = useStage((s) => (s.focus ? s.drafts[s.focus] : undefined));
  const design = useStage((s) => s.design);
  if (!focus) return null;
  const meta = titleOf(focus);
  const writing = !!draft?.sketch.length && (!page?.state || page.state === 'planned' || page.state === 'writing');
  const sketch = writing ? draft!.sketch : page?.sketch ?? [];
  const who = writing ? draft!.writer : page?.by;
  const label = page?.state === 'ready' ? 'Ready' : page?.state === 'fixing' ? 'Fixing' : page?.state === 'checking' ? 'Checking' : 'Writing';
  const title = meta ? plainTitle({ title: meta.title, id: focus }) : focus;
  if (minimized && onMinimize) {
    return (
      <div className="studio-rise ml-auto flex h-[var(--control-sm)] w-fit max-w-full items-center gap-1.5 rounded-[var(--radius-sm)] bg-[var(--surface)] pr-0.5 pl-2.5 shadow-[inset_0_0_0_1px_var(--line-strong),var(--shadow-control)]" role="group" aria-label={`The ${title} page, ${label.toLowerCase()}, minimized`}>
        {label !== 'Ready' ? <span className="k-spinner size-2.5 shrink-0 border text-[var(--ember-text)]" aria-hidden /> : <Icon name="check" size="sm" className="shrink-0 text-success" />}
        <span className="min-w-0 truncate text-[12px] font-medium text-foreground">{title}</span>
        <button type="button" className="k-iconbtn k-iconbtn--xs" aria-label={`Show the ${title} page`} onClick={() => onMinimize(false)} {...tip('Show the page')}><Icon name="arrows-out-simple" size="sm" /></button>
      </div>
    );
  }
  return (
    <figure className={cn('studio-rise m-0 w-[min(26rem,40vw)] overflow-hidden rounded-xl border border-border-strong bg-card shadow-[var(--shadow-lift)]', className)}>
      <div className="flex h-9 items-center gap-2 border-b border-border px-3">
        <Icon name="browser" size="sm" className="shrink-0 text-muted-foreground" />
        <span className="min-w-0 truncate text-[13px] font-medium text-foreground">{title}</span>
        <span className="min-w-0 shrink-[1000] truncate font-mono text-[12px] text-muted-foreground">{meta?.path}</span>
        <span className={cn('ml-auto flex shrink-0 items-center gap-1.5 text-[12px] font-medium', label === 'Ready' ? 'text-success' : 'text-[var(--ember-text)]')}>
          {label !== 'Ready' && <span className="k-spinner size-2.5 border" aria-hidden />}{label}{who && /^w\d+$/.test(who) ? ` · Writer ${who.slice(1)}` : ''}
        </span>
        {onMinimize && <button type="button" className="k-iconbtn k-iconbtn--xs -mr-1.5 shrink-0" aria-label="Minimize the page" onClick={() => onMinimize(true)} {...tip('Minimize')}><Icon name="minus" size="sm" /></button>}
      </div>
      {(() => {
        const drawn = sketch.length ? <PageSketch sketch={sketch} design={design} building={label !== 'Ready'} /> : <div className="build-shimmer aspect-[16/10] w-full bg-muted" />;
        return page?.shot ? <Shot src={page.shot} alt="" className="block aspect-[16/10] w-full object-cover object-top">{drawn}</Shot> : drawn;
      })()}
      <figcaption className="sr-only">The {title} page, {label.toLowerCase()}</figcaption>
    </figure>
  );
}

/* ---------- the launch ---------- */

/** The end of the build, step by step: every page checked, the app generated, then started. */
export function LaunchSteps({ step, name, className }: { step: Frame['launch']; name: string; className?: string }) {
  const order: Frame['launch'][] = ['checking', 'assembling', 'starting', 'ready'];
  const at = Math.max(0, order.indexOf(step));
  const words: [string, string, string][] = [
    ['Check every page against the data', 'Checking every page against the data', 'Every page checked against the data'],
    ['Generate its API, screens and database', 'Generating its API, screens and database', 'Its API, screens and database generated'],
    [`Start ${name} with its demo data`, `Starting ${name} with its demo data`, `${name} started with its demo data`],
  ];
  const stateOf = (i: number): StepState => (step === 'stopped' ? (i < at ? 'done' : i === at ? 'stopped' : 'todo') : i < at || step === 'ready' ? 'done' : i === at && step !== 'joining' ? 'doing' : 'todo');
  return (
    <div className={cn('w-[min(22rem,60vw)] rounded-xl border border-border bg-card p-3 shadow-[var(--shadow-md)]', className)}>
      <Steps label="Launch" enter steps={words.map(([todo, doing, done], i) => { const s = stateOf(i); return { label: s === 'done' ? done : s === 'doing' ? doing : todo, state: s }; })} />
    </div>
  );
}

/* ---------- the database ---------- */

/**
 * The app's database while the Build makes it (the director's `frame.db`, from the Spec's `spec.db`), as the launch's steps are drawn: its
 * tables created (brought up to date when the app had them already), then the demo rows loaded. A step the database refused says so,
 * and Studio fixes the data model (`failedAt`: the tables, or the rows after them). `line`: what is happening, written above the steps
 * (the director's caption: "Database is being created…", "Loading the demo data: 64 rows, 10 people…"), the one place the Build view
 * writes it (the steps' own name is only read out).
 */
export function DatabaseSteps({ db, line, className }: { db: DbFrame; line?: string; className?: string }) {
  const tables = `${db.tables} table${db.tables === 1 ? '' : 's'}`;
  const rows = db.rows ? `${db.rows} demo row${db.rows === 1 ? '' : 's'}` : null;
  const create: StepState = db.state === 'waiting' ? 'todo' : db.state === 'creating' ? 'doing' : db.state === 'failed' && db.failedAt === 0 ? 'failed' : 'done';
  const load: StepState = db.state === 'loading' ? 'doing' : db.state === 'ready' ? 'done' : db.state === 'failed' && db.failedAt === 1 ? 'failed' : 'todo';
  // (said under the step that failed, unless the line above says it already)
  const fixing = line ? {} : { sub: 'Studio is fixing the data model' };
  const steps: StepItem[] = [
    {
      label: create === 'done' ? `${tables} in the database` : create === 'doing' ? `${db.fresh ? 'Creating' : 'Updating'} ${tables}` : `${db.fresh ? 'Create' : 'Update'} ${tables}`,
      state: create, ...(create === 'failed' ? fixing : {}),
    },
    {
      label: load === 'done' ? (rows ? `${rows} loaded` : 'The demo data loaded') : load === 'doing' ? (rows ? `Loading ${rows}` : 'Loading the demo data') : 'Load the demo data',
      state: load, ...(load === 'failed' ? fixing : {}),
    },
  ];
  return (
    <div className={cn('w-[min(22rem,60vw)] rounded-xl border border-border bg-card p-3 shadow-[var(--shadow-md)]', className)}>
      {line && <p className="s-bc__db-line m-0 mb-2 text-[13px] leading-snug font-medium text-foreground">{line}</p>}
      <Steps label="Database" enter steps={steps} />
    </div>
  );
}
