'use client';

/**
 * The Brief page's surroundings: the table of contents, the version picker, the lint panel and the
 * approve panel (side column on large screens, a bar along the bottom on small ones).
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowRight, Check, ChevronDown } from 'lucide-react';
import { APPROVE_AT, DIMENSIONS, type DimensionKey, type LintItem } from 'studio-shared';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import type { Job } from '@/lib/mock/studio/schemas';
import type { BriefView } from '@/lib/studio/api';
import { cn } from '@/lib/utils';
import { Eyebrow, Meter, ago } from '../primitives';

export const SECTIONS: { dim: DimensionKey; id: string; title: string }[] = DIMENSIONS.map((d) => ({
  dim: d.key,
  id: d.key === 'purpose' ? 'overview' : d.key,
  title: d.key === 'purpose' ? 'Overview' : d.label,
}));

function Tick({ pct }: { pct: number }) {
  if (pct >= 100) return <Check className="size-3.5 text-success" aria-label="Covered" />;
  return (
    <svg viewBox="0 0 16 16" className="size-3.5" aria-label={`${pct}% covered`}>
      <circle cx="8" cy="8" r="6" fill="none" stroke="var(--border-strong)" strokeWidth="1.5" />
      {pct > 0 && <circle cx="8" cy="8" r="6" fill="none" stroke="var(--foreground)" strokeWidth="1.5" strokeDasharray={`${(pct / 100) * 37.7} 37.7`} transform="rotate(-90 8 8)" strokeLinecap="round" />}
    </svg>
  );
}

/** Numbered contents with coverage ticks; the section in view is marked. */
export function Toc({ byDimension }: { byDimension: Record<DimensionKey, number> }) {
  const [active, setActive] = useState<string>('overview');
  useEffect(() => {
    const els = SECTIONS.map((s) => document.getElementById(s.id)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver(
      (entries) => {
        const top = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (top) setActive(top.target.id);
      },
      { rootMargin: '-96px 0px -60% 0px' },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, []);
  return (
    <nav aria-label="Brief sections">
      <Eyebrow className="mb-3">Contents</Eyebrow>
      <ol className="space-y-0.5">
        {SECTIONS.map((s, i) => (
          <li key={s.id}>
            <a
              href={`#${s.id}`}
              aria-current={active === s.id ? 'location' : undefined}
              className={cn('grid grid-cols-[1.5rem_1fr_auto] items-center gap-1 rounded-md px-1.5 py-1.5 text-sm transition-colors', active === s.id ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground')}
            >
              <span className="studio-num text-[0.6875rem] text-faint">{String(i + 1).padStart(2, '0')}</span>
              <span className="truncate">{s.title}</span>
              <Tick pct={byDimension[s.dim]} />
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function VersionPicker({ view, onPick }: { view: BriefView; onPick: (v: number | undefined) => void }) {
  const latest = Math.max(...view.versions.map((v) => v.version));
  const label = (v: BriefView['versions'][number]) => (v.approvedAt ? `approved ${ago(v.approvedAt)}` : `draft · edited ${ago(view.version === v.version ? view.createdAt : v.createdAt)}`);
  const cur = view.versions.find((v) => v.version === view.version)!;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="inline-flex items-center gap-2 rounded-md border border-border-strong bg-card px-3 py-1.5 text-sm hover:border-foreground/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <span className="studio-num">v{cur.version}</span>
        <span className="text-muted-foreground">{label(cur)}</span>
        <ChevronDown className="size-3.5 text-faint" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        <DropdownMenuLabel className="studio-eyebrow">Versions</DropdownMenuLabel>
        {[...view.versions].reverse().map((v) => (
          <DropdownMenuItem key={v.version} onSelect={() => onPick(v.version === latest ? undefined : v.version)} className="flex items-center justify-between gap-3 py-2">
            <span className="flex items-baseline gap-2"><span className="studio-num">v{v.version}</span><span className="text-muted-foreground">{label(v)}</span></span>
            <span className="studio-num text-[0.6875rem] text-faint">{v.coverage}%</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function LintPanel({ items }: { items: LintItem[] }) {
  const [all, setAll] = useState(false);
  if (!items.length) return null;
  const blocking = items.filter((i) => i.level === 'blocking');
  const advisory = items.filter((i) => i.level === 'advisory');
  const shownAdvisory = all ? advisory : advisory.slice(0, Math.max(0, 4 - blocking.length));
  return (
    <section aria-label="Before you approve" className="rounded-lg border border-border bg-card px-5 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <Eyebrow>Before you approve</Eyebrow>
        <span className="text-meta text-muted-foreground max-sm:basis-full">
          {blocking.length ? <span className="text-danger">{blocking.length} blocking</span> : 'Nothing blocking'}
          {advisory.length > 0 && <> · {advisory.length} to consider</>}
        </span>
      </div>
      <ul className="mt-3 space-y-2">
        {[...blocking, ...shownAdvisory].map((i, n) => (
          <li key={n} className="grid grid-cols-[0.75rem_1fr] items-baseline gap-x-2 gap-y-0.5 text-sm sm:grid-cols-[0.75rem_8rem_1fr]">
            <span className={cn('size-1.5 translate-y-[-1px] rounded-full', i.level === 'blocking' ? 'bg-danger' : 'bg-faint')} aria-label={i.level} />
            <span className="studio-eyebrow truncate">{i.section}</span>
            <span className={cn('col-start-2 sm:col-start-3', i.level === 'blocking' ? 'text-foreground' : 'text-muted-foreground')}>{i.message}</span>
          </li>
        ))}
      </ul>
      {advisory.length > shownAdvisory.length && (
        <button type="button" onClick={() => setAll(true)} className="mt-3 text-meta text-foreground underline decoration-border-strong underline-offset-4">Show all {advisory.length}</button>
      )}
    </section>
  );
}

type ApproveState =
  | { kind: 'old'; latest: number }
  | { kind: 'approved'; at: string; job?: Job }
  | { kind: 'ready' }
  | { kind: 'short'; need: number }
  | { kind: 'blocked'; count: number };

export function approveState(view: BriefView, isLatest: boolean, jobs: Job[] | undefined): ApproveState {
  const latest = Math.max(...view.versions.map((v) => v.version));
  if (!isLatest) return { kind: 'old', latest };
  if (view.approvedAt) return { kind: 'approved', at: view.approvedAt, job: jobs?.find((j) => j.briefVersion === view.version && j.kind === 'SPEC') };
  const blocking = view.lint.filter((l) => l.level === 'blocking').length;
  if (blocking) return { kind: 'blocked', count: blocking };
  if (view.detail.total < APPROVE_AT) return { kind: 'short', need: APPROVE_AT - view.detail.total };
  return { kind: 'ready' };
}

/** `oneRun`: a Brief with its data model's skeleton is built in one run from Approve (no spec to approve in between). */
function Sentence({ s, slug, oneRun = false }: { s: ApproveState; slug: string; oneRun?: boolean }) {
  switch (s.kind) {
    case 'old': return <>An earlier version, read-only. The working brief is v{s.latest}.</>;
    case 'approved': return s.job
      ? oneRun
        ? <>Approved {ago(s.at)}; the app is <Link className="text-foreground underline underline-offset-4" href={`/p/${slug}/spec`}>built</Link> from it. Edits start a new version.</>
        : <>Approved {ago(s.at)}; its <Link className="text-foreground underline underline-offset-4" href={`/p/${slug}/spec`}>spec</Link> is written from it. Edits start a new version.</>
      : <>Approved {ago(s.at)}. Edits start a new version.</>;
    case 'blocked': return <>Resolve {s.count} blocking item{s.count === 1 ? '' : 's'} first.</>;
    case 'short': return <>{s.need} more points of coverage before it can be built. Keep the interview going, or fill sections in here.</>;
    case 'ready': return oneRun
      ? <>Approving freezes this version and builds the app in one run: the data model, workflows, look and demo data from this brief, then the site map and every page, written side by side.</>
      : <>Approving freezes this version. Studio then designs the data model and workflows for you to check, before anything is built.</>;
  }
}

export function ApprovePanel({ view, slug, state, onApprove, pending, compact = false }: { view: BriefView; slug: string; state: ApproveState; onApprove: () => void; pending: boolean; compact?: boolean }) {
  const cov = view.detail.total;
  const oneRun = view.data.skeleton === 1;
  const button =
    state.kind === 'approved' ? (
      state.job ? (
        <Link href={`/p/${slug}/spec`} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-border-strong px-3.5 text-sm hover:bg-muted">
          {oneRun ? 'Open the build' : 'Open the spec'} <ArrowRight className="size-3.5" />
        </Link>
      ) : null
    ) : state.kind === 'old' ? null : (
      <button
        type="button"
        onClick={onApprove}
        disabled={state.kind !== 'ready' || pending}
        className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-primary px-3.5 text-sm text-primary-foreground transition-[opacity,background-color] hover:bg-primary-bright disabled:opacity-30"
      >
        {pending ? 'Approving…' : oneRun ? 'Approve and build' : 'Approve and write the spec'}
      </button>
    );

  if (compact) {
    return (
      <div className="flex items-center gap-4">
        <div className="min-w-0 flex-1">
          <div className="mb-1.5 flex justify-between text-meta"><span className="text-muted-foreground">{state.kind === 'approved' ? 'Approved' : 'Coverage'}</span><span className="studio-num">{cov}%</span></div>
          <Meter value={cov} tone={cov >= APPROVE_AT ? 'ok' : 'ink'} label="Brief coverage" />
        </div>
        {button}
      </div>
    );
  }
  return (
    <div className="space-y-4 border-t border-border pt-5">
      <div>
        <div className="mb-2 flex items-baseline justify-between"><Eyebrow>Coverage</Eyebrow><span className="studio-num text-sm">{cov}<span className="text-faint">%</span></span></div>
        <Meter value={cov} tone={cov >= APPROVE_AT ? 'ok' : 'ink'} label="Brief coverage" />
        <div className="mt-1.5 flex justify-between text-[0.6875rem] text-faint"><span>0</span><span className="studio-num">{APPROVE_AT} to build</span></div>
      </div>
      <p className="text-meta leading-relaxed text-muted-foreground"><Sentence s={state} slug={slug} oneRun={oneRun} /></p>
      {button && <div className="[&>*]:w-full">{button}</div>}
    </div>
  );
}

export { Sentence as ApproveSentence };
