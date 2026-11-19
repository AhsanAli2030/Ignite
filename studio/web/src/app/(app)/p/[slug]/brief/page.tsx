'use client';

import { useRouter } from 'next/navigation';
import { use, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { Brief } from 'studio-shared';
import { ApprovePanel, ApproveSentence, LintPanel, SECTIONS, Toc, VersionPicker, approveState } from '@/components/studio/brief/chrome';
import * as E from '@/components/studio/brief/editors';
import { Section } from '@/components/studio/brief/section';
import { SkeletonSection } from '@/components/studio/brief/skeleton';
import * as V from '@/components/studio/brief/views';
import { EmptyNote, Ghost } from '@/components/studio/primitives';
import { useApproveBrief, useBrief, useJobs, usePatchBrief, useProject, useSpecModel } from '@/lib/studio/api';
import { SiteBriefPage } from '@/components/studio/site/brief';

/** A website's Brief is its own (site sections, images); an app's is below. */
export default function BriefPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const { data: project } = useProject(slug);
  if (!project) return <div className="space-y-10">{[0, 1, 2].map((i) => <div key={i} className="space-y-3"><Ghost className="h-7 w-48" /><Ghost className="h-4 w-full" /><Ghost className="h-4 w-3/4" /></div>)}</div>;
  return project.kind === 'SITE' ? <SiteBriefPage slug={slug} /> : <AppBrief slug={slug} />;
}

function AppBrief({ slug }: { slug: string }) {
  const router = useRouter();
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
  const approve = useApproveBrief(slug);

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

  const onApprove = async () => {
    try {
      await approve.mutateAsync();
      router.push(`/p/${slug}/spec`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'The brief couldn’t be approved');
    }
  };

  const common = { brief: b, editable, onSave: save };
  // the look and the demo data being made for this Brief (one job, when the interview finished)
  const preparing = !!jobs?.some((j) => j.kind === 'LOOK' && (j.status === 'RUNNING' || j.status === 'QUEUED'));
  const cov = view.detail.byDimension;
  const n = (id: string) => SECTIONS.findIndex((s) => s.id === id) + 1;

  return (
    <div className="grid gap-10 pb-24 lg:grid-cols-[13.5rem_minmax(0,1fr)] lg:gap-14 lg:pb-0">
      <aside className="hidden lg:block">
        <div className="sticky top-24 space-y-8">
          <Toc byDimension={cov} />
          <ApprovePanel view={view} slug={slug} state={state} onApprove={onApprove} pending={approve.isPending} />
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

        <Section n={n('overview')} id="overview" title="Overview" {...common} view={<V.OverviewView b={b} />} edit={(d, set) => <E.OverviewEdit d={d} set={set} />} />
        <Section n={n('roles')} id="roles" title="Roles and sign-in" {...common} empty={!b.roles.length} aside={<span className="studio-num">{b.roles.length}</span>} view={<><V.RolesView b={b} /><V.AccessView b={b} /></>} edit={(d, set) => <><E.RolesEdit d={d} set={set} /><E.AccessEdit d={d} set={set} /></>} />
        <Section n={n('records')} id="records" title="Records" {...common} empty={!b.records.length} aside={<span className="studio-num">{b.records.length}</span>} view={<V.RecordsView b={b} />} edit={(d, set) => <E.RecordsEdit d={d} set={set} />} />
        <Section n={n('lifecycles')} id="lifecycles" title="Lifecycles" {...common} empty={!b.lifecycles.length} view={<V.LifecyclesView b={b} />} edit={(d, set) => <E.LifecyclesEdit d={d} set={set} />} />
        <SkeletonSection b={b} />
        <Section n={n('rules')} id="rules" title="Rules" {...common} empty={!b.rules.length} aside={<span className="studio-num">{b.rules.length}</span>} view={<V.RulesView b={b} />} edit={(d, set) => <E.RulesEdit d={d} set={set} />} />
        <Section n={n('screens')} id="screens" title="Screens" {...common} empty={!b.screens.length} aside={<span className="studio-num">{b.screens.length}</span>} view={<V.ScreensView b={b} />} edit={(d, set) => <E.ScreensEdit d={d} set={set} />} />
        <Section n={n('components')} id="components" title="Components" {...common} empty={!b.components.length} aside={<span className="studio-num">{b.components.length}</span>} view={<V.ComponentsView b={b} />} edit={(d, set) => <E.ComponentsEdit d={d} set={set} />} />
        <Section n={n('notifications')} id="notifications" title="Notifications" {...common} empty={!b.notifications.length} view={<V.NotificationsView b={b} />} edit={(d, set) => <E.NotificationsEdit d={d} set={set} />} />
        <Section n={n('reports')} id="reports" title="Reports" {...common} empty={!b.reports.length} view={<V.ReportsView b={b} />} edit={(d, set) => <E.ReportsEdit d={d} set={set} />} />
        <Section n={n('design')} id="design" title="Design" {...common} empty={!b.design.direction && !b.design.palette.accent} view={<V.DesignView b={b} look={look} designing={preparing} />} edit={(d, set) => <E.DesignEdit d={d} set={set} />} />
        <Section n={n('demo')} id="demo" title="Demo data" {...common} empty={!b.demo.personas.length} view={<V.DemoView b={b} preparing={preparing} />} edit={(d, set) => <E.DemoEdit d={d} set={set} />} />
        {b.openQuestions.length > 0 && (
          <section className="space-y-3 border-t border-border pt-4">
            <h2 className="studio-display text-[1.375rem]">Open questions</h2>
            <ul className="space-y-2">{b.openQuestions.map((q, i) => <li key={i} className="border-l border-border-strong pl-3 text-[0.9375rem] text-muted-foreground">{q}</li>)}</ul>
          </section>
        )}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 px-4 py-3 backdrop-blur-[6px] lg:hidden">
        <ApprovePanel compact view={view} slug={slug} state={state} onApprove={onApprove} pending={approve.isPending} />
      </div>
    </div>
  );
}
