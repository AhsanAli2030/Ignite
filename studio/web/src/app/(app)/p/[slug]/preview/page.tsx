'use client';

/**
 * The Preview: the running app on the left — any page, as desktop, tablet or phone — and on the right a
 * panel to ask for changes in your own words. A change is applied to the running app (a CHANGE job); the
 * frame shows Studio working on it, then reloads on the page that changed.
 */
import Link from 'next/link';
import { use, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, ArrowUpRight, Monitor, Power, RotateCw, Smartphone, Tablet } from 'lucide-react';
import type { StoredJobEvent } from 'studio-shared';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select';
import { EmptyNote, Ghost } from '@/components/studio/primitives';
import { CHANGE_STEPS, foldChange } from '@/components/studio/preview/change-state';
import { ChangesPanel } from '@/components/studio/preview/changes-panel';
import { DeviceFrame, type Device } from '@/components/studio/preview/device-frame';
import { keys, subscribeJob, useJobs, useProject, useSpecModel, useWakePreview, type SpecModelView } from '@/lib/studio/api';
import { cn } from '@/lib/utils';

const NO_EVENTS: StoredJobEvent[] = [];
type AppPage = NonNullable<NonNullable<SpecModelView>['pages']>[number];
const human = (s?: string | null) => (s ?? 'app').replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase());

export default function PreviewPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const qc = useQueryClient();
  const { data: p, isLoading } = useProject(slug);
  const { data: jobs } = useJobs(slug);
  const model = useSpecModel(slug);
  const wake = useWakePreview(slug);
  const [device, setDevice] = useState<Device>('desktop');
  const [path, setPath] = useState('/');
  const [reloadKey, setReloadKey] = useState(0);

  // the change being applied, and its events (replayed, then live)
  const running = jobs?.find((j) => j.kind === 'CHANGE' && (j.status === 'RUNNING' || j.status === 'QUEUED'));
  const [stream, setStream] = useState<{ id: string; events: StoredJobEvent[] }>({ id: '', events: [] });
  const buffer = useRef<StoredJobEvent[]>([]);
  const runningId = running?.id;
  useEffect(() => {
    if (!runningId) return;
    const id = runningId;
    const all: StoredJobEvent[] = [];
    const seen = new Set<number>();
    let frame = 0;
    const flush = () => { frame = 0; const next = buffer.current; buffer.current = []; setStream((prev) => ({ id, events: prev.id === id ? [...prev.events, ...next] : next })); };
    const stop = subscribeJob(id, (e) => {
      if (seen.has(e.seq)) return;
      seen.add(e.seq);
      all.push(e);
      buffer.current.push(e);
      frame ||= requestAnimationFrame(flush);
      if (e.type === 'done') {
        void qc.invalidateQueries({ queryKey: keys.jobs(slug) });
        void qc.invalidateQueries({ queryKey: keys.project(slug) });
        if (e.ok) {
          // the change is live: reload, on the page it changed when there is one to open
          const changed = all.filter((x) => x.type === 'build.page' && x.op === 'put' && x.path && !x.path.includes('[')).map((x) => (x as { path?: string }).path!);
          if (changed[0]) setPath(changed[0]);
          setReloadKey((k) => k + 1);
        }
      }
    });
    return () => { stop(); if (frame) cancelAnimationFrame(frame); };
  }, [runningId, slug, qc]);
  const events = stream.id ? stream.events : NO_EVENTS;
  const live = useMemo(() => (stream.id ? { jobId: stream.id, state: foldChange(events) } : null), [stream.id, events]);

  const groups = useMemo(() => {
    const out = new Map<string, AppPage[]>();
    for (const pg of model.data?.pages ?? []) out.set(pg.surface ?? 'app', [...(out.get(pg.surface ?? 'app') ?? []), pg]);
    return [...out];
  }, [model.data]);

  if (isLoading) return <div className="grid gap-6 xl:mx-[calc((1176px-min(100vw-4rem,1680px))/2)] xl:grid-cols-[minmax(0,1fr)_400px]"><Ghost className="h-[max(26rem,calc(100dvh-25rem))] w-full" /><Ghost className="hidden h-[max(26rem,calc(100dvh-25rem))] xl:block" /></div>;
  if (!p) return null;
  if (!p.preview) {
    const build = jobs?.find((j) => j.status === 'RUNNING' && j.kind === 'BUILD');
    return (
      <EmptyNote
        title="There’s nothing to preview yet."
        action={<Link href={build ? `/p/${slug}/build/${build.id}` : `/p/${slug}/build`} className="inline-flex items-center gap-1.5 text-sm underline underline-offset-4">{build ? 'Watch the build' : 'See the build status'} <ArrowRight className="size-3.5" /></Link>}
      >
        {build ? 'A build is running. The preview opens here when it is ready.' : 'The preview appears here once a build passes: the running app, with demo data and demo sign-ins.'}
      </EmptyNote>
    );
  }

  const { webUrl, awake } = p.preview;
  const updating = running ? (live?.jobId === running.id ? live.state.activity ?? CHANGE_STEPS[live.state.step] : 'Reading your request') : null;

  return (
    // wider than the project header on big screens: the app gets the room, the panel keeps 400px
    <div className="grid gap-6 xl:mx-[calc((1176px-min(100vw-4rem,1680px))/2)] xl:grid-cols-[minmax(0,1fr)_400px]">
      <section aria-label="Preview" className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div role="group" aria-label="Device" className="inline-flex rounded-md border border-border-strong p-0.5">
            {([['desktop', 'Desktop', Monitor], ['tablet', 'Tablet', Tablet], ['phone', 'Phone', Smartphone]] as const).map(([k, label, Icon]) => (
              <button key={k} type="button" aria-pressed={device === k} onClick={() => setDevice(k)} title={label} className={cn('inline-flex h-7 items-center gap-1.5 rounded-[4px] px-2.5 text-sm transition-colors', device === k ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground')}>
                <Icon className="size-3.5" /><span className="hidden 2xl:inline">{label}</span>
              </button>
            ))}
          </div>
          {groups.length > 0 && (
            <Select value={path} onValueChange={setPath}>
              <SelectTrigger className="h-8 w-60 bg-card text-sm" aria-label="Page"><SelectValue placeholder="Page" /></SelectTrigger>
              <SelectContent className="max-h-80">
                {groups.map(([surface, pages]) => (
                  <SelectGroup key={surface}>
                    <SelectLabel>{human(surface)}</SelectLabel>
                    {pages.map((pg) => (
                      <SelectItem key={pg.id} value={pg.path} disabled={pg.param}>
                        {pg.title}{pg.param ? ' — open from a list' : ''}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                ))}
              </SelectContent>
            </Select>
          )}
          <div className="ml-auto flex items-center gap-1.5">
            {!awake && (
              <button type="button" onClick={() => wake.mutate()} disabled={wake.isPending} className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-strong px-3 text-sm hover:bg-muted disabled:opacity-50">
                <Power className="size-3.5" /> {wake.isPending ? 'Waking…' : 'Wake'}
              </button>
            )}
            <button type="button" onClick={() => setReloadKey((k) => k + 1)} aria-label="Reload the preview" title="Reload" className="grid size-8 place-items-center rounded-md border border-border-strong text-muted-foreground hover:bg-muted hover:text-foreground">
              <RotateCw className="size-3.5" />
            </button>
            <a href={`${webUrl}${path}`} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-strong px-3 text-sm hover:bg-muted">
              Open <ArrowUpRight className="size-3.5" />
            </a>
          </div>
        </div>
        <DeviceFrame base={webUrl} path={path} device={device} awake={awake} title={p.name} waking={wake.isPending} onWake={() => wake.mutate()} reloadKey={reloadKey} updating={updating} />
      </section>

      {/* as tall as the preview beside it, whatever the thread holds */}
      <div className="relative h-[36rem] xl:h-auto">
        <ChangesPanel slug={slug} project={p} jobs={jobs ?? []} live={live} onOpen={(to) => { setPath(to); setReloadKey((k) => k + 1); }} />
      </div>
    </div>
  );
}
