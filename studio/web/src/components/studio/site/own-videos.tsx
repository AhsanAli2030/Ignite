'use client';

/**
 * A cinematic site's own footage: the person uploads clips of their real place, product or people (.mp4 / .mov), and
 * the Plan offers them first (Studio cuts, grades and encodes each one; their sound is never used). Shown on the
 * interview only once the Cinematic style is chosen.
 */
import { useRef } from 'react';
import { Film, Loader2, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { useOwnVideos, useRemoveOwnVideo, useUploadOwnVideo } from '@/lib/studio/api';
import { cn } from '@/lib/utils';

export function OwnVideos({ slug, className }: { slug: string; className?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const list = useOwnVideos(slug);
  const upload = useUploadOwnVideo(slug);
  const remove = useRemoveOwnVideo(slug);
  const pick = async (files: FileList | null) => {
    for (const f of Array.from(files ?? [])) {
      try {
        await upload.mutateAsync({ file: f, label: f.name.replace(/\.[^.]+$/, '') });
      } catch (e) {
        toast.error(e instanceof Error ? e.message : `${f.name} couldn’t be uploaded`);
      }
    }
    if (input.current) input.current.value = '';
  };
  const models = list.data ?? [];
  return (
    <div className={cn('flex flex-wrap items-center gap-2 text-meta', className)}>
      <span className="text-muted-foreground">Your own footage</span>
      {models.map((m) => (
        <span key={m.key} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card py-0.5 pl-2.5 pr-1">
          <Film className="size-3.5 text-muted-foreground" aria-hidden />
          <span className="max-w-40 truncate">{m.label}</span>
          <span className="text-faint">{(m.bytes / 1048576).toFixed(1)} MB</span>
          <button type="button" aria-label={`Remove ${m.label}`} onClick={() => remove.mutate(m.key)} className="grid size-5 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
            <X className="size-3" />
          </button>
        </span>
      ))}
      <input ref={input} type="file" accept="video/mp4,video/quicktime,.mp4,.mov" multiple className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => pick(e.target.files)} />
      <button type="button" onClick={() => input.current?.click()} disabled={upload.isPending} className="inline-flex items-center gap-1 rounded-full border border-dashed border-border-strong px-2.5 py-0.5 text-muted-foreground transition-colors hover:text-foreground disabled:opacity-60">
        {upload.isPending ? <Loader2 className="size-3.5 motion-safe:animate-spin" /> : <Plus className="size-3.5" />}
        {upload.isPending ? 'Uploading…' : 'Add a clip'}
      </button>
      {!models.length && <span className="text-faint">Optional: clips of your real place or work (.mp4, .mov, up to 200 MB). Without them, Studio finds footage that fits.</span>}
    </div>
  );
}
