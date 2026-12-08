'use client';

/**
 * A website started from a URL: the first tab, where Studio reads the site. The agent stands on one hairline and the
 * pages it visits hang from it as they are read; what it finds gathers below, and the brief fills in beside. When
 * it finishes the next step is the Brief; when it can't finish, this page says why and what to do instead.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, MessageSquare, RotateCcw, Square } from 'lucide-react';
import { toast } from 'sonner';
import { siteCoverage, type SiteDimensionKey } from 'studio-shared';
import { Checkbox } from '@/components/ui/checkbox';
import { AgentLanes } from '@/components/studio/agent-lanes';
import { AgentAvatar } from '@/components/studio/avatar/agent-avatar';
import { Dots, Ghost, duration, money } from '@/components/studio/primitives';
import { useJobStream } from '@/components/studio/workspace/use-job-stream';
import type { SiteAssetView } from '@/lib/mock/studio/site/schemas';
import { credentials, keys, siteKeys, srcUrl, useExploreAgain, useJob, useJobAction, useProject, useSite, useSiteBrief, useSwitchToInterview } from '@/lib/studio/api';
import { cn } from '@/lib/utils';
import { AssetImage, AttachButton } from './assets';
import { describeExplore, exploreActivity, type ExploreView, type FoundItem, type VisitedPage } from '@/lib/studio/explore-state';
import { SiteBriefOutline, siteDimensionOfPath } from './outline';

const hostOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; } };
const who = (model: string) => (model.includes('opus') ? 'Opus' : model.includes('haiku') ? 'Haiku' : 'Sonnet');
const FLASH_FRESH_MS = 4000;

/** Explore the site again: a new address or prompt. It replaces what came from the site, so it says so first. */
export function ExploreAgain({ slug, url, request, onCancel, onDone, submitLabel = 'Explore again', replaces = true }: { slug: string; url: string; request: string; onCancel?: () => void; onDone?: () => void; submitLabel?: string; replaces?: boolean }) {
  const again = useExploreAgain(slug);
  const [u, setU] = useState(url);
  const [r, setR] = useState(request);
  const [error, setError] = useState<string | null>(null);
  const [permission, setPermission] = useState(false);
  // the person's word covers one site: another site asks for it again
  const otherSite = hostOf(u.trim().includes('://') ? u.trim() : `https://${u.trim()}`) !== hostOf(url);
  const submit = () => {
    setError(null);
    again.mutate({ url: u.trim(), request: r.trim(), ...(otherSite ? { permission } : {}) }, { onSuccess: () => onDone?.(), onError: (e) => setError(e.message) });
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="studio-rise max-w-2xl space-y-3 rounded-lg border border-border bg-card p-4">
      <label className="block space-y-1">
        <span className="text-sm text-foreground">Address</span>
        <input value={u} onChange={(e) => { setU(e.target.value); setError(null); }} inputMode="url" spellCheck={false} aria-invalid={!!error} className="studio-num block h-9 w-full rounded-md border border-border-strong bg-background px-3 text-sm focus:border-foreground/50 focus:outline-none" />
      </label>
      <label className="block space-y-1">
        <span className="text-sm text-foreground">What should stay, and what should change?</span>
        <textarea rows={2} value={r} onChange={(e) => setR(e.target.value)} className="block w-full resize-none rounded-md border border-border-strong bg-background px-3 py-2 text-sm leading-relaxed focus:border-foreground/50 focus:outline-none" />
      </label>
      {otherSite && (
        <label className="flex cursor-pointer items-start gap-2.5 text-sm leading-snug text-foreground">
          <Checkbox checked={permission} onCheckedChange={(v) => setPermission(v === true)} className="mt-0.5" />
          <span>I own this site or have permission to use its logo, photos and words.</span>
        </label>
      )}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {replaces && <p className="text-meta text-muted-foreground">This replaces everything that came from the site. Images you added yourself stay, and the current brief stays in the version list.</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" disabled={again.isPending || !u.trim() || (otherSite && !permission)} className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-sm text-primary-foreground hover:bg-primary-bright disabled:opacity-40"><RotateCcw className="size-3.5" /> {again.isPending ? 'Starting…' : submitLabel}</button>
        {onCancel && <button type="button" onClick={onCancel} className="h-9 rounded-md px-3 text-sm text-muted-foreground hover:bg-muted hover:text-foreground">Cancel</button>}
      </div>
    </form>
  );
}

/** One page, hanging from the line. */
function PageCard({ p }: { p: VisitedPage }) {
  const off = p.state === 'skipped' || p.state === 'failed';
  const busy = p.state === 'visiting';
  return (
    <li className="studio-rise w-40 shrink-0 sm:w-48">
      <span className={cn('mx-auto block h-3.5 w-px', busy ? 'bg-primary' : 'bg-border-strong')} aria-hidden />
      <div className={cn('overflow-hidden rounded-md border bg-card', busy ? 'border-primary/60' : off ? 'border-dashed border-border-strong bg-transparent' : 'border-border')}>
        <div className="relative aspect-[16/10] overflow-hidden border-b border-border bg-muted">
          {/* eslint-disable-next-line @next/next/no-img-element -- a session-cookie image from the API */}
          {p.shot ? <img src={srcUrl(p.shot)} crossOrigin={credentials(srcUrl(p.shot))} alt={`The page ${p.title}`} loading="lazy" className="size-full object-cover object-top" />
            : off ? <div className="grid size-full place-items-center px-3 text-center text-[0.75rem] leading-snug text-muted-foreground">{p.note ?? 'Left out'}</div>
            : <div className="build-shimmer size-full" />}
        </div>
        <div className="px-2.5 py-2">
          <p className={cn('truncate text-sm', off ? 'text-muted-foreground' : 'text-foreground')}>{p.title}</p>
          <p className="studio-num truncate text-[0.6875rem] text-faint">{p.path}</p>
        </div>
      </div>
    </li>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><p className="text-meta text-muted-foreground">{label}</p>{children}</div>;
}

const Waiting = ({ running, word }: { running: boolean; word: string }) => <p className="text-sm text-faint">{running ? 'Looking…' : word}</p>;

/** The logo, colours, type, contact details, forms and pictures found so far. */
function FoundTray({ slug, view, assets, running, finished }: { slug: string; view: ExploreView; assets: SiteAssetView[]; running: boolean; finished: boolean }) {
  const logoAsset = assets.find((a) => a.kind === 'logo');
  const photos = assets.filter((a) => a.kind === 'photo');
  // while it runs, what it found is only in its job folder; the person's own uploads are already saved
  const thumbs: (FoundItem | SiteAssetView)[] = finished ? photos : [...photos, ...view.images];
  return (
    <section aria-label="What Studio found" className="grid gap-8 sm:grid-cols-[13rem_minmax(0,1fr)]">
      <div className="space-y-6">
        <Fact label="Logo">
          <div className="grid h-20 place-items-center overflow-hidden rounded-md border border-border bg-card-raised px-3">
            {logoAsset ? <AssetImage a={logoAsset} className="max-h-16 w-full !p-0" />
              // eslint-disable-next-line @next/next/no-img-element -- a picture from the run's folder
              : view.logo?.thumb ? <img src={srcUrl(view.logo.thumb)} crossOrigin={credentials(srcUrl(view.logo.thumb))} alt={view.logo.label} className="max-h-16 w-full object-contain" />
              : <span className="px-1 text-center text-[0.75rem] leading-snug text-faint">{running ? 'Looking…' : 'None found: its name is set as a wordmark until you add one'}</span>}
          </div>
        </Fact>
        <Fact label="Colours">
          {view.colours.length ? (
            <ul className="flex flex-wrap gap-2">
              {view.colours.map((c) => (
                <li key={c.label} className="studio-rise flex items-center gap-1.5" title={`${c.label}: ${c.value}`}>
                  <span className="size-5 rounded-[4px] border border-border" style={{ background: c.value }} aria-hidden />
                  <span className="studio-num text-[0.6875rem] text-muted-foreground">{c.value}</span>
                </li>
              ))}
            </ul>
          ) : <Waiting running={running} word="None found" />}
        </Fact>
        <Fact label="Type">
          {view.fonts.length ? <ul className="space-y-1">{view.fonts.map((f) => <li key={f.label} className="studio-rise text-sm leading-snug"><span className="text-muted-foreground">{f.label}: </span>{f.value}</li>)}</ul> : <Waiting running={running} word="None found" />}
        </Fact>
        <Fact label="Contact details">
          {view.contact.length ? <ul className="space-y-1">{view.contact.map((c) => <li key={c.label} className="studio-rise text-sm leading-snug break-words">{c.value}</li>)}</ul> : <Waiting running={running} word="None published" />}
        </Fact>
        <Fact label="Forms">
          {view.forms.length ? <ul className="space-y-1">{view.forms.map((f) => <li key={f.label} className="studio-rise text-sm leading-snug">{f.label}{f.value && <span className="block text-meta text-muted-foreground">{f.value}</span>}</li>)}</ul> : <Waiting running={running} word="None found" />}
        </Fact>
      </div>
      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <p className="text-meta text-muted-foreground">Pictures{thumbs.length ? <span className="studio-num text-faint"> {thumbs.length}</span> : null}</p>
          <AttachButton slug={slug} hasLogo={!!logoAsset} label="Add your own logo or photos" className="-my-0.5" />
        </div>
        {thumbs.length ? (
          <ul className="columns-2 gap-2.5 md:columns-3">
            {thumbs.map((t, i) => (
              <li key={'key' in t ? t.key : `${t.label}-${i}`} className="studio-rise mb-2.5 min-h-20 break-inside-avoid overflow-hidden rounded-md border border-border bg-muted">
                {'key' in t ? <AssetImage a={t} className="block h-auto w-full" />
                  // eslint-disable-next-line @next/next/no-img-element -- a picture from the run's folder
                  : <img src={srcUrl(t.thumb ?? '')} crossOrigin={credentials(srcUrl(t.thumb ?? ''))} alt={t.label} loading="lazy" className="block h-auto w-full" />}
              </li>
            ))}
          </ul>
        ) : running ? (
          <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3" aria-hidden>{[0, 1, 2].map((i) => <Ghost key={i} className="aspect-[4/3]" />)}</div>
        ) : <p className="text-sm text-faint">No pictures worth keeping. The Plan uses fitting photography until you add your own.</p>}
      </div>
    </section>
  );
}

function Run({ slug, jobId }: { slug: string; jobId: string }) {
  const qc = useQueryClient();
  const router = useRouter();
  const { data: job } = useJob(jobId);
  const [flashing, setFlashing] = useState<Set<SiteDimensionKey>>(new Set());
  const flash = (d: SiteDimensionKey) => {
    setFlashing((s) => new Set(s).add(d));
    setTimeout(() => setFlashing((s) => { const n = new Set(s); n.delete(d); return n; }), 1300);
  };
  const { events, loaded } = useJobStream(jobId, (e) => {
    if (e.type === 'site.brief' && Date.now() - Date.parse(e.at) < FLASH_FRESH_MS) flash(siteDimensionOfPath(e.path));
    if (e.type === 'done') {
      void qc.invalidateQueries({ queryKey: keys.project(slug) });
      void qc.invalidateQueries({ queryKey: keys.jobs(slug) });
      void qc.invalidateQueries({ queryKey: keys.job(jobId) });
      void qc.invalidateQueries({ queryKey: keys.brief(slug) });
      void qc.invalidateQueries({ queryKey: siteKeys.site(slug) });
    }
  });
  const view = useMemo(() => describeExplore(events), [events]);
  const running = (!job || job.status === 'RUNNING' || job.status === 'QUEUED') && !view.done;
  const passed = job?.status === 'PASSED' || view.done?.ok === true;
  const stopped = !!job && !running && !passed;
  const { data: site } = useSite(slug, running);
  const { data: briefView } = useSiteBrief(slug);
  const { data: project } = useProject(slug);
  const action = useJobAction(slug);
  const toInterview = useSwitchToInterview(slug);
  const [, tick] = useState(0);
  useEffect(() => { if (!running) return; const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, [running]);
  const wire = useRef<HTMLOListElement>(null);
  // follow the newest page while it runs; when it's finished, start from the first
  useEffect(() => { if (wire.current) wire.current.scrollLeft = running ? wire.current.scrollWidth : 0; }, [view.pages.length, running]);

  const source = briefView?.data.source;
  const activity = exploreActivity(view, job?.status);
  const read = view.pages.filter((p) => p.state === 'read').length;
  const assets = useMemo(() => site?.assets ?? [], [site?.assets]);
  const liveBrief = useMemo(() => (passed && briefView ? briefView.data : { ...view.brief, assets }), [passed, briefView, view.brief, assets]);
  const cov = useMemo(() => siteCoverage(liveBrief), [liveBrief]);
  const approved = !!briefView?.versions.some((v) => v.approvedAt);
  const useInterview = () => toInterview.mutate(undefined, { onSuccess: () => router.refresh(), onError: (e) => toast.error(e.message) });

  if (!loaded && !job) return <div className="space-y-6"><Ghost className="h-28 w-full max-w-2xl" /><Ghost className="h-40 w-full" /></div>;

  const main = (
    <section aria-label="Exploring the site" className="min-w-0">
      {source?.request && source.request !== project?.oneLiner && <p className="mb-5 max-w-[62ch] border-l border-border-strong pl-3 text-[0.9375rem] leading-relaxed text-muted-foreground">{source.request}</p>}

      {/* the avatar's feet rest on the wire: its drawing's ground is 14 of its 120 units above its bottom edge */}
      <div className="flex items-end gap-3 border-b border-border-strong sm:gap-5">
        <AgentAvatar state={activity.state} size={120} className="relative z-10 -mb-[10px] size-[88px] sm:-mb-[14px] sm:size-[120px]" />
        <div className="min-w-0 flex-1 pb-4 sm:pb-5">
          <p role="status" aria-live="polite" className="studio-display text-pretty text-[1.375rem] leading-[1.2] sm:text-[2rem]">{activity.text}</p>
          <p className="studio-num mt-1.5 text-meta text-muted-foreground">
            {source && <a href={source.url} target="_blank" rel="noreferrer noopener" className="underline decoration-border-strong underline-offset-4 hover:text-foreground hover:decoration-foreground">{hostOf(source.url)}</a>}
            {read > 0 && <> · {read} page{read === 1 ? '' : 's'} read</>}
            {job?.startedAt && <> · {duration(job.startedAt, job.endedAt)}</>}
            {view.usage && <> · {money(view.usage.costUsd)}</>}
          </p>
        </div>
        {running && job && <button type="button" onClick={() => action.mutate({ id: job.id, action: 'cancel' })} className="mb-4 inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md border border-border-strong px-3 text-sm text-muted-foreground hover:bg-muted hover:text-foreground sm:mb-5"><Square className="size-3" /> Stop</button>}
      </div>

      {view.pages.length > 0 ? (
        <ol ref={wire} aria-label="Pages visited" className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
          {view.pages.map((p) => <PageCard key={p.path} p={p} />)}
        </ol>
      ) : running ? (
        <p className="flex items-center gap-2.5 pt-4 text-meta text-muted-foreground"><Dots className="text-primary" /> Finding its pages…</p>
      ) : null}

      {passed && (
        <div className="studio-rise mt-7 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-success/30 bg-success-soft px-4 py-3">
          <p className="text-sm"><span className="text-foreground">The brief is written.</span> <span className="text-muted-foreground">{approved ? 'It has been approved.' : 'Check the logo, images and words, and fill in anything missing.'}</span></p>
          <Link href={`/p/${slug}/brief`} className="inline-flex items-center gap-1.5 text-sm text-foreground underline underline-offset-4">{approved ? 'See the brief' : 'Review and approve'} <ArrowRight className="size-3.5" /></Link>
        </div>
      )}

      {stopped && source && (
        <div className="mt-7 space-y-3">
          <ExploreAgain slug={slug} url={source.url} request={source.request} submitLabel="Try again" replaces={false} />
          {!source.exploredAt && <button type="button" onClick={useInterview} disabled={toInterview.isPending} className="inline-flex h-9 items-center gap-1.5 rounded-md px-1 text-sm text-foreground underline decoration-border-strong underline-offset-4 hover:decoration-foreground disabled:opacity-40"><MessageSquare className="size-3.5" /> Use the interview instead</button>}
        </div>
      )}

      {view.lanes.length > 0 && !stopped && <AgentLanes lanes={view.lanes.map((l) => ({ key: l.id, label: l.label, who: who(l.model), state: l.state, text: l.text }))} live={running} avatars label="Who is reading the site" className="mt-7 lg:grid-cols-2 xl:grid-cols-2" />}

      {!stopped || view.pages.some((p) => p.state === 'read') ? <div className="mt-9"><FoundTray slug={slug} view={view} assets={assets} running={running} finished={passed} /></div> : null}
    </section>
  );

  if (stopped) return main;
  return (
    <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-12">
      {main}
      <aside><div className="lg:sticky lg:top-24"><SiteBriefOutline slug={slug} brief={liveBrief} cov={cov} flashing={flashing} emptyWord={running ? 'Not found yet' : 'Not found on the site'} live={running} /></div></aside>
    </div>
  );
}

export function SiteExplore({ slug }: { slug: string }) {
  const { data: project } = useProject(slug);
  const jobId = project?.explore?.jobId;
  if (!jobId) return <div className="space-y-6"><Ghost className="h-28 w-full max-w-2xl" /><Ghost className="h-40 w-full" /></div>;
  // a new run starts from nothing
  return <Run key={jobId} slug={slug} jobId={jobId} />;
}
