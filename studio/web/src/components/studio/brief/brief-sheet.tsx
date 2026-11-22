'use client';

/**
 * The Brief, opened beside the interview: every section to read and edit, what to settle before approving, and the
 * Approve itself — so a person can look closer without leaving the conversation.
 */
import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { Brief } from 'studio-shared';
import { BriefSections } from '@/components/studio/brief/brief-sections';
import { ApprovePanel, LintPanel, approveState } from '@/components/studio/brief/chrome';
import * as E from '@/components/studio/brief/editors';
import { Ghost } from '@/components/studio/primitives';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useBrief, useJobs, usePatchBrief, useSpecModel } from '@/lib/studio/api';
import { useApproveAndBuild } from '@/lib/studio/use-approve-and-build';

/** `locked`: why the Brief can't be approved or edited yet (the interview isn't done): it opens to read only. */
export function BriefSheet({ slug, open, onOpenChange, locked = null }: { slug: string; open: boolean; onOpenChange: (open: boolean) => void; locked?: string | null }) {
  const { data: view } = useBrief(slug);
  const { data: jobs } = useJobs(slug);
  const look = useSpecModel(slug, open).data?.look ?? null;
  const patch = usePatchBrief(slug);
  const approve = useApproveAndBuild(slug);
  const qc = useQueryClient();
  // the look and the demo data being made for this Brief: read the Brief again when the job making them ends
  const preparing = !!jobs?.some((j) => j.kind === 'LOOK' && (j.status === 'RUNNING' || j.status === 'QUEUED'));
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !preparing) void qc.invalidateQueries({ queryKey: ['studio', 'brief', slug] });
    was.current = preparing;
  }, [preparing, qc, slug]);

  const latest = view ? Math.max(...view.versions.map((v) => v.version)) : 0;
  const save = async (next: Brief) => {
    await patch.mutateAsync({ data: E.normaliseKeys(next) });
    toast.success(view?.approvedAt ? `Saved as v${latest + 1}` : 'Saved');
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto bg-background p-0 sm:max-w-[min(68rem,94vw)] [&>button:last-child]:z-30">
        <SheetHeader className="sticky top-0 z-20 gap-3 border-b border-border bg-background/95 px-6 py-4 backdrop-blur-[6px] sm:px-10">
          <div className="flex flex-wrap items-end justify-between gap-4 pr-8">
            <div>
              <SheetTitle className="studio-display text-[1.75rem] font-normal leading-tight">The brief</SheetTitle>
              <SheetDescription className="text-meta">{locked ? 'Everything Studio will build from, as it is written so far.' : 'Everything Studio will build from. Edit any section; approving builds the app from this version.'}</SheetDescription>
            </div>
            {view && locked ? (
              <p className="max-w-[24rem] text-meta text-muted-foreground">{locked}</p>
            ) : view ? (
              <div className="w-full sm:w-auto sm:min-w-[22rem]">
                <ApprovePanel compact view={view} slug={slug} state={approveState(view, true, jobs)} onApprove={() => void approve.approve()} pending={approve.pending} />
              </div>
            ) : null}
          </div>
        </SheetHeader>
        <div className="space-y-14 px-6 py-8 sm:px-10">
          {!view ? (
            <div className="space-y-10">{[0, 1, 2].map((i) => <div key={i} className="space-y-3"><Ghost className="h-7 w-48" /><Ghost className="h-4 w-full" /><Ghost className="h-4 w-3/4" /></div>)}</div>
          ) : (
            <>
              {!locked && <LintPanel items={view.lint} />}
              <BriefSections b={view.data} editable={!locked} onSave={save} look={look} preparing={preparing} />
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
