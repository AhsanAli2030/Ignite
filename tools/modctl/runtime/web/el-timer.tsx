'use client';

/**
 * Kit element `timer`: a timer on the page, in three modes (`mode`):
 *   stopwatch  counts up, with laps (the fastest and slowest marked once there are three);
 *   countdown  counts down from `seconds`;
 *   intervals  rounds of `work` and `rest`, or a sequence of named `steps` (a workout, a recipe), with "skip".
 * Time is worked out from timestamps, never from counted ticks, so a phone that sleeps or a tab in the background
 * shows the right time when it wakes. Phase changes are announced (a polite live region), buzz a phone that can, and
 * chime when the sound is switched on (off at first; the Web Audio API, nothing to download). When a countdown or a
 * sequence ends, `onDone` runs its action (a "log a session"), through the kit's dialog when it asks for anything.
 *
 * Three looks (`variant`), each its own arrangement:
 *   dial    a ring that empties as the phase runs out, the time inside it, the buttons under it;
 *   digits  large monospaced digits across the box, the buttons in a row, the laps or steps as a list under them;
 *   bar     one slim row for a card or a header: a play button, the time, a bar cut into a segment per step or round.
 * Keyboard (focus anywhere in it): Space starts or pauses, L takes a lap, R resets, N skips to the next step.
 */
import * as React from 'react';
import { Flag, Pause, Play, RotateCcw, SkipForward, Volume2, VolumeX } from 'lucide-react';
import { cn } from '@/lib/utils';
import { numOf, part, type ElBase } from './el-kit';
import { formatDuration } from './kinds';
import { t } from './text';
import { useRun, type RunSpec, type ViewRow } from './view-hooks';

export interface TimerStep {
  name: string;
  seconds: number;
}

export interface TimerProps extends ElBase {
  mode?: 'stopwatch' | 'countdown' | 'intervals';
  label?: string;
  /** countdown: how long, in seconds */
  seconds?: unknown;
  /** intervals: seconds of work, of rest, and how many rounds */
  work?: unknown;
  rest?: unknown;
  rounds?: unknown;
  /** intervals: a sequence of named steps instead of work and rest */
  steps?: TimerStep[];
  /** the action run when a countdown or a sequence ends */
  onDone?: { spec: RunSpec; record: ViewRow | null };
  /** start with the sound on */
  sound?: boolean;
  /** seconds left when a countdown turns to the warning tone (default 10) */
  warnBelow?: number;
}

interface Segment {
  name: string;
  kind: 'work' | 'rest';
  ms: number;
  /** "Round 2 of 8" or "Step 3 of 5" */
  where: string;
}

type Status = 'idle' | 'running' | 'paused' | 'done';
interface Clock {
  status: Status;
  /** Date.now() when it last started running */
  since: number;
  /** milliseconds run before `since` */
  acc: number;
  /** elapsed milliseconds at each lap */
  laps: number[];
}

const EL = 'timer';
const IDLE: Clock = { status: 'idle', since: 0, acc: 0, laps: [] };

/** 83 450 ms → "01:23" (or "1:01:23"), with hundredths when asked ("01:23.45"). */
export function clockText(ms: number, hundredths = false): string {
  const total = Math.max(0, ms);
  const s = hundredths ? Math.floor(total / 1000) : Math.ceil(total / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  const main = h ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
  return hundredths ? `${main}.${pad(Math.floor((total % 1000) / 10))}` : main;
}
const spoken = (ms: number) => formatDuration(Math.ceil(Math.max(0, ms) / 1000));

/** A short chime on the Web Audio API; silent where there is none. */
function useChime() {
  const ctx = React.useRef<AudioContext | null>(null);
  const wake = React.useCallback(() => {
    if (typeof window === 'undefined') return;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx.current ??= new AC();
    void ctx.current.resume().catch(() => undefined);
  }, []);
  const chime = React.useCallback((tones: number[]) => {
    const c = ctx.current;
    if (!c) return;
    tones.forEach((freq, i) => {
      const at = c.currentTime + i * 0.18;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.18, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.32);
      osc.connect(gain).connect(c.destination);
      osc.start(at);
      osc.stop(at + 0.35);
    });
  }, []);
  React.useEffect(() => () => void ctx.current?.close().catch(() => undefined), []);
  return { wake, chime };
}

export function ElTimer(props: TimerProps) {
  const { variant = 'dial', studio, parts, className, mode = 'countdown', label, seconds, work, rest, rounds, steps, onDone, sound = false, warnBelow = 10 } = props;
  const labelId = React.useId();

  // the phases, in order (none for a stopwatch)
  const segs = React.useMemo<Segment[]>(() => {
    if (mode === 'stopwatch') return [];
    if (mode === 'countdown') return [{ name: label ?? t('el.timer.countdown'), kind: 'work', ms: Math.max(1, numOf(seconds, 60)) * 1000, where: '' }];
    if (steps?.length) return steps.map((s, i) => ({ name: s.name, kind: 'work', ms: Math.max(1, numOf(s.seconds, 30)) * 1000, where: t('el.timer.stepOf', { n: i + 1, total: steps.length }) }));
    const n = Math.max(1, Math.round(numOf(rounds, 8)));
    const w = Math.max(1, numOf(work, 30)) * 1000;
    const r = Math.max(0, numOf(rest, 10)) * 1000;
    const out: Segment[] = [];
    for (let i = 0; i < n; i++) {
      const where = t('el.timer.roundOf', { n: i + 1, total: n });
      out.push({ name: t('el.timer.work'), kind: 'work', ms: w, where });
      if (r && i < n - 1) out.push({ name: t('el.timer.rest'), kind: 'rest', ms: r, where });
    }
    return out;
  }, [mode, label, seconds, work, rest, rounds, steps]);
  const total = segs.reduce((s, x) => s + x.ms, 0);
  const starts = React.useMemo(() => segs.reduce<number[]>((acc, x, i) => [...acc, i ? acc[i - 1] + segs[i - 1].ms : 0], []), [segs]);

  const [clock, setClock] = React.useState<Clock>(IDLE);
  const [now, setNow] = React.useState(0);
  const [soundOn, setSoundOn] = React.useState(sound);
  const [said, setSaid] = React.useState('');
  const { wake, chime } = useChime();
  const runner = useRun(onDone?.spec ?? null);

  const elapsed = clock.acc + (clock.status === 'running' ? Math.max(0, now - clock.since) : 0);
  const capped = mode === 'stopwatch' ? elapsed : Math.min(elapsed, total);
  let seg = -1;
  for (let i = 0; i < segs.length; i++) if (capped >= starts[i]) seg = i;
  if (seg === -1 && segs.length) seg = 0;
  const cur = segs[seg];
  const segLeft = cur ? starts[seg] + cur.ms - capped : 0;
  const segDone = cur ? (capped - starts[seg]) / cur.ms : 0;

  // ticking: every frame while it is on screen (smooth digits and ring), and a slower beat that keeps phase changes
  // coming while the tab is hidden; time is always read from the clock, so nothing drifts
  React.useEffect(() => {
    if (clock.status !== 'running') return;
    let raf = 0;
    const frame = () => {
      setNow(Date.now());
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    const beat = setInterval(() => document.visibilityState === 'hidden' && setNow(Date.now()), 1000);
    const onVisible = () => setNow(Date.now());
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(beat);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [clock.status]);

  const cue = React.useCallback(
    (words: string, tones: number[], buzz: number[]) => {
      setSaid(words);
      if (soundOn) chime(tones);
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate?.(buzz);
    },
    [soundOn, chime],
  );

  // a new phase is announced; the end stops the clock and runs `onDone`
  const lastSeg = React.useRef(-1);
  React.useEffect(() => {
    if (clock.status !== 'running' || mode === 'stopwatch') {
      if (clock.status === 'idle') lastSeg.current = -1;
      return;
    }
    if (elapsed >= total) {
      setClock((c) => ({ ...c, status: 'done', acc: total }));
      cue(t('el.timer.done'), [880, 660, 880], [300, 120, 300]);
      lastSeg.current = -1;
      if (onDone && runner.allowed(onDone.record)) runner.start(onDone.record);
      return;
    }
    if (seg !== lastSeg.current) {
      const first = lastSeg.current === -1;
      lastSeg.current = seg;
      if (!first || segs.length > 1) cue(t('el.timer.phase', { name: [cur.where, cur.name].filter(Boolean).join(': '), time: spoken(cur.ms) }), cur.kind === 'rest' ? [523] : [784], [180]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now, clock.status, seg]);

  const start = () => {
    wake();
    setNow(Date.now());
    setClock((c) => (c.status === 'running' ? c : c.status === 'done' ? { ...IDLE, status: 'running', since: Date.now() } : { ...c, status: 'running', since: Date.now() }));
    setSaid(clock.status === 'paused' ? t('el.timer.resumed') : t('el.timer.started'));
  };
  const pause = () => {
    const n = Date.now();
    setClock((c) => (c.status === 'running' ? { ...c, status: 'paused', acc: c.acc + (n - c.since) } : c));
    setNow(n);
    setSaid(t('el.timer.paused'));
  };
  const toggle = () => (clock.status === 'running' ? pause() : start());
  const reset = () => {
    setClock(IDLE);
    setNow(0);
    setSaid(t('el.timer.wasReset'));
  };
  const lap = () => {
    if (mode !== 'stopwatch' || clock.status !== 'running') return;
    const at = clock.acc + (Date.now() - clock.since);
    setClock((c) => ({ ...c, laps: [...c.laps, at] }));
    const prev = clock.laps[clock.laps.length - 1] ?? 0;
    setSaid(t('el.timer.lapSaid', { n: clock.laps.length + 1, time: spoken(at - prev) }));
  };
  const skip = () => {
    if (mode === 'stopwatch' || !cur || clock.status === 'idle' || clock.status === 'done') return;
    // the rest of this phase is counted as run
    setClock((c) => ({ ...c, acc: c.acc + segLeft + 1 }));
    setNow(Date.now());
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const onButton = (e.target as HTMLElement).closest('button');
    const k = e.key.toLowerCase();
    if (k === ' ' && !onButton) toggle();
    else if (k === 'l') lap();
    else if (k === 'r') reset();
    else if (k === 'n') skip();
    else return;
    e.preventDefault();
  };

  const running = clock.status === 'running';
  const warn = mode !== 'stopwatch' && running && segLeft <= warnBelow * 1000 && cur?.kind === 'work' && (mode === 'countdown' || segs.length === 1);
  const tone = clock.status === 'done' ? 'success' : warn ? 'warning' : cur?.kind === 'rest' ? 'success' : 'primary';
  const shown = mode === 'stopwatch' ? clockText(elapsed, true) : clockText(clock.status === 'done' ? 0 : segLeft);
  const heading = label ?? (mode === 'stopwatch' ? t('el.timer.stopwatch') : mode === 'countdown' ? t('el.timer.countdown') : t('el.timer.label'));
  const phaseName = mode === 'stopwatch' ? (clock.laps.length ? t('el.timer.lapN', { n: clock.laps.length + 1 }) : t('el.timer.elapsed')) : clock.status === 'done' ? t('el.timer.done') : cur?.name ?? '';
  const where = mode === 'intervals' && clock.status !== 'done' ? cur?.where ?? '' : '';
  const state = clock.status === 'done' ? 'done' : running ? (cur?.kind === 'rest' ? 'rest' : 'running') : clock.status;

  const btn = 'inline-flex items-center justify-center gap-2 rounded-lg font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40 motion-reduce:transition-none';
  const small = cn(btn, 'size-10 border border-border bg-card text-foreground hover:bg-muted');
  const main = (size: string) => (
    <button
      type="button"
      onClick={toggle}
      aria-label={running ? t('el.timer.pause') : clock.status === 'paused' ? t('el.timer.resume') : clock.status === 'done' ? t('el.timer.again') : t('el.timer.start')}
      {...part(EL, 'start', parts, cn(btn, size, running ? 'bg-[var(--sel,var(--foreground))] text-[var(--sel-fg,var(--background))]' : 'bg-primary text-primary-foreground hover:bg-primary/90'), running ? 'running' : clock.status)}
    >
      {running ? <Pause aria-hidden className="size-5" /> : clock.status === 'done' ? <RotateCcw aria-hidden className="size-5" /> : <Play aria-hidden className="size-5" />}
      {size.includes('px-') ? <span>{running ? t('el.timer.pause') : clock.status === 'paused' ? t('el.timer.resume') : clock.status === 'done' ? t('el.timer.again') : t('el.timer.start')}</span> : null}
    </button>
  );
  const extras = (cls = small) => (
    <>
      <button type="button" onClick={reset} disabled={clock.status === 'idle'} aria-label={t('el.timer.reset')} title={t('el.timer.reset')} {...part(EL, 'reset', parts, cls)}>
        <RotateCcw aria-hidden className="size-4" />
      </button>
      {mode === 'stopwatch' ? (
        <button type="button" onClick={lap} disabled={!running} aria-label={t('el.timer.lap')} title={t('el.timer.lap')} {...part(EL, 'lap', parts, cls)}>
          <Flag aria-hidden className="size-4" />
        </button>
      ) : segs.length > 1 ? (
        <button type="button" onClick={skip} disabled={clock.status === 'idle' || clock.status === 'done'} aria-label={t('el.timer.skip')} title={t('el.timer.skip')} {...part(EL, 'skip', parts, cls)}>
          <SkipForward aria-hidden className="size-4" />
        </button>
      ) : null}
      <button
        type="button"
        onClick={() => {
          wake();
          setSoundOn((x) => !x);
        }}
        aria-pressed={soundOn}
        aria-label={t('el.timer.sound')}
        title={soundOn ? t('el.timer.soundOn') : t('el.timer.soundOff')}
        {...part(EL, 'sound', parts, cn(cls, soundOn && 'text-primary'))}
      >
        {soundOn ? <Volume2 aria-hidden className="size-4" /> : <VolumeX aria-hidden className="size-4" />}
      </button>
    </>
  );
  const time = (cls: string) => (
    <span role="timer" aria-live="off" aria-label={`${phaseName} ${mode === 'stopwatch' ? spoken(elapsed) : t('el.timer.left', { time: spoken(segLeft) })}`} {...part(EL, 'time', parts, cn('font-mono tabular-nums', cls), state)}>
      {shown}
    </span>
  );
  const live = (
    <p className="sr-only" aria-live="polite" aria-atomic>
      {said}
    </p>
  );
  const rootProps = {
    role: 'group' as const,
    'aria-labelledby': labelId,
    'aria-description': t('el.timer.keys'),
    tabIndex: 0,
    onKeyDown: onKey,
    'data-variant': variant,
  };
  const title = (cls: string) => (
    <p id={labelId} {...part(EL, 'label', parts, cls)}>
      {heading}
    </p>
  );
  const toneText = { primary: 'text-primary', success: 'text-success', warning: 'text-warning' }[tone];
  const toneStroke = { primary: 'stroke-primary', success: 'stroke-success', warning: 'stroke-warning' }[tone];
  const toneFill = { primary: 'bg-primary', success: 'bg-success', warning: 'bg-warning' }[tone];

  // laps: the time of each, the fastest and slowest marked once there are three
  const lapRows = clock.laps.map((at, i) => ({ n: i + 1, ms: at - (clock.laps[i - 1] ?? 0), at }));
  const fastest = lapRows.length >= 3 ? Math.min(...lapRows.map((l) => l.ms)) : -1;
  const slowest = lapRows.length >= 3 ? Math.max(...lapRows.map((l) => l.ms)) : -1;

  if (variant === 'bar') {
    // a segment per phase (or, for a stopwatch, the minute going round)
    const bars = segs.length ? segs : [{ name: '', kind: 'work' as const, ms: 60_000, where: '' }];
    return (
      <div {...rootProps} {...part(EL, 'root', parts, cn('@container flex min-w-0 items-center gap-3 rounded-lg border border-border bg-card p-2 pe-3 outline-none focus-visible:ring-2 focus-visible:ring-ring', className), state)} data-studio={studio}>
        {main('size-10 shrink-0 rounded-full')}
        <div className="grid min-w-0 flex-1 gap-1.5">
          <div className="flex min-w-0 items-baseline gap-2">
            {title('truncate text-sm font-semibold text-foreground')}
            <span {...part(EL, 'phase', parts, cn('hidden truncate text-xs @sm:inline', toneText))}>{[where, phaseName].filter(Boolean).join(' · ')}</span>
            <span className="ms-auto">{time('text-sm font-semibold text-foreground')}</span>
          </div>
          <div aria-hidden {...part(EL, 'track', parts, 'flex h-2 gap-0.5')}>
            {bars.map((b, i) => {
              const fill = !segs.length ? (elapsed % 60_000) / 60_000 : i < seg || clock.status === 'done' ? 1 : i === seg && clock.status !== 'idle' ? segDone : 0;
              return (
                <span key={i} className="relative h-full overflow-hidden rounded-full bg-muted" style={{ flexGrow: b.ms }}>
                  <span {...part(EL, 'segment', parts, cn('absolute inset-y-0 start-0 rounded-full', b.kind === 'rest' ? 'bg-success' : i === seg ? toneFill : 'bg-primary'))} style={{ width: `${fill * 100}%` }} />
                </span>
              );
            })}
          </div>
        </div>
        <div {...part(EL, 'controls', parts, 'hidden shrink-0 items-center gap-1 @md:flex')}>{extras(cn(btn, 'size-8 text-muted-foreground hover:bg-muted hover:text-foreground'))}</div>
        {live}
        {runner.dialog}
      </div>
    );
  }

  if (variant === 'digits')
    return (
      <div {...rootProps} {...part(EL, 'root', parts, cn('@container grid min-w-0 gap-4 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring', className), state)} data-studio={studio}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          {title('ds-label text-sm font-semibold text-foreground')}
          <span {...part(EL, 'phase', parts, cn('rounded-full px-2.5 py-0.5 text-xs font-medium', toneText, 'bg-muted'))}>{[where, phaseName].filter(Boolean).join(' · ')}</span>
        </div>
        <div {...part(EL, 'face', parts, 'rounded-lg border border-border bg-card px-4 py-6 text-center')}>
          {time(cn('block text-5xl font-semibold leading-none tracking-tight @sm:text-7xl @xl:text-8xl', clock.status === 'idle' ? 'text-muted-foreground' : warn ? 'text-warning' : 'text-foreground'))}
          {mode !== 'stopwatch' && segs.length > 1 ? <p className="mt-3 text-xs text-muted-foreground">{t('el.timer.total', { time: clockText(Math.max(0, total - capped)) })}</p> : null}
        </div>
        <div {...part(EL, 'controls', parts, 'flex flex-wrap items-center justify-center gap-2')}>
          {main('h-11 min-w-32 px-5')}
          {extras()}
        </div>
        {mode === 'stopwatch' ? (
          lapRows.length ? (
            <ol aria-label={t('el.timer.laps')} {...part(EL, 'laps', parts, 'grid max-h-72 overflow-y-auto rounded-lg border border-border')}>
              {[...lapRows].reverse().map((l) => (
                <li
                  key={l.n}
                  {...part(
                    EL,
                    'lapRow',
                    parts,
                    cn('grid grid-cols-[1fr_auto_auto] items-center gap-4 border-b border-border px-3 py-2 text-sm last:border-0', l.ms === fastest && 'text-success', l.ms === slowest && 'text-danger'),
                    l.ms === fastest ? 'fastest' : l.ms === slowest ? 'slowest' : undefined,
                  )}
                >
                  <span className="font-medium">
                    {t('el.timer.lapN', { n: l.n })}
                    {l.ms === fastest ? <span className="ms-2 text-xs">{t('el.timer.fastest')}</span> : l.ms === slowest ? <span className="ms-2 text-xs">{t('el.timer.slowest')}</span> : null}
                  </span>
                  <span className="font-mono tabular-nums">{clockText(l.ms, true)}</span>
                  <span className="font-mono text-xs tabular-nums text-muted-foreground">{clockText(l.at, true)}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p {...part(EL, 'empty', parts, 'rounded-lg border border-dashed border-border p-4 text-center text-sm text-muted-foreground')}>{t('el.timer.noLaps')}</p>
          )
        ) : segs.length > 1 ? (
          <ol aria-label={t('el.timer.steps')} {...part(EL, 'steps', parts, 'grid max-h-72 overflow-y-auto rounded-lg border border-border')}>
            {segs.map((s, i) => (
              <li
                key={i}
                aria-current={i === seg && clock.status !== 'idle' && clock.status !== 'done' ? 'step' : undefined}
                {...part(
                  EL,
                  'step',
                  parts,
                  cn('flex items-center gap-3 border-b border-border px-3 py-2 text-sm last:border-0', i === seg && clock.status !== 'idle' && clock.status !== 'done' ? 'bg-[var(--sel,var(--foreground))]/10 font-semibold text-foreground' : i < seg || clock.status === 'done' ? 'text-muted-foreground line-through' : 'text-foreground'),
                  i < seg || clock.status === 'done' ? 'done' : i === seg ? 'current' : undefined,
                )}
              >
                <span aria-hidden className={cn('size-2 shrink-0 rounded-full', s.kind === 'rest' ? 'bg-success' : 'bg-primary')} />
                <span className="min-w-0 flex-1 truncate">{[s.where, s.name].filter(Boolean).join(' · ')}</span>
                <span className="font-mono text-xs tabular-nums text-muted-foreground">{clockText(s.ms)}</span>
              </li>
            ))}
          </ol>
        ) : null}
        {live}
        {runner.dialog}
      </div>
    );

  // dial: a ring that empties as the phase runs out (a stopwatch's goes round once a minute)
  const R = 88;
  const C = 2 * Math.PI * R;
  const frac = mode === 'stopwatch' ? (elapsed % 60_000) / 60_000 : clock.status === 'done' ? 0 : clock.status === 'idle' ? 1 : 1 - segDone;
  return (
    <div {...rootProps} {...part(EL, 'root', parts, cn('@container grid min-w-0 justify-items-center gap-4 rounded-lg p-2 text-center outline-none focus-visible:ring-2 focus-visible:ring-ring', className), state)} data-studio={studio}>
      {title('ds-label text-sm font-semibold text-foreground')}
      <div {...part(EL, 'dial', parts, 'relative aspect-square w-full max-w-[16rem]')}>
        <svg viewBox="0 0 200 200" aria-hidden className="size-full -rotate-90">
          <circle cx={100} cy={100} r={R} fill="none" strokeWidth={10} {...part(EL, 'ring', parts, 'stroke-muted')} />
          <circle
            cx={100}
            cy={100}
            r={R}
            fill="none"
            strokeWidth={10}
            strokeLinecap="round"
            strokeDasharray={C}
            strokeDashoffset={C * (1 - frac)}
            {...part(EL, 'progress', parts, cn(toneStroke, 'motion-safe:transition-[stroke] motion-safe:duration-300'))}
          />
        </svg>
        <div className="absolute inset-0 grid place-content-center gap-1">
          <span {...part(EL, 'phase', parts, cn('text-xs font-semibold uppercase tracking-wide', toneText))}>{phaseName}</span>
          {time(cn('text-4xl font-semibold leading-none text-foreground @xs:text-5xl', mode === 'stopwatch' && 'text-3xl @xs:text-4xl'))}
          {where ? <span className="text-xs text-muted-foreground">{where}</span> : null}
        </div>
      </div>
      <div {...part(EL, 'controls', parts, 'flex items-center justify-center gap-2')}>
        {extras()}
        {main('size-14 rounded-full')}
      </div>
      {mode === 'stopwatch' && lapRows.length ? (
        <ol aria-label={t('el.timer.laps')} {...part(EL, 'laps', parts, 'flex max-w-full flex-wrap justify-center gap-1.5')}>
          {lapRows.map((l) => (
            <li key={l.n} {...part(EL, 'lapRow', parts, cn('rounded-full bg-muted px-2.5 py-0.5 font-mono text-xs tabular-nums', l.ms === fastest ? 'text-success' : l.ms === slowest ? 'text-danger' : 'text-foreground'))}>
              <span className="sr-only">{t('el.timer.lapN', { n: l.n })}</span>
              {clockText(l.ms, true)}
            </li>
          ))}
        </ol>
      ) : null}
      {live}
      {runner.dialog}
    </div>
  );
}
