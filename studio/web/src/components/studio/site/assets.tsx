'use client';

/**
 * A website's logo and photos: attach them (interview, brief, preview chat), see them as chips or a grid, and say
 * what each one shows. Uploads belong to the project, so adding one never changes the brief's version.
 */
import { useRef, useState } from 'react';
import { ImagePlus, Loader2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Textarea } from '@/components/ui/textarea';
import type { SiteAssetView } from '@/lib/mock/studio/site/schemas';
import { srcUrl, usePatchAsset, useRemoveAsset, useUploadAsset } from '@/lib/studio/api';
import { cn } from '@/lib/utils';

const ACCEPT = 'image/png,image/jpeg,image/webp,image/avif,image/svg+xml';

/** A first guess at what a file is: a logo when its name says so (or it's the first SVG), else a photo. */
const guessKind = (f: File, hasLogo: boolean): 'logo' | 'photo' => (!hasLogo && (/logo|wordmark|mark|brand/i.test(f.name) || f.type === 'image/svg+xml') ? 'logo' : 'photo');

/** A button that uploads one or more images. `onDone` hears about each upload (the chat uses it to attach them). */
export function AttachButton({ slug, hasLogo, onDone, label = 'Add logo or photos', className, compact }: { slug: string; hasLogo: boolean; onDone?: (a: SiteAssetView) => void; label?: string; className?: string; compact?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const upload = useUploadAsset(slug);
  const [busy, setBusy] = useState(0);
  const pick = async (files: FileList | null) => {
    if (!files?.length) return;
    let logo = hasLogo;
    setBusy(files.length);
    for (const f of Array.from(files)) {
      const kind = guessKind(f, logo);
      logo ||= kind === 'logo';
      try {
        const a = await upload.mutateAsync({ file: f, kind, label: f.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ') });
        onDone?.(a);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : `${f.name} couldn’t be uploaded`);
      } finally {
        setBusy((n) => n - 1);
      }
    }
    if (input.current) input.current.value = '';
  };
  return (
    <>
      <input ref={input} type="file" accept={ACCEPT} multiple className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => pick(e.target.files)} />
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={busy > 0}
        className={cn('inline-flex items-center gap-1.5 rounded px-1 py-0.5 text-meta text-muted-foreground transition-colors hover:text-foreground disabled:opacity-60', className)}
        aria-label={label}
      >
        {busy ? <Loader2 className="size-3.5 motion-safe:animate-spin" /> : <ImagePlus className="size-3.5" />}
        {!compact && (busy ? `Uploading ${busy}…` : label)}
      </button>
    </>
  );
}

/** Edits one upload's kind, label and description. */
function AssetForm({ slug, a, onClose }: { slug: string; a: SiteAssetView; onClose?: () => void }) {
  const patch = usePatchAsset(slug);
  const remove = useRemoveAsset(slug);
  const [label, setLabel] = useState(a.label);
  const [alt, setAlt] = useState(a.alt);
  const save = (body: { label?: string; alt?: string; kind?: 'logo' | 'photo' }) => patch.mutate({ key: a.key, ...body }, { onError: (e) => toast.error(e.message) });
  return (
    <div className="space-y-3">
      <div className="flex gap-1.5" role="radiogroup" aria-label="What it is">
        {(['logo', 'photo'] as const).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={a.kind === k} onClick={() => save({ kind: k })} className={cn('rounded-md border px-2.5 py-1 text-sm capitalize', a.kind === k ? 'border-foreground/70 bg-card-raised text-foreground' : 'border-border text-muted-foreground hover:text-foreground')}>{k}</button>
        ))}
      </div>
      <label className="block space-y-1"><span className="studio-eyebrow">Label</span><Input className="h-8 bg-card" value={label} onChange={(e) => setLabel(e.target.value)} onBlur={() => label !== a.label && save({ label })} /></label>
      <label className="block space-y-1"><span className="studio-eyebrow">What it shows</span><Textarea rows={2} className="bg-card text-sm" placeholder="For screen readers: “A white living room with a long window…”" value={alt} onChange={(e) => setAlt(e.target.value)} onBlur={() => alt !== a.alt && save({ alt })} /></label>
      <button type="button" onClick={() => remove.mutate(a.key, { onSuccess: () => onClose?.(), onError: (e) => toast.error(e.message) })} className="inline-flex items-center gap-1.5 text-meta text-danger hover:underline"><Trash2 className="size-3.5" /> Remove</button>
    </div>
  );
}

export function AssetImage({ a, className }: { a: SiteAssetView; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- an upload served by Studio, any size or SVG
  return <img src={srcUrl(a.url)} alt={a.alt || a.label} className={cn('object-cover', a.kind === 'logo' && 'object-contain p-1.5', className)} loading="lazy" />;
}

/** The uploads as small chips (interview, chat); each opens its editor. */
export function AssetChips({ slug, assets, className }: { slug: string; assets: SiteAssetView[]; className?: string }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!assets.length) return null;
  return (
    <ul className={cn('flex flex-wrap gap-2', className)} aria-label="Your images">
      {assets.map((a) => (
        <li key={a.key}>
          <Popover open={open === a.key} onOpenChange={(o) => setOpen(o ? a.key : null)}>
            <PopoverTrigger className="group inline-flex max-w-56 items-center gap-2 rounded-md border border-border bg-card py-1 pr-2.5 pl-1 text-left text-sm hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <span className="size-7 shrink-0 overflow-hidden rounded-[4px] border border-border bg-card-raised"><AssetImage a={a} className="size-full" /></span>
              <span className="min-w-0"><span className="block truncate text-[0.8125rem] leading-tight">{a.label || a.file}</span><span className="studio-eyebrow text-[0.5625rem]">{a.kind}{!a.alt && a.kind === 'photo' ? ' · needs a description' : ''}</span></span>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-72"><AssetForm slug={slug} a={a} onClose={() => setOpen(null)} /></PopoverContent>
          </Popover>
        </li>
      ))}
    </ul>
  );
}

/** The brief's Images section: every upload large enough to judge, with its editor beside it. */
export function AssetGrid({ slug, assets, editable }: { slug: string; assets: SiteAssetView[]; editable: boolean }) {
  return (
    <div className="space-y-4">
      {assets.length === 0 ? (
        <p className="text-[0.9375rem] text-faint">No images yet. Studio uses fitting photography and a wordmark until you add your own.</p>
      ) : (
        <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {assets.map((a) => (
            <li key={a.key} className="overflow-hidden rounded-lg border border-border bg-card">
              <div className={cn('aspect-[4/3] border-b border-border', a.kind === 'logo' ? 'bg-card-raised' : 'bg-muted')}><AssetImage a={a} className="size-full" /></div>
              <div className="p-3.5">{editable ? <AssetForm slug={slug} a={a} /> : <div className="space-y-1"><p className="text-sm">{a.label}</p><p className="text-meta text-muted-foreground">{a.alt || 'No description yet'}</p></div>}</div>
            </li>
          ))}
        </ul>
      )}
      {editable && <AttachButton slug={slug} hasLogo={assets.some((a) => a.kind === 'logo')} label="Upload images" className="rounded-md border border-dashed border-border-strong px-3 py-1.5 text-sm" />}
    </div>
  );
}
