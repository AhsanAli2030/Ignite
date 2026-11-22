'use client';

/**
 * A website's Brief, opened beside the interview: every section to read and edit, what to settle, and Approve on top —
 * so a person can look closer without leaving the conversation. Read only while the interview isn't done.
 */
import { SiteBriefPage } from '@/components/studio/site/brief';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';

export function SiteBriefSheet({ slug, open, onOpenChange, locked = null }: { slug: string; open: boolean; onOpenChange: (open: boolean) => void; locked?: string | null }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto bg-background p-0 sm:max-w-[min(68rem,94vw)] [&>button:last-child]:z-30">
        <SheetHeader className="sticky top-0 z-20 border-b border-border bg-background/95 px-6 py-4 backdrop-blur-[6px] sm:px-10">
          <SheetTitle className="studio-display pr-8 text-[1.75rem] font-normal leading-tight">The brief</SheetTitle>
          <SheetDescription className="text-meta">{locked ? 'Everything Studio will build from, as it is written so far.' : 'Everything Studio will build from. Edit any section; approving builds the site from this version.'}</SheetDescription>
        </SheetHeader>
        <div className="px-6 py-8 sm:px-10">{open && <SiteBriefPage slug={slug} embedded={{ locked }} />}</div>
      </SheetContent>
    </Sheet>
  );
}
