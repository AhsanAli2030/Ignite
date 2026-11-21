'use client';

import { use, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { Brief } from 'studio-shared';
import { ApprovePanel, ApproveSentence, LintPanel, Toc, VersionPicker, approveState } from '@/components/studio/brief/chrome';
import * as E from '@/components/studio/brief/editors';
import { BriefSections } from '@/components/studio/brief/brief-sections';
import { EmptyNote, Ghost } from '@/components/studio/primitives';
import { useBrief, useJobs, usePatchBrief, useProject, useSpecModel } from '@/lib/studio/api';
import { useApproveAndBuild } from '@/lib/studio/use-approve-and-build';
import { SiteBriefPage } from '@/components/studio/site/brief';

/** A website's Brief is its own (site sections, images); an app's is below. */
export default function BriefPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const { data: project } = useProject(slug);
  if (!project) return <div className="space-y-10">{[0, 1, 2].map((i) => <div key={i} className="space-y-3"><Ghost className="h-7 w-48" /><Ghost className="h-4 w-full" /><Ghost className="h-4 w-3/4" /></div>)}</div>;
  return project.kind === 'SITE' ? <SiteBriefPage slug={slug} /> : <AppBrief slug={slug} />;
}

function AppBrief({ slug }: { slug: string }) {
  const [version, setVersion] = useState<number | undefined>();
  const { data: view, isLoading, error } = useBrief(slug, version);
  const { data: jobs } = useJobs(slug);
  // the look a build gave the app, shown in the Design section
  const look = useSpecModel(slug).data?.look ?? null;
  const patch = usePatchBrief(slug);
  // when the job making the look and the demo data ends, the Brief is read again: it carries them now
  const qc = useQueryClient();
  const prepping = !!jobs?.some((j) => j.kind === 'LOOK' && (j.status === 'RUNNING' || j.status === 'QUEUED'));
  const wasPrepping = useRef(false);
  useEffect(() => {
    if (wasPrepping.current && !prepping) void qc.invalidateQueries({ queryKey: ['studio', 'brief', slug] });
    wasPrepping.current = prepping;
  }, [prepping, qc, slug]);
  const approve = useApproveAndBuild(slug);

  if (isLoading) {
    return (
      <div className="grid gap-10 lg:grid-cols-[13.5rem_minmax(0,1fr)] lg:gap-14">
        <div className="hidden space-y-2 lg:block">{Array.from({ length: 10 }, (_, i) => <Ghost key={i} className="h-6 w-full" />)}</div>
        <div className="space-y-10">{[0, 1, 2].map((i) => <div key={i} className="space-y-3"><Ghost className="h-7 w-48" /><Ghost className="h-4 w-full" /><Ghost className="h-4 w-3/4" /></div>)}</div>
      </div>
    );
  }
  if (error || !view) {
    return <EmptyNote title="The brief couldn’t be loaded.">{error instanceof Error ? error.message : 'Reload the page to try again.'}</EmptyNote>;
  }

  const b = view.data;
  const latest = Math.max(...view.versions.map((v) => v.version));
  const isLatest = view.version === latest;
  const editable = isLatest;
  const state = approveState(view, isLatest, jobs);

  const save = async (next: Brief) => {
    await patch.mutateAsync({ data: E.normaliseKeys(next) });
    setVersion(undefined);
    toast.success(view.approvedAt ? `Saved as v${latest + 1}` : 'Saved');
  };

  const onApprove = () => void approve.approve();

  // the look and the demo data being made for this Brief (one job, when the interview finished)
  const preparing = !!jobs?.some((j) => j.kind === 'LOOK' && (j.status === 'RUNNING' || j.status === 'QUEUED'));
  const cov = view.detail.byDimension;

  return (
    <div className="grid gap-10 pb-24 lg:grid-cols-[13.5rem_minmax(0,1fr)] lg:gap-14 lg:pb-0">
      <aside className="hidden lg:block">
        <div className="sticky top-24 space-y-8">
          <Toc byDimension={cov} />
          <ApprovePanel view={view} slug={slug} state={state} onApprove={onApprove} pending={approve.pending} />
        </div>
      </aside>

      <div className="min-w-0 space-y-14">
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <VersionPicker view={view} onPick={setVersion} />
            <p className="text-meta text-muted-foreground lg:hidden"><ApproveSentence s={state} slug={slug} oneRun={b.skeleton === 1} /></p>
            <p className="hidden text-meta text-muted-foreground lg:block">
              {!isLatest ? 'Read-only: an earlier version.' : view.approvedAt ? 'Approved. Editing starts a new version.' : 'The working draft. Edit any section; the interview keeps filling it too.'}
            </p>
          </div>
          {isLatest && <LintPanel items={view.lint} />}
        </div>

        <BriefSections b={b} editable={editable} onSave={save} look={look} preparing={preparing} />
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 px-4 py-3 backdrop-blur-[6px] lg:hidden">
        <ApprovePanel compact view={view} slug={slug} state={state} onApprove={onApprove} pending={approve.pending} />
      </div>
    </div>
  );
}
