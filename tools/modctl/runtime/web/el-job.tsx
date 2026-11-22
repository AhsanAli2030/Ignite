'use client';

/**
 * Kit element `jobProgress`: a background job of the app (`kind: "job"`: work too long for one request) started from
 * the page and followed while it runs: Run, then its progress (done of total) read from the server every moment until
 * it is done or says why it stopped. `bar` is a button and a bar on one line; `panel` is a card with the last runs;
 * `toast` runs it with its progress in a notice that stays while you work elsewhere on the page.
 */
import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertCircle, CheckCircle2, Loader2, Play } from 'lucide-react';
import { cn } from '@/lib/utils';
import { errorMessage, jobs, type JobRun } from './api';
import { part, type ElBase } from './el-kit';
import { timeAgo } from './format';
import { t } from './text';

export interface JobProgressProps extends ElBase {
  /** the job's name (its workflow's `name`) */
  job: string;
  /** its label, from the workflow (the compiler fills it in) */
  jobLabel?: string;
  /** the button's words (default "Run") */
  label?: string;
  title?: string;
  /** values for the job's inputs */
  input?: Record<string, unknown>;
  /** ask before it runs, in these words */
  confirm?: string;
}

const live = (r?: JobRun) => !!r && (r.status === 'queued' || r.status === 'running' || r.status === 'paused');

function Bar({ run, parts }: { run: JobRun; parts?: Record<string, string> }) {
  const pct = Math.round((run.progress ?? 0) * 100);
  const failed = run.status === 'failed';
  return (
    <div
      role="progressbar"
      aria-label={t('el.job.progressOf', { what: run.label })}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-valuetext={run.total ? t('el.job.doneOf', { done: String(run.done), total: String(run.total) }) : `${pct}%`}
      {...part('jobProgress', 'bar', parts, 'h-2 w-full overflow-hidden rounded-full bg-muted')}
    >
      <div className={cn('h-full rounded-full transition-[width] duration-500', failed ? 'bg-danger' : run.status === 'done' ? 'bg-success' : 'bg-primary')} style={{ width: `${Math.max(failed ? 100 : 2, pct)}%` }} />
    </div>
  );
}

function StatusLine({ run, parts }: { run: JobRun; parts?: Record<string, string> }) {
  const Icon = run.status === 'done' ? CheckCircle2 : run.status === 'failed' ? AlertCircle : Loader2;
  return (
    <p aria-live="polite" {...part('jobProgress', 'status', parts, cn('flex flex-wrap items-center gap-x-2 gap-y-1 text-xs', run.status === 'failed' ? 'text-danger' : 'text-muted-foreground'))}>
      <Icon className={cn('h-3.5 w-3.5 shrink-0', run.status === 'done' && 'text-success', live(run) && 'animate-spin')} aria-hidden />
      <span className="font-medium text-foreground">{t(`el.job.status.${run.status}` as 'el.job.status.done')}</span>
      {run.total !== null && <span className="tabular-nums">{t('el.job.doneOf', { done: String(run.done), total: String(run.total) })}</span>}
      {run.status === 'failed' && run.error && <span className="basis-full">{run.error}</span>}
      {!live(run) && run.finishedAt && <span>· {timeAgo(run.finishedAt)}</span>}
    </p>
  );
}

export function ElJobProgress({ variant = 'bar', studio, parts, className, job, jobLabel, label, title, input, confirm }: JobProgressProps) {
  const qc = useQueryClient();
  const [asking, setAsking] = React.useState(false);
  const [starting, setStarting] = React.useState(false);
  const toastId = React.useRef<string | number | null>(null);
  const q = useQuery({
    queryKey: ['jobs'],
    queryFn: () => jobs.mine(),
    // while one of this job's runs is under way, its progress is read every moment
    refetchInterval: (query) => ((query.state.data?.data ?? []).some((r) => r.name === job && live(r)) ? 1500 : false),
  });
  const runs = (q.data?.data ?? []).filter((r) => r.name === job);
  const latest = runs[0];
  const name = jobLabel ?? latest?.label ?? job;
  // the toast variant keeps one notice up to date until the run ends
  React.useEffect(() => {
    if (variant !== 'toast' || !latest || toastId.current === null) return;
    const id = toastId.current;
    if (latest.status === 'done') {
      toast.success(t('el.job.finished', { what: name }), { id, description: latest.total !== null ? t('el.job.doneOf', { done: String(latest.done), total: String(latest.total) }) : undefined });
      toastId.current = null;
    } else if (latest.status === 'failed') {
      toast.error(t('el.job.stopped', { what: name }), { id, description: latest.error ?? undefined });
      toastId.current = null;
    } else toast.loading(name, { id, description: latest.total ? t('el.job.doneOf', { done: String(latest.done), total: String(latest.total) }) : t('el.job.status.queued') });
  }, [variant, latest, name]);

  const start = async () => {
    setAsking(false);
    setStarting(true);
    try {
      const r = await jobs.start(job, input ?? {});
      if (variant === 'toast') toastId.current = toast.loading(name, { description: t('el.job.status.queued') });
      qc.setQueryData<{ data: JobRun[] }>(['jobs'], (d) => ({ data: [r, ...(d?.data ?? []).filter((x) => x.id !== r.id)] }));
      await qc.invalidateQueries({ queryKey: ['jobs'] });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setStarting(false);
    }
  };
  // what the job changed shows once it is done
  const was = React.useRef<string | undefined>(undefined);
  React.useEffect(() => {
    if (latest && was.current && was.current !== latest.status && latest.status === 'done') {
      void qc.invalidateQueries({ queryKey: ['view'] });
      void qc.invalidateQueries({ queryKey: ['view-stat'] });
      void qc.invalidateQueries({ queryKey: ['load'] });
    }
    was.current = latest?.status;
  }, [latest, qc]);

  const running = live(latest) || starting;
  const button = asking ? (
    <span className="inline-flex flex-wrap items-center gap-2 text-sm">
      <span>{confirm}</span>
      <button type="button" onClick={() => void start()} {...part('jobProgress', 'run', parts, 'inline-flex h-8 items-center rounded-md bg-primary px-3 font-medium text-primary-foreground outline-none hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring')}>
        {label ?? t('el.job.run')}
      </button>
      <button type="button" onClick={() => setAsking(false)} className="h-8 rounded-md px-2 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
        {t('common.cancel')}
      </button>
    </span>
  ) : (
    <button
      type="button"
      disabled={running}
      onClick={() => (confirm ? setAsking(true) : void start())}
      aria-label={label ? undefined : t('el.job.runWhat', { what: name })}
      {...part('jobProgress', 'run', parts, 'inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border border-input bg-background px-3 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60')}
    >
      {running ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />}
      {running ? t('el.job.running') : (label ?? t('el.job.run'))}
    </button>
  );

  if (variant === 'panel') {
    return (
      <section aria-label={title ?? name} {...part('jobProgress', 'root', parts, cn('grid gap-4 rounded-2xl border border-border bg-card p-5', className))} data-studio={studio}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="grid gap-0.5">
            <h2 className="text-sm font-semibold">{title ?? name}</h2>
            {title && <p className="text-xs text-muted-foreground">{name}</p>}
          </div>
          {button}
        </div>
        {latest && (
          <div className="grid gap-2">
            <Bar run={latest} parts={parts} />
            <StatusLine run={latest} parts={parts} />
          </div>
        )}
        {runs.length > 1 && (
          <ul aria-label={t('el.job.earlier')} {...part('jobProgress', 'history', parts, 'grid gap-1 border-t border-border pt-3 text-xs text-muted-foreground')}>
            {runs.slice(1, 6).map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3">
                <span>{timeAgo(r.createdAt)}</span>
                <span className={cn('tabular-nums', r.status === 'failed' && 'text-danger')}>
                  {t(`el.job.status.${r.status}` as 'el.job.status.done')}
                  {r.total !== null ? ` · ${t('el.job.doneOf', { done: String(r.done), total: String(r.total) })}` : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  }
  if (variant === 'toast') return <div {...part('jobProgress', 'root', parts, cn('inline-flex', className))} data-studio={studio}>{button}</div>;
  return (
    <div {...part('jobProgress', 'root', parts, cn('flex min-w-0 flex-wrap items-center gap-3', className))} data-studio={studio}>
      {button}
      {latest && (
        <div className="grid min-w-[12rem] flex-1 gap-1.5">
          <Bar run={latest} parts={parts} />
          <StatusLine run={latest} parts={parts} />
        </div>
      )}
    </div>
  );
}

