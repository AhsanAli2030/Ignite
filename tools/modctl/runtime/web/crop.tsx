'use client';

/**
 * Cropping a picture before it is kept (`fileInput` with `crop`, and image fields whose form asks for it): a dialog
 * with the picture under a frame of the asked shape, a zoom slider, Use and Cancel. The chosen area is cut out in the
 * browser (a canvas, at most 2048 px on its long side) and handed back as a new file, so only the crop is uploaded.
 */
import * as React from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { Engine } from './engine';
import { t } from './text';

type Area = { x: number; y: number; width: number; height: number };

async function cut(file: File, a: Area): Promise<File> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => bad(new Error('image'));
      i.src = url;
    });
    const k = Math.min(1, 2048 / Math.max(a.width, a.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(a.width * k));
    c.height = Math.max(1, Math.round(a.height * k));
    c.getContext('2d')!.drawImage(img, a.x, a.y, a.width, a.height, 0, 0, c.width, c.height);
    const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, type, 0.9));
    if (!blob) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, type === 'image/png' ? '.png' : '.jpg'), { type });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Asks for a crop of `file` (null: closed). Calls `onDone` with the cropped file, or the file as it was on Skip. */
export function CropDialog({ file, aspect, round, onDone, onCancel }: { file: File | null; aspect: number; round?: boolean; onDone: (f: File) => void; onCancel: () => void }) {
  const [zoom, setZoom] = React.useState(1);
  const [area, setArea] = React.useState<Area | null>(null);
  const [busy, setBusy] = React.useState(false);
  const src = React.useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  React.useEffect(() => () => { if (src) URL.revokeObjectURL(src); }, [src]);
  React.useEffect(() => { setZoom(1); setArea(null); }, [file]);
  const use = async () => {
    if (!file) return;
    setBusy(true);
    try {
      onDone(area ? await cut(file, area) : file);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={!!file} onOpenChange={(o) => { if (!o) onCancel(); }}>
      <DialogContent data-el="fileInput" data-part="crop" className="max-w-xl gap-4">
        <DialogHeader>
          <DialogTitle>{t('kind.crop.title')}</DialogTitle>
          <DialogDescription>{t('kind.crop.hint')}</DialogDescription>
        </DialogHeader>
        <div className={cn('relative w-full overflow-hidden rounded-lg bg-muted', aspect >= 1 ? 'h-80' : 'h-[26rem]')}>
          {src ? <Engine name="crop" props={{ src, aspect, round, zoom, onZoom: setZoom, onArea: setArea, label: t('kind.crop.area') }} fallback={<div aria-hidden className="h-full w-full animate-pulse bg-muted motion-reduce:animate-none" />} /> : null}
        </div>
        <label className="flex items-center gap-3 text-sm text-muted-foreground">
          <span className="shrink-0">{t('kind.crop.zoom')}</span>
          <input type="range" min={1} max={4} step={0.05} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="w-full accent-[var(--primary)]" />
        </label>
        <DialogFooter className="gap-2">
          <button type="button" onClick={() => file && onDone(file)} className="inline-flex h-10 items-center rounded-lg px-4 text-sm text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{t('kind.crop.skip')}</button>
          <button type="button" onClick={onCancel} className="inline-flex h-10 items-center rounded-lg border border-border px-4 text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{t('common.cancel')}</button>
          <button type="button" disabled={busy} onClick={() => void use()} className="inline-flex h-10 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{t('kind.crop.use')}</button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
