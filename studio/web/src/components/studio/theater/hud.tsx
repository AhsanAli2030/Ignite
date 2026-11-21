'use client';

/**
 * What sits over the Build theater's canvas: the scenes in order (where the build is, each one a way back), the caption
 * of the scene on stage, the controls (follow, overview, skip, replay, details, stop), the line that always says what
 * Studio is really doing now, and the close-up of a page being written.
 */
import Link from 'next/link';
import { Check, Crosshair, Eye, FastForward, ListTree, Pause, Play, RotateCcw, Square, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { AgentStage } from '@/components/studio/avatar/agent-stage';
import type { Activity } from '@/components/studio/avatar/activity';
import { PageSketch } from '@/components/studio/build/page-sketch';
import { Dots } from '@/components/studio/primitives';
import { plainTitle } from '@/components/studio/spec/sitemap-view';
import { apiUrl } from '@/lib/studio/api';
import type { Clock, Speed } from '@/lib/studio/theater/use-theater-clock';
import type { Frame, SceneKey } from '@/lib/studio/theater/types';
import { cn } from '@/lib/utils';
import { useStage } from './store';

const chip = 'pointer-events-auto inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-[13px] backdrop-blur-[6px] transition-colors';

/* ---------- the scenes ---------- */

/** The scenes in order: an app's (SceneKey) or a website's — any scene keys with a label, a status and a line. */
export function SceneRail<K extends string = SceneKey>({ rail, onPick, picked }: { rail: { scene: K; label: string; status: Frame['rail'][number]['status']; text: string }[]; onPick: (s: K) => void; picked: K | null }) {
  return (
    <ol className="pointer-events-auto flex min-w-0 items-stretch overflow-x-auto rounded-lg border border-border bg-background/85 p-1 backdrop-blur-[6px] [scrollbar-width:none]" aria-label="The scenes of the build">
      {rail.map((r, i) => {
        const now = r.status === 'playing' || r.status === 'live';
        return (
          <li key={r.scene} className="flex shrink-0 items-center">
            {i > 0 && <span className={cn('mx-0.5 h-px w-3 sm:w-4', r.status === 'upcoming' ? 'bg-border' : 'bg-foreground/40')} aria-hidden />}
            <button
              type="button"
              onClick={() => onPick(r.scene)}
              aria-current={now ? 'step' : undefined}
              className={cn(
                'group flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left transition-colors hover:bg-muted',
                picked === r.scene && 'bg-muted',
                r.status === 'upcoming' && 'opacity-55',
              )}
            >
              <span className="grid size-4 shrink-0 place-items-center" aria-hidden>
                {r.status === 'done' ? <Check className="size-3.5 text-success" />
                  : now ? <span className="relative flex size-2"><span className="absolute inset-0 rounded-full opacity-60 motion-safe:animate-ping" style={{ background: 'var(--theater-accent)' }} /><span className="relative size-2 rounded-full" style={{ background: 'var(--theater-accent)' }} /></span>
                  : r.status === 'waiting' ? <Dots className="text-muted-foreground" />
                  : r.status === 'failed' ? <span className="size-2 rounded-full bg-danger" />
                  : <span className="size-1.5 rounded-full bg-faint" />}
              </span>
              <span className="leading-tight">
                <span className={cn('block text-[13px]', now ? 'text-foreground' : 'text-foreground/80')}>{r.label}</span>
                <span className="studio-num block text-[11px] text-muted-foreground">{r.text}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/* ---------- the caption ---------- */

export function Caption({ caption }: { caption: Frame['caption'] }) {
  return (
    <div className="max-w-[min(44rem,90%)] rounded-lg bg-background/80 px-4 py-3 backdrop-blur-[6px]">
      <p className="sr-only" aria-live="polite">{caption.title}</p>
      <h2 key={caption.title} aria-hidden className="studio-display world-type text-[1.5rem] leading-tight text-foreground sm:text-[1.875rem]">{caption.title}</h2>
      <p key={caption.line} className="studio-rise mt-1 text-[0.9375rem] leading-snug text-muted-foreground">{caption.line}</p>
    </div>
  );
}

/* ---------- the controls ---------- */

export function Controls({ follow, onFollow, onOverview, canSkip, onSkip, replay, clock, onWatch, onLive, detailsHref, stop, agents }: {
  follow: boolean; onFollow: () => void; onOverview: () => void; canSkip: boolean; onSkip: () => void;
  /** a replay: its play/pause, speed and the way back */
  replay: boolean; clock: Clock; onWatch?: () => void; onLive?: () => void; detailsHref: string; stop?: ReactNode;
  /** the agents, on screens too narrow for their rail */
  agents?: ReactNode;
}) {
  const speeds: Speed[] = [1, 2, 4];
  return (
    <div className="pointer-events-none flex flex-wrap items-center justify-end gap-2">
      {!follow && <button type="button" onClick={onFollow} className={cn(chip, 'border-[color:var(--theater-accent)] bg-background/85 text-foreground')}><Crosshair className="size-3.5" /> Follow live</button>}
      <button type="button" onClick={onOverview} className={cn(chip, 'border-border bg-background/85 text-muted-foreground hover:text-foreground')} title="See everything made so far"><Eye className="size-3.5" /> Overview</button>
      {canSkip && <button type="button" onClick={onSkip} className={cn(chip, 'border-border bg-background/85 text-muted-foreground hover:text-foreground')} title="Show what is ready at once and go to what is being built now"><FastForward className="size-3.5" /> Skip</button>}
      {replay && (
        <span className={cn(chip, 'gap-1 border-border bg-background/85 px-1')}>
          <button type="button" onClick={() => (clock.playing ? clock.pause() : clock.play())} className="grid size-6 place-items-center rounded hover:bg-muted" aria-label={clock.playing ? 'Pause' : 'Play'}>
            {clock.playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
          </button>
          <button type="button" onClick={() => clock.seek(0)} className="grid size-6 place-items-center rounded hover:bg-muted" aria-label="From the start"><RotateCcw className="size-3.5" /></button>
          {speeds.map((s) => (
            <button key={s} type="button" aria-pressed={clock.speed === s} onClick={() => clock.setSpeed(s)} className={cn('studio-num rounded px-1.5 text-[12px]', clock.speed === s ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground')}>{s}×</button>
          ))}
        </span>
      )}
      {replay && onLive && <button type="button" onClick={onLive} className={cn(chip, 'border-border bg-background/85 text-muted-foreground hover:text-foreground')}>Done watching</button>}
      {!replay && onWatch && <button type="button" onClick={onWatch} className={cn(chip, 'border-border bg-background/85 text-foreground')}><Play className="size-3.5" /> Watch the build</button>}
      {agents}
      <Link href={detailsHref} className={cn(chip, 'border-border bg-background/85 text-muted-foreground hover:text-foreground')} title="Every table, workflow, page and file, to read and change"><ListTree className="size-3.5" /> Details</Link>
      {stop}
    </div>
  );
}

/* ---------- what Studio is doing now ---------- */

export function NowLine({ activity, elapsed, cost, breaks }: { activity: Activity; elapsed: string; cost: string | null; breaks?: string | null }) {
  return (
    <div className="pointer-events-auto flex items-center gap-3 rounded-lg border border-border bg-background/90 py-1.5 pr-4 pl-2 shadow-[var(--shadow-sm)] backdrop-blur-[6px]">
      <AgentStage activity={activity} size={36} className="min-w-0 flex-1 [&_p]:text-[0.875rem] [&_p]:leading-snug" />
      {breaks && <span aria-hidden className="hidden shrink-0 text-[12px] text-faint sm:inline">{breaks}</span>}
      <span aria-hidden className="studio-num shrink-0 text-[12px] text-muted-foreground">{elapsed}{cost ? ` · ${cost}` : ''}</span>
    </div>
  );
}

/* ---------- the close-up ---------- */

/** The page in focus, large: its picture once photographed, else what its writer has written so far. */
export function CloseUp({ titleOf }: { titleOf: (id: string) => { title: string; path: string } | null }) {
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
  return (
    <figure key={focus} className="pointer-events-auto studio-rise w-[min(26rem,40vw)] overflow-hidden rounded-xl border border-border-strong bg-card shadow-[var(--shadow-lift)]">
      <div className="flex h-8 items-center gap-2 border-b border-border px-3">
        <span className="flex gap-1" aria-hidden>{['#ec6a5e', '#f4bf4f', '#61c554'].map((x) => <span key={x} className="size-2 rounded-full" style={{ background: x }} />)}</span>
        <span className="min-w-0 flex-1 truncate text-[12px] text-foreground">{meta ? plainTitle({ title: meta.title, id: focus }) : focus} <span className="studio-num text-faint">{meta?.path}</span></span>
        <span className="flex shrink-0 items-center gap-1 text-[11px]" style={{ color: 'var(--theater-accent)' }}>{label !== 'Ready' && <Dots className="text-current" />}{label}{who && /^w\d+$/.test(who) ? ` · Writer ${who.slice(1)}` : ''}</span>
      </div>
      {page?.shot ? (
        // eslint-disable-next-line @next/next/no-img-element -- a session-cookie picture from the API
        <img src={apiUrl(page.shot)} alt="" className="aspect-[16/10] w-full object-cover object-top" />
      ) : sketch.length ? (
        <PageSketch sketch={sketch} design={design} building={label !== 'Ready'} />
      ) : (
        <div className="build-shimmer aspect-[16/10] w-full bg-muted/40" />
      )}
      <figcaption className="sr-only">The {meta?.title ?? focus} page, {label.toLowerCase()}</figcaption>
    </figure>
  );
}

/** The end of the build, step by step: every page checked, the app generated, then started. */
export function LaunchSteps({ step, name }: { step: Frame['launch']; name: string }) {
  const order: Frame['launch'][] = ['checking', 'assembling', 'starting', 'ready'];
  const at = Math.max(0, order.indexOf(step));
  const steps = ['Every page checked against the data', 'Its API, screens and database generated', `${name} started with its demo data`];
  return (
    <ol className="pointer-events-auto w-[min(22rem,60vw)] space-y-2.5 rounded-xl border border-border-strong bg-background/90 p-4 shadow-[var(--shadow-md)] backdrop-blur-[6px]" aria-label="Launch">
      {steps.map((text, i) => {
        const done = i < at;
        const now = i === at && step !== 'joining';
        return (
          <li key={text} className={cn('studio-rise flex items-center gap-2.5 text-[0.875rem]', done ? 'text-foreground' : now ? 'text-foreground' : 'text-faint')} style={{ animationDelay: `${i * 90}ms` }}>
            <span className="grid size-5 shrink-0 place-items-center rounded-full border" style={{ borderColor: done || now ? 'var(--theater-accent)' : 'var(--border-strong)', background: done ? 'var(--theater-accent)' : 'transparent' }} aria-hidden>
              {done ? <Check className="size-3 text-white" /> : now ? <Dots className="text-[color:var(--theater-accent)]" /> : null}
            </span>
            {text}
          </li>
        );
      })}
    </ol>
  );
}

/** The agents' rail, as a button where there is no room for it (below the widest screens). */
export function AgentsButton({ working, onOpen }: { working: number; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className={cn(chip, 'border-border bg-background/85 text-foreground xl:hidden')}>
      <Users className="size-3.5" /> Agents{working ? <span className="studio-num text-[color:var(--theater-accent)]">{working}</span> : null}
    </button>
  );
}

export function StopButton({ onStop }: { onStop: () => void }) {
  return <button type="button" onClick={onStop} className={cn(chip, 'border-border bg-background/85 text-muted-foreground hover:border-danger/50 hover:text-danger')}><Square className="size-3" /> Stop</button>;
}
