'use client';

import Link from 'next/link';
import { use, useState } from 'react';
import { ArrowRight, ArrowUpRight, Monitor, Power, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { CopyButton } from '@/components/studio/preview/copy';
import { DeviceFrame } from '@/components/studio/preview/device-frame';
import { EmptyNote, Eyebrow, Ghost, ago } from '@/components/studio/primitives';
import { useJobs, useProject, useWakePreview } from '@/lib/studio/api';
import { cn } from '@/lib/utils';

function ChangeRequest() {
  const [text, setText] = useState('');
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim()) return;
        toast('Change requests start a new brief version — wired with the real API.');
        setText('');
      }}
      className="space-y-3"
    >
      <label htmlFor="change" className="studio-display block text-[1.25rem] leading-tight">Ask for a change</label>
      <p className="text-meta leading-relaxed text-muted-foreground">Describe it in your own words. Studio updates the brief, then builds a new version; this one stays as it is.</p>
      <textarea
        id="change"
        rows={3}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Add a waiting list when a diary is full…"
        className="block w-full resize-none rounded-md border border-border-strong bg-card px-3 py-2.5 text-[0.9375rem] leading-relaxed placeholder:text-faint focus:border-foreground/50 focus:outline-none"
      />
      <button type="submit" disabled={!text.trim()} className="inline-flex h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-sm text-primary-foreground hover:bg-primary-bright disabled:opacity-30">
        Start the change <ArrowRight className="size-3.5" />
      </button>
    </form>
  );
}

export default function PreviewPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const { data: p, isLoading } = useProject(slug);
  const { data: jobs } = useJobs(slug);
  const wake = useWakePreview(slug);
  const [device, setDevice] = useState<'desktop' | 'phone'>('desktop');

  if (isLoading) return <div className="space-y-4"><Ghost className="h-9 w-full max-w-xl" /><Ghost className="h-[60vh] w-full" /></div>;
  if (!p) return null;
  if (!p.preview) {
    const running = jobs?.find((j) => j.status === 'RUNNING');
    return (
      <EmptyNote
        title="There’s nothing to preview yet."
        action={<Link href={running ? `/p/${slug}/build/${running.id}` : `/p/${slug}/build`} className="inline-flex items-center gap-1.5 text-sm underline underline-offset-4">{running ? 'Watch the build' : 'See the build status'} <ArrowRight className="size-3.5" /></Link>}
      >
        {running ? 'A build is running. The preview opens here when every gate is green.' : 'The preview appears here once a build passes: the running app, with demo data and demo logins.'}
      </EmptyNote>
    );
  }

  const { webUrl, awake } = p.preview;
  const versions = (jobs ?? []).filter((j) => j.status === 'PASSED');

  return (
    <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_18rem] xl:gap-12">
      <section aria-label="Preview" className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <div role="group" aria-label="Device" className="inline-flex rounded-md border border-border-strong p-0.5">
            {([['desktop', 'Desktop', Monitor], ['phone', 'Phone', Smartphone]] as const).map(([k, label, Icon]) => (
              <button key={k} type="button" aria-pressed={device === k} onClick={() => setDevice(k)} className={cn('inline-flex h-7 items-center gap-1.5 rounded-[4px] px-2.5 text-sm transition-colors', device === k ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground')}>
                <Icon className="size-3.5" /> {label}
              </button>
            ))}
          </div>
          <span className="hidden text-meta text-muted-foreground sm:inline">Light · Dark follows the app</span>
          <div className="flex min-w-0 items-center gap-1 sm:ml-auto">
            <span className="studio-num truncate text-sm text-foreground">{webUrl.replace(/^https?:\/\//, '')}</span>
            <CopyButton value={webUrl} label="Copy the preview address" />
            {!awake && (
              <button type="button" onClick={() => wake.mutate()} disabled={wake.isPending} className="ml-1 inline-flex h-8 items-center gap-1.5 rounded-md border border-border-strong px-3 text-sm hover:bg-muted disabled:opacity-50">
                <Power className="size-3.5" /> {wake.isPending ? 'Waking…' : 'Wake'}
              </button>
            )}
            <a href={webUrl} target="_blank" rel="noreferrer" className="ml-1 inline-flex h-8 items-center gap-1.5 rounded-md border border-border-strong px-3 text-sm hover:bg-muted">
              Open <ArrowUpRight className="size-3.5" />
            </a>
          </div>
        </div>
        <DeviceFrame url={webUrl} device={device} awake={awake} title={p.name} waking={wake.isPending} onWake={() => wake.mutate()} />
      </section>

      <aside className="space-y-10">
        <section aria-labelledby="logins-h">
          <Eyebrow className="mb-2"><span id="logins-h">Demo logins</span></Eyebrow>
          <ul className="divide-y divide-border border-y border-border">
            {p.preview.logins.length === 0 && <li className="py-2.5 text-meta text-muted-foreground">This app has no demo accounts.</li>}
            {p.preview.logins.map((l) => ({ who: l.label, email: l.email, password: l.password })).map((l) => (
              <li key={l.email} className="py-2.5">
                <div className="text-meta text-muted-foreground">{l.who}</div>
                <div className="flex items-center justify-between gap-2">
                  <span className="studio-num truncate text-[0.8125rem]">{l.email}</span>
                  <CopyButton value={l.email} label={`Copy ${l.who} email`} />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="studio-num text-[0.8125rem] text-muted-foreground">{l.password}</span>
                  <CopyButton value={l.password} label={`Copy ${l.who} password`} />
                </div>
              </li>
            ))}
          </ul>
        </section>

        <ChangeRequest />

        <section aria-labelledby="versions-h">
          <Eyebrow className="mb-2"><span id="versions-h">Versions</span></Eyebrow>
          <ul className="divide-y divide-border border-y border-border">
            {versions.map((j, i) => (
              <li key={j.id}>
                <Link href={`/p/${slug}/build/${j.id}`} className="flex items-baseline justify-between gap-3 py-2.5 text-sm hover:text-foreground">
                  <span>
                    <span className="studio-num">v{j.briefVersion}</span>
                    <span className="text-muted-foreground"> · Build #{j.number} · {ago(j.endedAt)}</span>
                  </span>
                  {i === 0 && <span className="studio-eyebrow text-success">Current</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </aside>
    </div>
  );
}
