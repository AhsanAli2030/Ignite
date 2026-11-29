'use client';

/**
 * Kit element `upload`: a photo or a document, picked from the device or dropped on the box, sent to the API and held in
 * the form as a link. It fills any text input, so a spec needs no new kind of field.
 */
import * as React from 'react';
import { FileIcon, Loader2Icon, UploadCloudIcon, XIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { api } from './api';
import { part, type ElBase, type ElForm } from './el-kit';
import { imageUrl, srcOf } from './image';
import { t } from './text';

export function ElUpload({
  form,
  name,
  accept = 'image',
  label,
  hint,
  studio,
  parts,
  className,
}: ElBase & ElForm & { name: string; accept?: 'image' | 'document' | 'any'; label?: string; hint?: string }) {
  const id = React.useId();
  const input = React.useRef<HTMLInputElement>(null);
  const [busy, setBusy] = React.useState(false);
  const [problem, setProblem] = React.useState<string | null>(null);
  const [over, setOver] = React.useState(false);
  const [fileName, setFileName] = React.useState<string | null>(null);
  // an edit form starts from the record's own file, which is an object: its text is "[object Object]" (QA 2026-11-29)
  const value = srcOf(form?.values[name]);
  const isImage = accept === 'image' || /\.(png|jpe?g|gif|webp)$/i.test(fileName ?? '');
  const types = accept === 'image' ? 'image/*' : accept === 'document' ? 'application/pdf,image/*' : undefined;

  const send = async (file: File | undefined) => {
    if (!file || !form) return;
    setProblem(null);
    if (accept === 'image' && !file.type.startsWith('image/')) {
      setProblem(t('el.upload.notImage'));
      return;
    }
    setBusy(true);
    try {
      const saved = await api.upload(file, accept === 'image' ? 'image' : undefined);
      form.set(name, `/api/files/${encodeURIComponent(saved.key)}`);
      setFileName(saved.filename);
    } catch {
      setProblem(t('el.upload.failed'));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <div data-cc-upload={name} {...part('upload', 'root', parts, cn('grid gap-1.5', className), busy ? 'busy' : problem ? 'error' : value ? 'filled' : 'empty')} data-studio={studio}>
      {label ? (
        <label htmlFor={id} {...part('upload', 'label', parts, 'text-sm font-medium text-foreground')}>
          {label}
        </label>
      ) : null}
      {value ? (
        <div {...part('upload', 'preview', parts, 'flex items-center gap-3 rounded-xl border border-border bg-card p-2.5')}>
          {isImage ? <img src={imageUrl(value, 160)} alt="" className="size-14 rounded-lg object-cover" /> : <FileIcon aria-hidden className="size-8 text-muted-foreground" />}
          <span className="min-w-0 flex-1 truncate text-sm text-foreground">{fileName ?? t('el.upload.saved')}</span>
          <button
            type="button"
            onClick={() => {
              form?.set(name, '');
              setFileName(null);
            }}
            aria-label={t('el.upload.remove')}
            {...part('upload', 'remove', parts, 'inline-flex size-9 items-center justify-center rounded-lg text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring')}
          >
            <XIcon aria-hidden className="size-4" />
          </button>
        </div>
      ) : (
        <label
          htmlFor={id}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            void send(e.dataTransfer.files[0]);
          }}
          {...part(
            'upload',
            'drop',
            parts,
            cn(
              'flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border border-dashed border-border bg-card px-4 py-6 text-center text-sm text-muted-foreground transition-colors hover:border-primary focus-within:ring-2 focus-within:ring-ring',
              over && 'border-primary bg-primary/5',
            ),
          )}
        >
          {busy ? <Loader2Icon aria-hidden className="size-6 animate-spin" /> : <UploadCloudIcon aria-hidden className="size-6" />}
          <span>{busy ? t('el.upload.sending') : t('el.upload.prompt')}</span>
          <input ref={input} id={id} type="file" accept={types} disabled={busy} className="sr-only" onChange={(e) => void send(e.target.files?.[0])} />
        </label>
      )}
      {hint && !problem ? <p {...part('upload', 'hint', parts, 'text-xs text-muted-foreground')}>{hint}</p> : null}
      {problem ? (
        <p role="alert" {...part('upload', 'error', parts, 'text-xs text-danger')}>
          {problem}
        </p>
      ) : null}
    </div>
  );
}
