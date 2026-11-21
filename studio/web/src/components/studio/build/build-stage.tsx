'use client';

/**
 * The Build page people watch: the approved look, every planned page filling in as the page writers write it
 * (drawn in the app's own colours and type, several at once), each one checked and — when the checker finds
 * something — fixed, then the app generated and started, in plain words. The agents at work and what the build
 * has spent show to everyone; the generator's phases and gates are for admins, in "Behind the scenes".
 */
import Link from 'next/link';
import { useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, ArrowUpRight, Check, ChevronDown, Loader2, RotateCcw } from 'lucide-react';
import type { DesignTokens, Sketch } from 'studio-shared';
import { AgentLanes } from '@/components/studio/agent-lanes';
import { Dots, Eyebrow, Meter, ago, duration } from '@/components/studio/primitives';
import { tokens, usd } from '@/components/studio/usage/usage-view';
import { CopyButton } from '@/components/studio/preview/copy';
import { apiUrl, useJobQa, useRequestChange, type JobQa } from '@/lib/studio/api';
import type { Job, Project } from '@/lib/mock/studio/schemas';
import { cn } from '@/lib/utils';
import { STAGES, progressOf, stageLine, type BuildPage, type BuildState } from './build-state';
import { PageSketch, useGoogleFonts } from './page-sketch';

const human = (s?: string) => (s ?? '').replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase());
const roleWords = (r?: string) => (r ? r.split('|').map((x) => human(x.replace(/^@/, '').toLowerCase())).join(', ') : '');

/* ---------- the check of every page, after Ready ---------- */

/**
 * Once the app is ready, Studio opens every page as each demo account and as a visitor, in the background, for
 * what a person would trip over. Problems are listed with one button that asks for them to be fixed (a change,
 * shown in the Preview); nothing is changed unless the person asks.
 */
export function PageCheck({ job, slug, titles }: { job: Job; slug: string; titles: Map<string, string> }) {
  const qa = useJobQa(job.id, job.status === 'PASSED', job.endedAt).data;
  if (!qa || qa.status === 'none') return null;
  return (
    <div className="space-y-2.5">
      {qa.status === 'running' && qa.step === 'journeys' ? (
        <p className="flex items-center gap-2 text-[0.8125rem] text-muted-foreground"><Dots className="text-primary" /> Playing the main journeys through the real screens…</p>
      ) : (
        <>
          <Journeys qa={qa} slug={slug} />
          <Pages qa={qa} slug={slug} titles={titles} />
        </>
      )}
    </div>
  );
}

/** A complex app's main journeys, played through its real screens after Ready: how many work, and the ones that don't. */
function Journeys({ qa, slug }: { qa: JobQa; slug: string }) {
  const fix = useRequestChange(slug);
  const j = qa.journeys;
  if (!j) return null;
  if (j.error || j.passed === undefined) return <p className="text-[0.8125rem] text-faint">The main journeys couldn’t be played this time.</p>;
  const total = (j.passed ?? 0) + (j.failed ?? 0);
  const failing = j.failing ?? [];
  if (!failing.length) {
    return (
      <p className="flex items-center gap-2 text-[0.8125rem] text-muted-foreground">
        <Check className="size-3.5 text-success" /> All {total} main journeys work through the real screens
      </p>
    );
  }
  const ask = `Studio played the app's main journeys through its real screens and ${failing.length === 1 ? 'one doesn’t' : `${failing.length} don’t`} work yet. Make ${failing.length === 1 ? 'it' : 'them'} work:\n${failing.slice(0, 12).map((f) => `- ${f}`).join('\n')}`;
  return (
    <div className="space-y-2.5 rounded-lg border border-warning/30 bg-warning-soft/40 p-3">
      <p className="flex items-center gap-2 text-[0.8125rem] font-medium text-foreground">
        <AlertTriangle className="size-3.5 text-warning" /> {j.passed} of {total} main journeys work through the real screens
      </p>
      <ul className="space-y-1 text-[0.8125rem] text-muted-foreground">
        {failing.slice(0, 5).map((f, i) => <li key={i} className="min-w-0 truncate">Doesn’t work on screen yet: <span className="text-foreground/85">{f}</span></li>)}
        {failing.length > 5 && <li className="text-faint">and {failing.length - 5} more</li>}
      </ul>
      {fix.isSuccess ? (
        <p className="text-[0.8125rem] text-muted-foreground">Fixing — follow it in the <Link href={`/p/${slug}/preview`} className="underline underline-offset-2">Preview</Link>.</p>
      ) : (
        <button type="button" onClick={() => fix.mutate(ask)} disabled={fix.isPending} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-strong px-3 text-[0.8125rem] hover:bg-muted disabled:opacity-50">
          {fix.isPending ? <Loader2 className="size-3.5 animate-spin" /> : null} Fix {failing.length === 1 ? 'it' : 'them'}
        </button>
      )}
    </div>
  );
}

/** Every page opened as each demo account and as a visitor. */
function Pages({ qa, slug, titles }: { qa: JobQa; slug: string; titles: Map<string, string> }) {
  const fix = useRequestChange(slug);
  if (qa.status === 'running') {
    return <p className="flex items-center gap-2 text-[0.8125rem] text-muted-foreground"><Dots className="text-primary" /> Opening every page as each person who uses it…</p>;
  }
  if (qa.status === 'failed') return <p className="text-[0.8125rem] text-faint">The check of every page couldn’t run this time.</p>;
  const errors = (qa.issues ?? []).filter((i) => i.level === 'error');
  const who = (w: string) => (w === 'anonymous' ? 'a visitor' : w);
  if (!errors.length) {
    return (
      <>
      <p className="flex items-center gap-2 text-[0.8125rem] text-muted-foreground">
        <Check className="size-3.5 text-success" /> Every page opened cleanly for everyone who uses it{qa.visits ? <span className="studio-num text-faint"> · {qa.visits} visits in {qa.seconds}s</span> : null}
      </p>
      </>
    );
  }
  const pages = [...new Set(errors.map((e) => e.page))];
  const ask = `Studio opened every page as each person who uses the app and found ${errors.length === 1 ? 'a problem' : 'these problems'}. Fix ${errors.length === 1 ? 'it' : 'them'}:\n${errors.slice(0, 12).map((e) => `- ${titles.get(e.page) ?? e.page} (as ${who(e.who)}): ${e.what}`).join('\n')}`;
  return (
    <div className="space-y-2.5 rounded-lg border border-warning/30 bg-warning-soft/40 p-3">
      <p className="flex items-center gap-2 text-[0.8125rem] font-medium text-foreground">
        <AlertTriangle className="size-3.5 text-warning" /> {errors.length} problem{errors.length === 1 ? '' : 's'} on {pages.length} page{pages.length === 1 ? '' : 's'}
      </p>
      <ul className="space-y-1 text-[0.8125rem] text-muted-foreground">
        {errors.slice(0, 5).map((e, i) => (
          <li key={i} className="min-w-0 truncate"><span className="text-foreground/85">{titles.get(e.page) ?? e.page}</span> · as {who(e.who)} · {e.what}</li>
        ))}
        {errors.length > 5 && <li className="text-faint">and {errors.length - 5} more</li>}
      </ul>
      {fix.isSuccess ? (
        <p className="text-[0.8125rem] text-muted-foreground">Fixing — follow it in the <Link href={`/p/${slug}/preview`} className="underline underline-offset-2">Preview</Link>.</p>
      ) : (
        <button type="button" onClick={() => fix.mutate(ask)} disabled={fix.isPending} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-strong px-3 text-[0.8125rem] hover:bg-muted disabled:opacity-50">
          {fix.isPending ? <Loader2 className="size-3.5 animate-spin" /> : null} Fix {errors.length === 1 ? 'it' : 'them'}
        </button>
      )}
    </div>
  );
}

/* ---------- pages the build simplified to keep going ---------- */

/**
 * A page (or an area's header and footer) that still failed after its fixers and a fresh rewrite: the build put a
 * simpler working version in its place instead of stopping. Each works, in the app's look, but is plainer than
 * designed; one button asks for it to be redesigned (a change, followed in the Preview).
 */
export function Simplified({ job, slug }: { job: Job; slug: string }) {
  const fix = useRequestChange(slug);
  const [asked, setAsked] = useState<string | null>(null);
  const list = job.simplified ?? [];
  if (!list.length) return null;
  const ask = (x: (typeof list)[number]) => x.kind === 'page'
    ? { prompt: `The build put a simpler working version of the "${x.title}" page in place, because its first design didn't pass the checks. Redesign it as the page it was meant to be, in the app's look.`, page: x.path ?? null }
    : { prompt: `The build gave the ${x.title} a plain working version, because its first design didn't pass the checks. Redesign them in the app's look, as its design direction says.`, page: null };
  return (
    <div className="space-y-2 rounded-lg border border-border bg-background/60 p-3">
      <p className="flex items-center gap-2 text-[0.8125rem] font-medium text-foreground">
        <AlertTriangle className="size-3.5 text-warning" /> {list.length === 1 ? 'One part of the app was' : `${list.length} parts of the app were`} simplified to keep the build going
      </p>
      <p className="text-[0.8125rem] text-muted-foreground">{list.length === 1 ? 'It works' : 'Each works'} in your app’s look, but is plainer than designed.</p>
      <ul className="space-y-1.5">
        {list.map((x) => {
          const key = `${x.kind}:${x.id}`;
          return (
            <li key={key} className="flex items-center justify-between gap-3 text-[0.8125rem]">
              <span className="min-w-0 truncate text-foreground/85">{x.title}{x.path ? <span className="studio-num text-faint"> · {x.path}</span> : null}</span>
              {asked === key && fix.isSuccess ? (
                <span className="shrink-0 text-muted-foreground">Redesigning — follow it in the <Link href={`/p/${slug}/preview`} className="underline underline-offset-2">Preview</Link></span>
              ) : (
                <button type="button" onClick={() => { setAsked(key); fix.mutate(ask(x)); }} disabled={fix.isPending} className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-border-strong px-2.5 hover:bg-muted disabled:opacity-50">
                  {fix.isPending && asked === key ? <Loader2 className="size-3.5 animate-spin" /> : null} Redesign it
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ---------- a build that stopped: why, and the two ways on ---------- */

/**
 * Why the build stopped — the reason it gave (a limit, your Stop, a restart, what it couldn't fix), never a guess —
 * and the two ways on: continue from where it stopped (what it wrote and checked is kept, with a fresh budget), or
 * build again from the start. A build that can't continue (a newer one came after it, the spec changed, nothing was
 * finished) says why and offers only the second.
 */
export function Stopped({ s, job, onRetry, onContinue, busy }: { s: BuildState; job: Job; onRetry: () => void; onContinue?: () => void; busy: boolean }) {
  const [open, setOpen] = useState(false);
  const stop = s.done?.stop;
  const resume = job.resume;
  const can = !!resume?.ok && !!onContinue;
  // builds from before stops were explained carry a guess in their summary ("stopped at its limits"): their stored
  // error is the fact, without that guess and the builder's progress lines
  const old = (job.error ?? s.error ?? '').replace(/^The builder stopped at its limits before the checks passed:\s*/, '').split(' · ').map((x) => x.trim()).filter((x) => x && !/streaming$|^cache /.test(x)).join(' · ');
  const found = /app:check found (\d+) problem/.exec(old)?.[1];
  const reason = stop ? s.done!.summary
    : job.status === 'CANCELLED' ? 'You stopped the build.'
    : found ? `The final check of the app found ${found} problem${found === '1' ? '' : 's'} the build didn’t fix by itself.`
    : 'The build stopped before your app was ready.';
  const detail = stop?.detail ?? old;
  return (
    <section className="studio-rise space-y-3 rounded-xl border border-danger/30 bg-danger-soft/40 px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl space-y-1.5">
          <p className="text-[0.9375rem] text-foreground/90">{reason}</p>
          {can ? (
            <p className="text-[0.8125rem] text-muted-foreground">
              {resume!.ready >= resume!.total
                ? `Continue from here keeps all ${resume!.total} pages it wrote and checked and finishes the app, with a new budget.`
                : `Continue from here keeps the ${resume!.ready} of ${resume!.total} pages it wrote and checked and writes only the rest, with a new budget.`} Build again starts over.
            </p>
          ) : resume?.why ? (
            <p className="text-[0.8125rem] text-muted-foreground">{resume.why}</p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {can && (
            <button type="button" onClick={onContinue} disabled={busy} className="inline-flex h-10 items-center gap-1.5 rounded-md bg-primary px-4 text-sm text-primary-foreground hover:bg-primary-bright disabled:opacity-50">
              <ArrowUpRight className="size-3.5" /> {busy ? 'Starting…' : 'Continue from here'}
            </button>
          )}
          <button
            type="button"
            onClick={onRetry}
            disabled={busy}
            className={cn('inline-flex h-10 items-center gap-1.5 rounded-md px-4 text-sm disabled:opacity-50', can ? 'border border-border-strong hover:bg-muted' : 'bg-primary text-primary-foreground hover:bg-primary-bright')}
          >
            <RotateCcw className="size-3.5" /> {busy && !can ? 'Starting…' : 'Build again'}
          </button>
        </div>
      </div>
      {detail ? (
        <div>
          <button type="button" onClick={() => setOpen((x) => !x)} className="inline-flex items-center gap-1 text-[0.8125rem] text-muted-foreground hover:text-foreground">
            <ChevronDown className={cn('size-3.5 transition-transform', open && 'rotate-180')} /> {open ? 'Hide the details' : 'What happened'}
          </button>
          {open ? <p className="mt-2 max-w-3xl whitespace-pre-wrap break-words font-mono text-[0.75rem] leading-relaxed text-muted-foreground">{detail}</p> : null}
        </div>
      ) : null}
    </section>
  );
}

/* ---------- the stage rail ---------- */

function StageRail({ s }: { s: BuildState }) {
  const at = STAGES.findIndex((x) => x.key === s.stage);
  return (
    <ol className="grid grid-cols-6 gap-2" aria-label="Build stages">
      {STAGES.map((x, i) => {
        const done = s.stage === 'ready' || (at > -1 && i < at);
        const now = i === at && s.stage !== 'ready';
        return (
          <li key={x.key} className="space-y-2">
            <div className={cn('h-1 rounded-full transition-colors duration-700', done ? 'bg-foreground/70' : now ? 'bg-primary' : 'bg-border')} />
            <div className={cn('flex items-center gap-1.5 text-meta', done ? 'text-foreground' : now ? 'text-foreground' : 'text-faint')}>
              {done ? <Check className="size-3 text-success" /> : now ? <span className="size-1.5 rounded-full bg-primary motion-safe:animate-pulse" /> : null}
              {x.label}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/* ---------- a page, framed like a browser ---------- */

export function BrowserFrame({ url, children, live }: { url: string; children: ReactNode; live?: boolean }) {
  return (
    <div className="overflow-hidden rounded-xl border border-border-strong bg-card shadow-[var(--shadow-md)]">
      <div className="flex items-center gap-3 border-b border-border px-3.5 py-2.5">
        <span className="flex gap-1.5" aria-hidden>{['#ec6a5e', '#f4bf4f', '#61c554'].map((c) => <span key={c} className="size-2.5 rounded-full" style={{ background: c }} />)}</span>
        <span className="studio-num min-w-0 flex-1 truncate rounded-md bg-muted px-3 py-1 text-[0.75rem] text-muted-foreground">{url}</span>
        {live && <span className="rounded-full bg-success-soft px-2 py-0.5 text-[0.6875rem] text-success">Live</span>}
      </div>
      {children}
    </div>
  );
}

export function PagePicture({ page, design, building }: { page: BuildPage; design: DesignTokens | null; building: boolean }) {
  if (page.shot) {
    // eslint-disable-next-line @next/next/no-img-element -- a session-cookie picture from the API
    return <img src={apiUrl(page.shot)} alt={`The ${page.title} page`} className="aspect-[16/10] w-full object-cover object-top" />;
  }
  return <PageSketch sketch={page.sketch} design={design} building={building} />;
}

/** Where a planned page is, as a badge on its card. */
export function PageBadge({ page, writer }: { page: BuildPage; writer?: string }) {
  // on a solid card, so the badge reads over any sketch beneath it
  const tag = (cls: string, text: ReactNode) => <span className="absolute top-1.5 right-1.5 rounded-full bg-card shadow-[var(--shadow-sm)]"><span className={cn('flex items-center gap-1 rounded-full px-1.5 py-px text-[0.625rem]', cls)}>{text}</span></span>;
  switch (page.state) {
    case 'planned': return writer ? tag('bg-primary/10 text-primary', <><Dots className="text-primary" /> Writing</>) : tag('bg-muted text-faint', 'Planned');
    case 'writing': return tag('bg-primary/10 text-primary', <><Dots className="text-primary" /> Writing</>);
    case 'checking': return tag('bg-muted text-muted-foreground', 'Checking');
    case 'fixing': return tag('bg-warning-soft text-warning', <>Fixing{page.errors ? ` ${page.errors}` : ''} · {page.by === 'Opus' ? 'Opus' : 'Sonnet'}</>);
    case 'failed': return tag('bg-danger/10 text-danger', 'Needs work');
    // a simpler working version the build put in place to keep going (listed with "Redesign it" once it is Ready)
    case 'ready': return page.by === 'fallback' ? tag('bg-warning-soft text-warning', 'Simplified') : tag('bg-success-soft text-success', <><Check className="size-2.5" /> Ready</>);
    default: return null;
  }
}

/* ---------- the look ---------- */

const SWATCHES: [string, string][] = [['background', 'Canvas'], ['card', 'Card'], ['primary', 'Accent'], ['foreground', 'Ink'], ['muted', 'Muted'], ['border', 'Lines']];

function LookPanel({ design, direction, source, shared }: { design: DesignTokens | null; direction: string | null; source: string | null; shared: string | null }) {
  useGoogleFonts([design?.fonts.headingFamily, design?.fonts.bodyFamily]);
  return (
    <section aria-labelledby="look-h" className="space-y-4">
      <Eyebrow><span id="look-h">The look</span></Eyebrow>
      {source && (
        <dl className="space-y-1.5 text-meta">
          <div><dt className="text-[0.6875rem] text-faint">Design</dt><dd className="text-foreground">{source}</dd></div>
          <div><dt className="text-[0.6875rem] text-faint">Shared library</dt><dd className="text-muted-foreground">{shared ?? 'Decided when the build finishes.'}</dd></div>
        </dl>
      )}
      {!design ? (
        <div className="space-y-3">
          <div className="flex gap-2">{[0, 1, 2, 3, 4].map((i) => <span key={i} className="size-9 rounded-md bg-muted motion-safe:animate-pulse" style={{ animationDelay: `${i * 120}ms` }} />)}</div>
          <p className="text-meta text-muted-foreground">Choosing colours, type and shape…</p>
          {direction && (
            <ul className="flex flex-wrap gap-1.5" aria-label="Design direction">
              {direction.split(' · ').map((d) => <li key={d} className="rounded-full border border-border px-2 py-0.5 text-[0.6875rem] text-muted-foreground">{d}</li>)}
            </ul>
          )}
        </div>
      ) : (
        <div className="studio-rise space-y-5">
          <div className="grid grid-cols-6 gap-2">
            {SWATCHES.filter(([k]) => design.colors[k]).map(([k, label]) => (
              <div key={k} className="space-y-1.5 text-center">
                <span className="block aspect-square rounded-md border border-border" style={{ background: design.colors[k] }} title={design.colors[k]} />
                <span className="block truncate text-[0.625rem] text-faint">{label}</span>
              </div>
            ))}
          </div>
          {design.dark && (
            <div className="flex items-center gap-1.5">
              <span className="text-[0.6875rem] text-faint">Dark</span>
              {SWATCHES.filter(([k]) => design.dark?.[k]).map(([k]) => <span key={k} className="size-4 rounded-[4px] border border-border" style={{ background: design.dark![k] }} />)}
            </div>
          )}
          <div className="space-y-2 rounded-lg border border-border bg-card p-4" style={{ background: design.colors.background, color: design.colors.foreground }}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-[2.75rem] leading-none" style={{ fontFamily: design.fonts.headingFamily ? `"${design.fonts.headingFamily}"` : undefined }}>Aa</span>
              <span className="truncate text-[0.6875rem] opacity-60">{design.fonts.headingFamily ?? design.fonts.heading}</span>
            </div>
            <p className="text-[0.875rem] leading-snug" style={{ fontFamily: design.fonts.bodyFamily ? `"${design.fonts.bodyFamily}"` : undefined }}>
              Every page in its own voice. <span className="opacity-60">— {design.fonts.bodyFamily ?? design.fonts.body}</span>
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 text-[0.6875rem] text-muted-foreground">
            {design.corners && <span className="rounded-full border border-border px-2 py-0.5">{design.corners} corners</span>}
            {design.density && <span className="rounded-full border border-border px-2 py-0.5">{design.density}</span>}
            {direction && <span className="rounded-full border border-border px-2 py-0.5">{direction.split(' · ')[0]}</span>}
          </div>
        </div>
      )}
    </section>
  );
}

/* ---------- activity ---------- */

function Activity({ s }: { s: BuildState }) {
  const items = [...s.feed].reverse().slice(0, 8);
  const now = !s.done && s.activity;
  return (
    <section aria-labelledby="act-h" className="space-y-3">
      <Eyebrow><span id="act-h">Activity</span></Eyebrow>
      <ol className="space-y-2.5">
        {now && (
          <li key={`now-${s.activitySince}`} className="studio-rise flex items-start gap-2.5 text-[0.875rem] leading-snug">
            <Loader2 className="mt-0.5 size-3.5 shrink-0 text-primary motion-safe:animate-spin" aria-hidden />
            <span className="min-w-0 flex-1">{s.activity}</span>
            <span className="studio-num shrink-0 text-[0.6875rem] text-faint">{duration(new Date(s.activitySince).toISOString(), null)}</span>
          </li>
        )}
        {items.map((f, i) => {
          const lead = i === 0 && !now;
          return (
            <li key={`${f.text}-${f.at}`} className={cn('studio-rise flex items-start gap-2.5 text-[0.875rem] leading-snug', !lead && 'text-muted-foreground')}>
              <span className={cn('mt-1.5 size-1.5 shrink-0 rounded-full', f.tone === 'ok' ? 'bg-success' : f.tone === 'bad' ? 'bg-danger' : lead && !s.done ? 'bg-primary' : 'bg-border-strong')} />
              <span className="min-w-0 flex-1">{f.text}</span>
              <span className="shrink-0 text-[0.6875rem] text-faint">{ago(new Date(f.at).toISOString())}</span>
            </li>
          );
        })}
        {!items.length && !now && <li className="text-meta text-muted-foreground">Starting in a moment…</li>}
      </ol>
    </section>
  );
}

/** A page in the app's look, drawn while the real pages are still to come: its name, words, buttons, cards. */
const styleTile = (name: string): Sketch[] => [
  { k: 'section', c: [{ k: 'text', n: 1 }, { k: 'heading', level: 1, t: name }, { k: 'text', n: 2 }, { k: 'row', c: [{ k: 'button', t: 'Get started', tone: 'primary' }, { k: 'button', t: 'Learn more' }] }] },
  { k: 'grid', n: 3, c: [{ k: 'section', n: 3, tone: 'muted' }, { k: 'section', n: 3, tone: 'muted' }, { k: 'section', n: 3, tone: 'muted' }] },
];

/* ---------- ready ---------- */

/**
 * The app is ready: its home page as it was photographed, how to open it, the demo sign-ins, the pages the build
 * simplified, and the check of every page — on the Build page, and at the top of a one-run Build.
 */
export function ReadyCard({ s, job, project, slug }: { s: BuildState; job: Job; project?: Project; slug: string }) {
  // the home page's picture, once it is this build's (an older one is still there on a rebuild)
  const thumbAt = Number(/[?&]v=(\d+)/.exec(project?.thumb ?? '')?.[1] ?? 0);
  const fresh = !!project?.thumb && !!job.startedAt && thumbAt > Date.parse(job.startedAt);
  const webUrl = project?.preview?.webUrl ?? (job.webPort ? `http://localhost:${job.webPort}` : null);
  const host = (webUrl ?? 'your-app').replace(/^https?:\/\//, '');
  const home = s.pages.find((p) => p.shot && (p.path === '/' || p.path === '')) ?? s.pages.find((p) => p.shot);
  const homePage = s.pages.find((p) => p.path === '/') ?? s.pages[0];
  return (
    <section className="studio-rise grid gap-6 rounded-xl border border-success/30 bg-success-soft/40 p-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-center">
      {home?.shot ? (
        <BrowserFrame url={`${host}${home.path ?? '/'}`} live>
          {/* eslint-disable-next-line @next/next/no-img-element -- a session-cookie picture from the API */}
          <img src={apiUrl(home.shot)} alt={`${project?.name ?? 'The app'}'s home page`} className="aspect-[16/10] w-full object-cover object-top" />
        </BrowserFrame>
      ) : fresh && project?.thumb ? (
        <BrowserFrame url={`${host}/`} live>
          {/* eslint-disable-next-line @next/next/no-img-element -- a session-cookie picture from the API */}
          <img src={apiUrl(project.thumb)} alt={`${project.name}'s home page`} className="aspect-[16/10] w-full object-cover object-top" />
        </BrowserFrame>
      ) : homePage ? (
        <BrowserFrame url={`${host}${homePage.path ?? '/'}`}><PageSketch sketch={homePage.sketch} design={s.design} /></BrowserFrame>
      ) : null}
      <ReadyBody s={s} job={job} project={project} slug={slug} />
    </section>
  );
}

/**
 * The words beside a ready app's picture: the summary, how to open it, the demo sign-ins, what the build simplified,
 * and the check of every page. `extra` sits under the two buttons (the theater adds "Watch the build" there).
 */
export function ReadyBody({ s, job, project, slug, extra }: { s: BuildState; job: Job; project?: Project; slug: string; extra?: ReactNode }) {
  const webUrl = project?.preview?.webUrl ?? (job.webPort ? `http://localhost:${job.webPort}` : null);
  return (
    <div className="space-y-4">
      <p className="text-[1rem] leading-relaxed text-foreground/85">{s.done?.summary}</p>
      <div className="flex flex-wrap gap-3">
        {webUrl && <a href={webUrl} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-1.5 rounded-md bg-primary px-4 text-sm text-primary-foreground hover:bg-primary-bright">Open your app <ArrowUpRight className="size-3.5" /></a>}
        <Link href={`/p/${slug}/preview`} className="inline-flex h-10 items-center gap-1.5 rounded-md border border-border-strong px-4 text-sm hover:bg-muted">Preview in Studio</Link>
        {extra}
      </div>
      {!!project?.preview?.logins.length && (
        <ul className="divide-y divide-border border-y border-border">
          {project.preview.logins.slice(0, 4).map((l) => (
            <li key={l.email} className="flex items-center justify-between gap-3 py-2 text-[0.8125rem]">
              <span className="min-w-0 truncate"><span className="text-muted-foreground">{l.label}</span> · <span className="studio-num">{l.email}</span></span>
              <span className="flex shrink-0 items-center gap-1"><span className="studio-num text-muted-foreground">{l.password}</span><CopyButton value={l.email} label={`Copy ${l.email}`} /></span>
            </li>
          ))}
        </ul>
      )}
      <Simplified job={job} slug={slug} />
      <PageCheck job={job} slug={slug} titles={new Map(s.pages.map((p) => [p.id, p.title]))} />
    </div>
  );
}

/* ---------- the stage ---------- */

/** What a page writer is writing right now (live-only): the page's sketch so far, by page id. */
export type PageDrafts = Record<string, { sketch: Sketch[]; writer: string }>;

export function BuildStage({
  s, job, project, slug, admin, behind, onRetry, onContinue, retrying, cancel, drafts = {},
}: {
  s: BuildState; job: Job; project?: Project; slug: string; admin: boolean; behind: ReactNode;
  onRetry: () => void; onContinue?: () => void; retrying: boolean; cancel?: ReactNode; drafts?: PageDrafts;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  // a page still being written shows what its writer has so far
  const draftOf = (p: BuildPage) => (!s.done && drafts[p.id]?.sketch.length && (p.state === 'planned' || p.state === 'writing') ? drafts[p.id] : undefined);
  const withDraft = (p: BuildPage): BuildPage => { const d = draftOf(p); return d ? { ...p, sketch: d.sketch } : p; };
  const writing = s.pages.filter((p) => !!draftOf(p) || p.state === 'writing');
  const shownPage = s.pages.find((p) => p.id === picked) ?? writing[writing.length - 1] ?? s.pages.find((p) => p.id === s.current) ?? s.pages[s.pages.length - 1] ?? null;
  const shown = shownPage ? withDraft(shownPage) : null;
  const shownWriting = !!shown && !s.done && (shown.state === 'writing' || !!draftOf(shown) || (!shown.state && shown.id === s.current && s.stage === 'pages'));
  const totalTokens = s.usage?.tokens ? s.usage.tokens.input + s.usage.tokens.output + s.usage.tokens.cacheRead + s.usage.tokens.cacheWrite : 0;
  const live = !s.done;
  const webUrl = project?.preview?.webUrl ?? (job.webPort ? `http://localhost:${job.webPort}` : null);
  const host = (webUrl ?? 'your-app').replace(/^https?:\/\//, '');
  const latest = Math.max(0, ...s.pages.map((p) => p.changed));
  const groups = useMemo(() => {
    const out = new Map<string, BuildPage[]>();
    for (const p of s.pages) out.set(p.surface ?? 'app', [...(out.get(p.surface ?? 'app') ?? []), p]);
    return [...out];
  }, [s.pages]);
  const [open, setOpen] = useState(false);

  return (
    <div className="space-y-8">
      <header className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1.5">
            <Eyebrow>Build #{job.number}</Eyebrow>
            <h2 className="studio-display text-[2rem] leading-tight">
              {s.stage === 'ready' ? `${project?.name ?? 'Your app'} is ready` : s.stage === 'stopped' ? 'The build stopped' : `Building ${project?.name ?? 'your app'}`}
            </h2>
            <p className="flex items-center gap-2.5 text-[0.9375rem] text-muted-foreground" role="status">
              {live && <Dots className="text-primary" />}
              <span>{live && s.activity ? s.activity : stageLine(s)}</span>
            </p>
          </div>
          <div className="flex items-center gap-3">
            {s.usage && (
              <span className="studio-num text-meta text-muted-foreground" title={`API-equivalent cost of this build${totalTokens ? ` · ${totalTokens.toLocaleString('en')} tokens` : ''}`}>
                {usd(s.usage.costUsd)}{totalTokens ? <span className="text-faint"> · {tokens(totalTokens)} tokens</span> : null}
              </span>
            )}
            <span className="studio-num text-meta text-muted-foreground">{duration(job.startedAt, s.done ? job.endedAt : null)}</span>
            {cancel}
          </div>
        </div>
        <Meter value={progressOf(s)} tone={s.stage === 'stopped' ? 'bad' : s.stage === 'ready' ? 'ok' : 'accent'} label="Build progress" />
        <StageRail s={s} />
        {!!s.agents.length && (
          <AgentLanes
            lanes={s.agents.map((a) => ({ key: a.id, label: a.label, who: a.model, state: s.done && a.state === 'working' ? 'done' : a.state, text: a.text }))}
            live={!s.done}
            label="The agents building the app"
            className="xl:grid-cols-4"
          />
        )}
      </header>

      {s.stage === 'ready' && <ReadyCard s={s} job={job} project={project} slug={slug} />}

      {s.stage === 'stopped' && <Stopped s={s} job={job} onRetry={onRetry} onContinue={onContinue} busy={retrying} />}

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_19rem] xl:gap-10">
        <div className="min-w-0 space-y-8">
          {s.stage !== 'ready' && (
            <section aria-label="Now building" className="space-y-3">
              {shown ? (
                <>
                  <BrowserFrame url={`${host}${shown.path ?? ''}`} live={!!shown.shot}>
                    <PagePicture page={shown} design={s.design} building={shownWriting} />
                  </BrowserFrame>
                  <p className="text-meta text-muted-foreground">
                    {shownWriting
                      ? <>AI is designing the <span className="text-foreground">{shown.title}</span> page{shown.roles ? <> · for {roleWords(shown.roles)}</> : null}</>
                      : <><span className="text-foreground">{shown.title}</span>{shown.path ? <> · <span className="studio-num">{shown.path}</span></> : null}{shown.roles ? <> · {roleWords(shown.roles)}</> : null}</>}
                  </p>
                </>
              ) : s.design ? (
                <>
                  <BrowserFrame url={host}>
                    <PageSketch sketch={styleTile(project?.name ?? 'Your app')} design={s.design} building />
                  </BrowserFrame>
                  <p className="text-meta text-muted-foreground">The look is set — <span className="text-foreground">designing the pages</span> next</p>
                </>
              ) : (
                <BrowserFrame url={host}>
                  <div className="relative grid aspect-[16/10] place-items-center bg-muted/40">
                    <div className="build-shimmer absolute inset-0" aria-hidden />
                    <p className="flex items-center gap-2.5 text-sm text-muted-foreground"><Dots className="text-primary" /> {s.started ? `Choosing the look for ${project?.name ?? 'your app'}…` : 'Starting in a moment…'}</p>
                  </div>
                </BrowserFrame>
              )}
            </section>
          )}

          {live && groups.length === 0 && !!s.plan?.screens.length && (
            <section aria-labelledby="plan-h" className="space-y-4">
              <div className="flex items-baseline justify-between">
                <h3 id="plan-h" className="studio-display text-[1.25rem]">Pages</h3>
                <span className="studio-num text-meta text-muted-foreground">{s.plan.screens.length} screens from your brief</span>
              </div>
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {s.plan.screens.map((sc, i) => (
                  <li key={`${sc.title}-${i}`} className="overflow-hidden rounded-lg border border-dashed border-border-strong bg-card">
                    <div className="relative aspect-[16/10] border-b border-dashed border-border bg-muted/30" aria-hidden>
                      <div className="build-shimmer absolute inset-0" style={{ animationDelay: `${(i % 6) * 300}ms` }} />
                    </div>
                    <div className="space-y-0.5 px-2.5 py-2">
                      <div className="truncate text-[0.8125rem] text-foreground/80">{sc.title}</div>
                      <div className="truncate text-[0.6875rem] text-faint">{sc.roles ?? 'Everyone'}</div>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {groups.length > 0 && (
            <section aria-labelledby="pages-h" className="space-y-5">
              <div className="flex items-baseline justify-between">
                <h3 id="pages-h" className="studio-display text-[1.25rem]">Pages</h3>
                <span className="studio-num text-meta text-muted-foreground">
                  {s.pages.some((p) => p.state)
                    ? `${s.pages.filter((p) => p.state === 'ready').length} of ${s.pages.length} ready${writing.length ? ` · ${writing.length} being written` : ''}${s.pages.some((p) => p.state === 'fixing') ? ` · ${s.pages.filter((p) => p.state === 'fixing').length} being fixed` : ''}`
                    : `${s.pages.length} built${s.pages.some((p) => p.shot) ? ` · ${s.pages.filter((p) => p.shot).length} photographed live` : ''}`}
                </span>
              </div>
              {groups.map(([surface, pages]) => (
                <div key={surface} className="space-y-2.5">
                  <Eyebrow>{human(surface)} <span className="text-faint">· {pages.length}</span></Eyebrow>
                  <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                    {pages.map((p) => (
                      <li key={p.id}>
                        <button
                          type="button"
                          onClick={() => setPicked(p.id)}
                          className={cn(
                            'spec-node-in group w-full overflow-hidden rounded-lg border bg-card text-left transition-[border-color,box-shadow,opacity] hover:border-foreground/40',
                            shown?.id === p.id ? 'border-primary ring-2 ring-primary/25' : p.state === 'fixing' ? 'border-warning/50' : 'border-border',
                            p.state === 'planned' && !draftOf(p) && 'border-dashed opacity-70',
                            live && latest - p.changed < 2500 && 'spec-pulse',
                          )}
                        >
                          <div className="relative border-b border-border">
                            <PagePicture page={withDraft(p)} design={s.design} building={live && (p.state === 'planned' || p.state === 'writing' || p.state === 'fixing')} />
                            <PageBadge page={p} writer={drafts[p.id]?.writer} />
                          </div>
                          <div className="space-y-0.5 px-2.5 py-2">
                            <div className="truncate text-[0.8125rem] text-foreground">{p.title}</div>
                            <div className="studio-num truncate text-[0.6875rem] text-faint">{p.path ?? ''}{p.roles ? ` · ${roleWords(p.roles)}` : ''}</div>
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          )}
        </div>

        <aside className="space-y-8 xl:sticky xl:top-24 xl:self-start">
          <LookPanel design={s.design} direction={s.direction} source={s.source} shared={s.shared} />
          <Activity s={s} />
        </aside>
      </div>

      {admin && (
        <section className="rounded-xl border border-border">
          <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left">
            <span className="text-sm text-foreground">Behind the scenes <span className="text-meta text-muted-foreground">· phases, checks, Claude’s notes, usage — admins only</span></span>
            <ChevronDown className={cn('size-4 text-muted-foreground transition-transform', open && 'rotate-180')} />
          </button>
          {open && <div className="border-t border-border px-5 py-6">{behind}</div>}
        </section>
      )}
    </div>
  );
}
