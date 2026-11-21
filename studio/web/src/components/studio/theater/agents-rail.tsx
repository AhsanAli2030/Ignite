'use client';

/**
 * Every agent of the run, side by side: the data side (mostly the generator, which says so), the site map's planner
 * and mappers, the page writers, the checker and the fixer — each with the drawn figure acting out what it does, its
 * model, what it is on and for how long. Finished agents fold into a line; a sparkline shows how many worked at once.
 */
import { Check } from 'lucide-react';
import { useMemo } from 'react';
import { laneAvatar } from '@/components/studio/avatar/activity';
import { AgentAvatar } from '@/components/studio/avatar/agent-avatar';
import { concurrency, type Track } from '@/lib/studio/theater/agents';
import { cn } from '@/lib/utils';

const GROUPS: { key: string; title: string }[] = [
  { key: 'pages', title: 'Pages' },
  { key: 'map', title: 'Site map' },
  { key: 'data', title: 'Data, look and demo data' },
];

const secs = (ms: number) => (ms < 60000 ? `${Math.max(1, Math.round(ms / 1000))}s` : `${Math.floor(ms / 60000)}m ${Math.round((ms % 60000) / 1000)}s`);

/** The pose of an agent at work, from what it is. */
function poseOf(tr: Track) {
  const key = tr.id.replace(/^lane:/, '').replace(/^b:/, '');
  return laneAvatar(/^w\d+$/.test(key) ? 'writer' : key, 'working') ?? 'writing';
}

function Spark({ tracks, t }: { tracks: Track[]; t: number }) {
  const { ai, gen } = useMemo(() => concurrency(tracks, 0, Math.max(30000, t), 48), [tracks, t]);
  const max = Math.max(3, ...ai.map((a, i) => a + gen[i]));
  const W = 260;
  const H = 40;
  const pts = (xs: number[], base?: number[]) => xs.map((x, i) => `${(i / (xs.length - 1)) * W},${H - ((x + (base?.[i] ?? 0)) / max) * (H - 4)}`).join(' ');
  const peak = Math.max(...ai);
  return (
    <figure className="space-y-1.5">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-10 w-full" aria-hidden preserveAspectRatio="none">
        <polygon points={`0,${H} ${pts(gen, ai)} ${W},${H}`} fill="var(--muted)" />
        <polyline points={pts(ai)} fill="none" style={{ stroke: 'var(--theater-accent)', strokeWidth: 1.75 }} vectorEffect="non-scaling-stroke" />
      </svg>
      <figcaption className="flex justify-between text-[11px] text-muted-foreground"><span>Agents at once, from Approve</span><span className="studio-num">peak {peak}</span></figcaption>
    </figure>
  );
}

function Working({ tr, t }: { tr: Track; t: number }) {
  return (
    <li className="studio-rise flex items-start gap-2.5 py-2">
      <AgentAvatar state={poseOf(tr)} size={30} className="-my-1 shrink-0 [--av-paper:var(--card)]" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate text-[13px] text-foreground">{tr.label}</span>
          {tr.since !== null && <span className="studio-num shrink-0 text-[11px] text-faint">{secs(t - tr.since)}</span>}
        </div>
        <div className="truncate text-[11px] text-muted-foreground" title={tr.task}>{tr.task?.replace(/ · \d+ notes?$/, '') || 'At work'}</div>
        <div className={cn('mt-0.5 text-[10px]', tr.kind === 'generator' ? 'text-faint' : 'text-[color:var(--theater-accent)]')}>{tr.who}</div>
      </div>
    </li>
  );
}

/** `until`: the end of the sparkline (the run's end, once it is over; else now). */
/** `groups`: how the agents are sorted (an app's by default: pages, site map, data). */
export function AgentsRail({ tracks, t, until, className, groups = GROUPS }: { tracks: Track[]; t: number; until?: number; className?: string; groups?: { key: string; title: string }[] }) {
  const working = tracks.filter((x) => x.state === 'working');
  const aiAtWork = working.filter((x) => x.kind === 'ai').length;
  return (
    <section aria-label="The agents building the app" className={cn('flex min-h-0 flex-col gap-4', className)}>
      <header className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="studio-display text-[1.375rem] leading-none">Agents</h2>
          <span className="text-[13px] text-muted-foreground">{aiAtWork ? <><span className="studio-num text-foreground">{aiAtWork}</span> at work</> : working.length ? 'The generator at work' : tracks.length ? 'Resting' : 'Starting'}</span>
        </div>
        <Spark tracks={tracks} t={Math.min(t, until ?? t)} />
      </header>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto pr-1 [scrollbar-width:thin]">
        {groups.map(({ key, title }) => {
          const all = tracks.filter((x) => x.group === key);
          if (!all.length) return null;
          const now = all.filter((x) => x.state === 'working');
          const done = all.filter((x) => x.state === 'done');
          const failed = all.filter((x) => x.state === 'failed');
          return (
            <section key={key} aria-label={title} className="space-y-1">
              <div className="flex items-baseline justify-between border-b border-border pb-1.5">
                <span className="text-[12px] text-muted-foreground">{title}</span>
                <span className="studio-num text-[11px] text-faint">{now.length ? `${now.length} working · ` : ''}{all.length}</span>
              </div>
              {now.length > 0 && <ul className="divide-y divide-border/60">{now.map((tr) => <Working key={tr.id} tr={tr} t={t} />)}</ul>}
              {(done.length > 0 || failed.length > 0) && (
                <ul className="flex flex-wrap gap-1 pt-1.5" aria-label={`${title}: finished`}>
                  {done.map((tr) => <li key={tr.id} className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground"><Check className="size-3 text-success" aria-hidden />{tr.label}</li>)}
                  {failed.map((tr) => <li key={tr.id} className="inline-flex items-center gap-1 rounded-full border border-danger/40 px-2 py-0.5 text-[11px] text-danger">{tr.label}</li>)}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </section>
  );
}
