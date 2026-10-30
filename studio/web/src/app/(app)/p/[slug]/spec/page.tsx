'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, use, useCallback, useMemo, useState } from 'react';
import { Download, FolderTree } from 'lucide-react';
import { toast } from 'sonner';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { EmptyNote, Eyebrow, Ghost, ago } from '@/components/studio/primitives';
import { FileTree, flatten } from '@/components/studio/spec/file-tree';
import { JsonView } from '@/components/studio/spec/json-view';
import { MarkdownView } from '@/components/studio/spec/markdown-view';
import { useSpec, useSpecFile } from '@/lib/studio/api';

const bytesOf = (s: string) => new TextEncoder().encode(s).length;
const size = (b: number) => (b < 1024 ? `${b} B` : b < 1024 * 1024 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1024 / 1024).toFixed(2)} MB`);

function SpecReader({ slug }: { slug: string }) {
  const { data, isLoading, error } = useSpec(slug);
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [filesOpen, setFilesOpen] = useState(false);

  const files = useMemo(() => (data?.tree ? flatten(data.tree) : []), [data]);
  const requested = params.get('file');
  const current = files.find((f) => f.path === requested)?.path ?? files.find((f) => f.path === 'README.md')?.path ?? files.find((f) => f.path.endsWith('.manifest.json'))?.path ?? files[0]?.path ?? null;
  const file = useSpecFile(slug, current);

  const open = useCallback((p: string) => {
    if (!files.some((f) => f.path === p)) {
      toast(`“${p}” isn’t part of the spec folder.`);
      return;
    }
    router.replace(`${pathname}?file=${encodeURIComponent(p)}`, { scroll: false });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [files, pathname, router]);

  if (isLoading) {
    return (
      <div className="grid gap-10 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <div className="hidden space-y-2 lg:block">{Array.from({ length: 9 }, (_, i) => <Ghost key={i} className="h-5 w-44" />)}</div>
        <div className="space-y-4"><Ghost className="h-3 w-56" /><Ghost className="h-10 w-96 max-w-full" /><Ghost className="h-4 w-full max-w-2xl" /><Ghost className="h-4 w-full max-w-xl" /></div>
      </div>
    );
  }
  if (error) return <EmptyNote title="The spec couldn’t be loaded.">Check that the Studio API is running, then reload the page.</EmptyNote>;
  if (!data?.tree) {
    return (
      <EmptyNote
        title="The spec is written during the first build."
        action={<div className="flex flex-wrap gap-5 text-sm"><Link href={`/p/${slug}/brief`} className="underline underline-offset-4">Review the brief</Link><Link href={`/p/${slug}/build`} className="text-muted-foreground underline decoration-border-strong underline-offset-4 hover:text-foreground">See the build status</Link></div>}
      >
        Studio turns the approved brief into a full spec folder — product spec, data model, access, flows, design and the generator’s manifest — then builds the app from it.
      </EmptyNote>
    );
  }

  const build = data.builds[0];
  const content = file.data?.content ?? '';
  const bytes = bytesOf(content);
  const isJson = current?.endsWith('.json');
  const tree = <FileTree nodes={data.tree} current={current ?? ''} onSelect={open} />;

  return (
    <div className="grid gap-8 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-14">
      <aside className="hidden lg:block">
        <div className="sticky top-24 max-h-[calc(100dvh-7rem)] overflow-y-auto pr-1">
          <Eyebrow className="mb-3 px-2">{files.length} files</Eyebrow>
          {tree}
        </div>
      </aside>

      <section className="min-w-0" aria-label="Spec reader">
        <header className="mb-8 flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0 space-y-1.5">
            <div className="flex items-center gap-3">
              <Sheet open={filesOpen} onOpenChange={setFilesOpen}>
                <SheetTrigger className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border-strong px-2.5 text-sm hover:bg-muted lg:hidden"><FolderTree className="size-3.5" /> Files</SheetTrigger>
                <SheetContent side="left" className="w-[19rem] max-w-[88vw] overflow-y-auto bg-background p-5">
                  <SheetHeader className="p-0 pb-3"><SheetTitle className="studio-display text-xl font-normal">Spec files</SheetTitle></SheetHeader>
                  <FileTree nodes={data.tree} current={current ?? ''} onSelect={(p) => { setFilesOpen(false); open(p); }} />
                </SheetContent>
              </Sheet>
              <span className="studio-num truncate text-sm text-foreground">{current}</span>
            </div>
            <p className="text-meta text-muted-foreground">
              {file.data ? <span className="studio-num">{size(bytes)}</span> : '…'}
              {build && <> · Built in <Link href={`/p/${slug}/build/${build.jobId}`} className="studio-num text-foreground underline decoration-border-strong underline-offset-4 hover:decoration-foreground">#{build.number}</Link> from brief v{build.briefVersion}, {ago(build.endedAt)}</>}
            </p>
          </div>
          <button type="button" onClick={() => toast('Downloads arrive with the real API.')} className="inline-flex shrink-0 items-center gap-1.5 self-start text-sm text-muted-foreground underline decoration-border-strong underline-offset-4 hover:text-foreground hover:decoration-foreground sm:self-auto">
            <Download className="size-3.5" /> Download spec (.zip)
          </button>
        </header>

        {file.isLoading ? (
          <div className="max-w-[46rem] space-y-4"><Ghost className="h-10 w-2/3" /><Ghost className="h-4 w-full" /><Ghost className="h-4 w-11/12" /><Ghost className="h-4 w-4/5" /><Ghost className="h-40 w-full" /></div>
        ) : file.error ? (
          <EmptyNote title="This file couldn’t be opened.">It may have been renamed in a later build. Pick another file from the list.</EmptyNote>
        ) : isJson ? (
          <JsonView content={content} bytes={bytes} />
        ) : (
          <MarkdownView content={content} path={current ?? ''} onOpen={open} />
        )}
      </section>
    </div>
  );
}

export default function SpecPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  return (
    <Suspense>
      <SpecReader slug={slug} />
    </Suspense>
  );
}
