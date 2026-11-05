'use client';

import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { UsageBoard } from '@/components/studio/usage/usage-view';
import { useUsage } from '@/lib/studio/api';
import { useWorkspace } from './workspace-frame';

/** `?sheet=usage`: what the project has spent, by phase (the old Usage page, now from the project switcher). */
export function UsageSheet({ onClose }: { onClose: () => void }) {
  const { slug, project } = useWorkspace();
  const { data, isLoading, error } = useUsage(slug);
  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-[min(760px,100vw)] overflow-y-auto sm:max-w-none">
        <SheetHeader>
          <SheetTitle>Usage</SheetTitle>
          <SheetDescription>Every model call since the first answer: tokens in and out, and what they cost.</SheetDescription>
        </SheetHeader>
        <div className="px-4 pb-8">
          {isLoading ? null
            : error || !data ? <p className="text-muted-foreground">Usage couldn’t be loaded.</p>
            : !data.entries.length ? <p className="text-muted-foreground">Nothing spent yet.</p>
            : <UsageBoard u={data} site={project?.kind === 'SITE'} />}
        </div>
      </SheetContent>
    </Sheet>
  );
}
