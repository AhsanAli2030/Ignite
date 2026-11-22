'use client';

/**
 * The person's own 3D models: .glb files of their real products, which the Plan uses first (Studio compresses and
 * renders each one; a site with depth also takes them apart). Always on offer: uploading one asks for live 3D, so a site
 * without it gets it (a new brief version once the brief is approved).
 */
import { useRef } from 'react';
import { Box, Loader2, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { PART_LABEL } from 'studio-shared';
import { useOwnModels, useRemoveOwnModel, useUploadOwnModel } from '@/lib/studio/api';
import { cn } from '@/lib/utils';

export function OwnModels({ slug, className }: { slug: string; className?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const list = useOwnModels(slug);
  const upload = useUploadOwnModel(slug);
  const remove = useRemoveOwnModel(slug);
  const pick = async (files: FileList | null) => {
    for (const f of Array.from(files ?? [])) {
      try {
        const out = await upload.mutateAsync({ file: f, label: f.name.replace(/\.[^.]+$/, '') });
        if (out.kitAdded) toast.success(`${PART_LABEL[out.kitAdded]} added to the brief: Studio plans the site with your model`);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : `${f.name} couldn’t be uploaded`);
      }
    }
    if (input.current) input.current.value = '';
  };
  const models = list.data ?? [];
  return (
    <div className={cn('flex flex-wrap items-center gap-2 text-meta', className)}>
      <span className="text-muted-foreground">Your 3D models</span>
      {models.map((m) => (
        <span key={m.key} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card py-0.5 pl-2.5 pr-1">
          <Box className="size-3.5 text-muted-foreground" aria-hidden />
          <span className="max-w-40 truncate">{m.label}</span>
          <span className="text-faint">{(m.bytes / 1048576).toFixed(1)} MB</span>
          <button type="button" aria-label={`Remove ${m.label}`} onClick={() => remove.mutate(m.key)} className="grid size-5 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
            <X className="size-3" />
          </button>
        </span>
      ))}
      <input ref={input} type="file" accept=".glb,model/gltf-binary" multiple className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => pick(e.target.files)} />
      <button type="button" onClick={() => input.current?.click()} disabled={upload.isPending} className="inline-flex items-center gap-1 rounded-full border border-dashed border-border-strong px-2.5 py-0.5 text-muted-foreground transition-colors hover:text-foreground disabled:opacity-60">
        {upload.isPending ? <Loader2 className="size-3.5 motion-safe:animate-spin" /> : <Plus className="size-3.5" />}
        {upload.isPending ? 'Uploading…' : 'Add .glb'}
      </button>
      {!models.length && <span className="text-faint">Optional: your real products in 3D (.glb, up to 40 MB). A model gives the site live 3D, to turn and zoom.</span>}
    </div>
  );
}
