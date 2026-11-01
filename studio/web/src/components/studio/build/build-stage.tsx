'use client';

/**
 * The Build page people watch: the look being chosen, each page appearing as the AI builds it (drawn in
 * the app's own colours and type), then the app assembled, started and toured — in plain words. The
 * generator's phases, gates and costs are for admins, in "Behind the scenes".
 */
import Link from 'next/link';
import { useMemo, useState, type ReactNode } from 'react';
import { ArrowUpRight, Check, ChevronDown, Loader2, RotateCcw } from 'lucide-react';
import type { DesignTokens, Sketch } from 'studio-shared';
import { Dots, Eyebrow, Meter, ago, duration } from '@/components/studio/primitives';
import { CopyButton } from '@/components/studio/preview/copy';
import { apiUrl } from '@/lib/studio/api';
import type { Job, Project } from '@/lib/mock/studio/schemas';
import { cn } from '@/lib/utils';
import { STAGES, progressOf, stageLine, type BuildPage, type BuildState } from './build-state';
import { PageSketch, useGoogleFonts } from './page-sketch';

const human = (s?: string) => (s ?? '').replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase());
const roleWords = (r?: string) => (r ? r.split('|').map((x) => human(x.replace(/^@/, '').toLowerCase())).join(', ') : '');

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

function BrowserFrame({ url, children, live }: { url: string; children: ReactNode; live?: boolean }) {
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

function PagePicture({ page, design, building }: { page: BuildPage; design: DesignTokens | null; building: boolean }) {
  if (page.shot) {
    // eslint-disable-next-line @next/next/no-img-element -- a session-cookie picture from the API
    return <img src={apiUrl(page.shot)} alt={`The ${page.title} page`} className="aspect-[16/10] w-full object-cover object-top" />;
  }
  return <PageSketch sketch={page.sketch} design={design} building={building} />;
}

/* ---------- the look ---------- */

const SWATCHES: [string, string][] = [['background', 'Canvas'], ['card', 'Card'], ['primary', 'Accent'], ['foreground', 'Ink'], ['muted', 'Muted'], ['border', 'Lines']];

function LookPanel({ design, direction }: { design: DesignTokens | null; direction: string | null }) {
  useGoogleFonts([design?.fonts.headingFamily, design?.fonts.bodyFamily]);
  return (
    <section aria-labelledby="look-h" className="space-y-4">
      <Eyebrow><span id="look-h">The look</span></Eyebrow>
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

/* ---------- the stage ---------- */

export function BuildStage({
  s, job, project, slug, admin, behind, onRetry, retrying, cancel,
}: {
  s: BuildState; job: Job; project?: Project; slug: string; admin: boolean; behind: ReactNode;
  onRetry: () => void; retrying: boolean; cancel?: ReactNode;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const shown = s.pages.find((p) => p.id === picked) ?? s.pages.find((p) => p.id === s.current) ?? s.pages[s.pages.length - 1] ?? null;
  const live = !s.done;
  const webUrl = project?.preview?.webUrl ?? (job.webPort ? `http://localhost:${job.webPort}` : null);
  const host = (webUrl ?? 'your-app').replace(/^https?:\/\//, '');
  const latest = Math.max(0, ...s.pages.map((p) => p.changed));
  const groups = useMemo(() => {
    const out = new Map<string, BuildPage[]>();
    for (const p of s.pages) out.set(p.surface ?? 'app', [...(out.get(p.surface ?? 'app') ?? []), p]);
    return [...out];
  }, [s.pages]);
  const home = s.pages.find((p) => p.shot && (p.path === '/' || p.path === '')) ?? s.pages.find((p) => p.shot);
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
            <span className="studio-num text-meta text-muted-foreground">{duration(job.startedAt, s.done ? job.endedAt : null)}</span>
            {cancel}
          </div>
        </div>
        <Meter value={progressOf(s)} tone={s.stage === 'stopped' ? 'bad' : s.stage === 'ready' ? 'ok' : 'accent'} label="Build progress" />
        <StageRail s={s} />
      </header>

      {s.stage === 'ready' && (
        <section className="studio-rise grid gap-6 rounded-xl border border-success/30 bg-success-soft/40 p-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-center">
          {home?.shot ? (
            <BrowserFrame url={`${host}${home.path ?? '/'}`} live>
              {/* eslint-disable-next-line @next/next/no-img-element -- a session-cookie picture from the API */}
              <img src={apiUrl(home.shot)} alt={`${project?.name ?? 'The app'}'s home page`} className="aspect-[16/10] w-full object-cover object-top" />
            </BrowserFrame>
          ) : shown ? (
            <BrowserFrame url={`${host}${shown.path ?? '/'}`}><PageSketch sketch={shown.sketch} design={s.design} /></BrowserFrame>
          ) : null}
          <div className="space-y-4">
            <p className="text-[1rem] leading-relaxed text-foreground/85">{s.done?.summary}</p>
            <div className="flex flex-wrap gap-3">
              {webUrl && <a href={webUrl} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-1.5 rounded-md bg-primary px-4 text-sm text-primary-foreground hover:bg-primary-bright">Open your app <ArrowUpRight className="size-3.5" /></a>}
              <Link href={`/p/${slug}/preview`} className="inline-flex h-10 items-center gap-1.5 rounded-md border border-border-strong px-4 text-sm hover:bg-muted">Preview in Studio</Link>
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
          </div>
        </section>
      )}

      {s.stage === 'stopped' && (
        <section className="studio-rise flex flex-wrap items-center justify-between gap-4 rounded-xl border border-danger/30 bg-danger-soft/40 px-5 py-4">
          <p className="max-w-2xl text-[0.9375rem] text-foreground/85">
            {job.status === 'CANCELLED' ? 'The build was cancelled. Nothing is lost — the approved spec is ready to build again.' : 'The build stopped before your app was ready. Building again usually gets it through; the approved spec stays as it is.'}
          </p>
          <button type="button" onClick={onRetry} disabled={retrying} className="inline-flex h-10 items-center gap-1.5 rounded-md bg-primary px-4 text-sm text-primary-foreground hover:bg-primary-bright disabled:opacity-50">
            <RotateCcw className="size-3.5" /> {retrying ? 'Starting…' : 'Build again'}
          </button>
        </section>
      )}

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_19rem] xl:gap-10">
        <div className="min-w-0 space-y-8">
          {s.stage !== 'ready' && (
            <section aria-label="Now building" className="space-y-3">
              {shown ? (
                <>
                  <BrowserFrame url={`${host}${shown.path ?? ''}`} live={!!shown.shot}>
                    <PagePicture page={shown} design={s.design} building={live && shown.id === s.current && s.stage === 'pages'} />
                  </BrowserFrame>
                  <p className="text-meta text-muted-foreground">
                    {live && shown.id === s.current && s.stage === 'pages'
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
                <span className="studio-num text-meta text-muted-foreground">{s.pages.length} built{s.pages.some((p) => p.shot) ? ` · ${s.pages.filter((p) => p.shot).length} photographed live` : ''}</span>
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
                            'spec-node-in group w-full overflow-hidden rounded-lg border bg-card text-left transition-[border-color,box-shadow] hover:border-foreground/40',
                            shown?.id === p.id ? 'border-primary ring-2 ring-primary/25' : 'border-border',
                            live && latest - p.changed < 2500 && 'spec-pulse',
                          )}
                        >
                          <div className="relative border-b border-border">
                            <PagePicture page={p} design={s.design} building={false} />
                            {p.shot && <span className="absolute top-1.5 right-1.5 rounded-full bg-success-soft px-1.5 py-px text-[0.625rem] text-success">Live</span>}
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
          <LookPanel design={s.design} direction={s.direction} />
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
