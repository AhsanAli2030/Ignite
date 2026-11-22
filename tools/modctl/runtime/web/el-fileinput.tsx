'use client';

/**
 * Kit element `fileInput`: a record's file or image field, changed in place. Picking, dropping or pasting a file
 * uploads it to that field (the API checks the kind and the size, and that the person may change the record), and the
 * record keeps it at once; a replaced or removed file is deleted by the API. Variants: `dropzone` (a dashed area),
 * `button` (one button and the file), `avatar` (a round image with a change button on it), `gallery` (a grid of
 * images that grows). Read-only: the file, nothing to change.
 */
import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Camera, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { api } from './api';
import { FileInput, type KindInfo } from './controls';
import { CropDialog } from './crop';
import { part, type ElBase } from './el-kit';
import { FileLink, ImageThumb } from './kind-values';
import { asFile, fileHref, isImage, type FileValue } from './kinds';
import { t } from './text';

export function ElFileInput({ record, entity, info, label, hint, readOnly, crop, round, variant = 'dropzone', studio, parts, className }: ElBase & { record?: any; entity?: string; field?: string; info?: KindInfo; label?: string; hint?: string; readOnly?: boolean; crop?: number; round?: boolean }) {
  const qc = useQueryClient();
  const [value, setValue] = React.useState<unknown>(record?.[info?.name ?? '']);
  const [state, setState] = React.useState<'idle' | 'saving' | 'error'>('idle');
  const [error, setError] = React.useState<string | null>(null);
  const [cropping, setCropping] = React.useState<File | null>(null);
  const id = React.useId();
  React.useEffect(() => setValue(record?.[info?.name ?? '']), [record, info?.name]);
  if (!info || !entity) return null;
  const many = info.type === 'list';
  const save = async (next: unknown) => {
    const prev = value;
    setValue(next);
    if (!record?.id) return;
    setState('saving');
    setError(null);
    try {
      const saved = await api.update(entity, record.id, { [info.name]: next });
      setValue(saved?.[info.name] ?? next);
      setState('idle');
      void qc.invalidateQueries();
    } catch (err) {
      setValue(prev);
      setState('error');
      setError((err as { message?: string })?.message ?? t('kind.file.failed', { name: info.label, reason: '' }));
    }
  };
  const files = (many ? (Array.isArray(value) ? value : []) : value ? [value] : []).map(asFile).filter((x): x is FileValue => !!x);
  const heading = label ?? info.label;
  if (variant === 'avatar') {
    const f = files[0];
    const input = React.createElement('input', {
      type: 'file',
      accept: 'image/*',
      hidden: true,
      id: `${id}-file`,
      disabled: readOnly || state === 'saving',
      onChange: async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        // with `crop`, the picture is cropped (round, it is an avatar) before it is uploaded
        if (crop && /^image\//.test(file.type)) return setCropping(file);
        await send(file);
      },
    });
    async function send(file: File) {
        if (!entity || !info) return;
        setState('saving');
        try {
          const up = await api.uploadField(entity, info.name, file, { recordId: record?.id });
          await save({ id: up.id, name: up.name, size: up.size, mime: up.mime, kind: up.kind, url: up.url, width: up.width, height: up.height });
        } catch (err) {
          setState('error');
          setError((err as Error).message);
        }
    }
    return (
      <div role="group" aria-labelledby={`${id}-label`} data-variant={variant} {...part('fileInput', 'root', parts, cn('inline-grid justify-items-center gap-2', className))} data-studio={studio}>
        <span id={`${id}-label`} className="sr-only">
          {heading}
        </span>
        <span className="relative">
          {f && fileHref(f, 192) ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={fileHref(f, 192)!} alt={heading} {...part('fileInput', 'preview', parts, 'size-24 rounded-full border border-border bg-muted object-cover')} />
          ) : (
            <span aria-hidden {...part('fileInput', 'preview', parts, 'flex size-24 items-center justify-center rounded-full border border-dashed border-border bg-muted text-muted-foreground')}>
              <Camera className="size-6" />
            </span>
          )}
          {!readOnly ? (
            <label htmlFor={`${id}-file`} className="absolute -bottom-1 -end-1 inline-flex size-9 cursor-pointer items-center justify-center rounded-full border border-border bg-background text-foreground shadow-sm transition hover:bg-muted focus-within:ring-2 focus-within:ring-ring">
              {state === 'saving' ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Camera aria-hidden className="size-4" />}
              <span className="sr-only">{f ? t('kind.file.replace') : t('kind.file.chooseImage')}</span>
              {input}
            </label>
          ) : null}
        </span>
        {crop ? <CropDialog file={cropping} aspect={crop} round={round ?? true} onDone={(f) => { setCropping(null); void send(f); }} onCancel={() => setCropping(null)} /> : null}
        {state === 'error' && error ? (
          <p role="alert" {...part('fileInput', 'error', parts, 'max-w-48 text-center text-xs text-danger')}>
            {error}
          </p>
        ) : null}
      </div>
    );
  }
  return (
    <div role="group" aria-labelledby={`${id}-label`} data-variant={variant} {...part('fileInput', 'root', parts, cn('grid gap-2', className))} data-studio={studio}>
      <span id={`${id}-label`} {...part('fileInput', 'label', parts, 'text-sm font-medium text-foreground')}>
        {heading}
      </span>
      {readOnly ? (
        files.length ? (
          <div className={cn(variant === 'gallery' ? 'grid grid-cols-[repeat(auto-fill,minmax(6rem,1fr))] gap-2' : 'grid gap-1.5')}>
            {files.map((f, i) => (isImage(f, info) ? <ImageThumb key={f.id ?? f.url} file={f} alt={`${heading} ${i + 1}`} size="md" /> : <FileLink key={f.id ?? f.url} file={f} />))}
          </div>
        ) : (
          <span className="text-sm text-muted-foreground">—</span>
        )
      ) : (
        <div {...part('fileInput', 'drop', parts)} aria-busy={state === 'saving'}>
          <FileInput id={`${id}-pick`} info={{ ...info, entity, recordId: record?.id }} value={value} onChange={(v) => void save(v)} multiple={many} look={variant === 'button' ? 'button' : variant === 'gallery' ? 'gallery' : 'drop'} crop={crop} round={round} disabled={state === 'saving'} invalid={state === 'error'} describedBy={hint ? `${id}-hint` : undefined} />
        </div>
      )}
      {state === 'saving' ? (
        <p role="status" {...part('fileInput', 'progress', parts, 'inline-flex items-center gap-1.5 text-xs text-muted-foreground')}>
          <Loader2 aria-hidden className="size-3.5 animate-spin" />
          {t('el.fileInput.saving')}
        </p>
      ) : null}
      {state === 'error' && error ? (
        <p role="alert" {...part('fileInput', 'error', parts, 'text-xs text-danger')}>
          {error}
        </p>
      ) : null}
      {hint ? (
        <p id={`${id}-hint`} {...part('fileInput', 'hint', parts, 'text-xs text-muted-foreground')}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}
