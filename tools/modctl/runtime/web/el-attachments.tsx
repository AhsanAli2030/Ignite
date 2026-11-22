'use client';

/**
 * attachments: the files on a record, or the files a create form will hand to the record it makes.
 *
 * Four layouts that look and work differently:
 *   list      a table of files: icon, name, size, who added it and when, download and remove;
 *   grid      thumbnail tiles; a picture opens large, with ← → to the next;
 *   dropzone  a large drop area with the limits spelt out, the files as chips under it;
 *   inline    a paperclip button and a row of chips, for a composer or a narrow column.
 *
 * Files are sent one by one with their own progress (three at a time), checked against the record's rules first (kind,
 * size, how many), and can be retried or cancelled. Pasting an image adds it. The API checks everything again: what a
 * file is comes from its bytes there, and only people who can see the record can read it.
 */
import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ChevronLeft, ChevronRight, Download, FileArchive, FileAudio, FileSpreadsheet, FileText, FileType2, Image as ImageIcon, Loader2, Paperclip, RotateCcw, Trash2, UploadCloud, X } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { api } from './api';
import { part, type ElBase, type ElForm } from './el-kit';
import { timeAgo } from './format';
import { entity as entitySpec } from './spec';
import { t, tn } from './text';
import { type ViewRow } from './view-hooks';

export interface AttachmentsProps extends ElBase, ElForm {
  /** the record the files belong to */
  record?: ViewRow | null;
  /** its entity (the compiler fills it in from `record`, or from the form's) */
  entity?: string;
  /** in a create form: the input that carries the files to the new record */
  name?: string;
  title?: string;
  readOnly?: boolean;
  /** narrow what may be added (never wider than the record's rules) */
  accept?: string[];
}

interface FileRow {
  id: string;
  name: string;
  size: number;
  mime: string;
  kind: string;
  uploaderId: string | null;
  uploaderName?: string | null;
  createdAt: string;
}

interface Pending {
  key: string;
  file: File;
  progress: number;
  state: 'queued' | 'sending' | 'failed';
  error?: string;
  xhr?: XMLHttpRequest;
}

const EL = 'attachments';
const MIME: Record<string, string> = {
  image: 'image/png,image/jpeg,image/gif,image/webp,image/avif',
  pdf: 'application/pdf',
  office: '.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp',
  text: '.txt,.csv,.md,.json,text/plain',
  archive: '.zip,.gz,.7z',
  media: 'audio/*,video/*',
};

/** What a picked file probably is, before the API reads it properly. */
function guess(file: File): string {
  const n = file.name.toLowerCase();
  if (/^image\/(png|jpeg|gif|webp|avif)$/.test(file.type)) return 'image';
  if (file.type === 'application/pdf' || n.endsWith('.pdf')) return 'pdf';
  if (/\.(docx?|xlsx?|pptx?|odt|ods|odp)$/.test(n)) return 'office';
  if (/\.(zip|gz|7z)$/.test(n)) return 'archive';
  if (/^(audio|video)\//.test(file.type)) return 'media';
  if (/\.(svg|html?|xml|js)$/.test(n)) return 'refused';
  if (file.type.startsWith('text/') || /\.(txt|csv|md|json)$/.test(n)) return 'text';
  return 'other';
}

export function sizeText(bytes: number): string {
  if (bytes < 1024) return t('el.files.bytes', { n: bytes });
  if (bytes < 1024 * 1024) return t('el.files.kb', { n: Math.round(bytes / 1024) });
  return t('el.files.mb', { n: (bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0) });
}

function KindIcon({ kind, name, className }: { kind: string; name: string; className?: string }) {
  const n = name.toLowerCase();
  const I = kind === 'image' ? ImageIcon : kind === 'pdf' ? FileType2 : kind === 'archive' ? FileArchive : kind === 'media' ? FileAudio : /\.(xlsx?|ods|csv)$/.test(n) ? FileSpreadsheet : FileText;
  return <I className={className} aria-hidden />;
}

/** A kind of file in words, for the limits line. */
function kindWord(k: string): string {
  switch (k) {
    case 'image':
      return t('el.files.kindImage');
    case 'pdf':
      return t('el.files.kindPdf');
    case 'office':
      return t('el.files.kindOffice');
    case 'text':
      return t('el.files.kindText');
    case 'archive':
      return t('el.files.kindArchive');
    case 'media':
      return t('el.files.kindMedia');
    default:
      return t('el.files.kindAny');
  }
}

const fileUrl = (id: string, download = false) => `/api/attachments/${encodeURIComponent(id)}${download ? '?download=1' : ''}`;

/** One file to the API with its progress; refreshes the session once if it has run out. */
function send(file: File, query: string, onProgress: (p: number) => void, keep: (x: XMLHttpRequest) => void, retried = false): Promise<FileRow> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    keep(xhr);
    xhr.open('POST', `${process.env.NEXT_PUBLIC_API_URL ?? ''}/apis/v1/attachments?${query}`);
    xhr.withCredentials = true;
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = async () => {
      if (xhr.status === 401 && !retried) {
        const ok = await fetch(`${process.env.NEXT_PUBLIC_API_URL ?? ''}/apis/v1/auth/refresh`, { method: 'POST', credentials: 'include' }).then((r) => r.ok).catch(() => false);
        if (ok) return send(file, query, onProgress, keep, true).then(resolve, reject);
      }
      let body: any = null;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        /* not JSON */
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(body as FileRow);
      else reject(new Error(body?.message ?? t('el.files.failed')));
    };
    xhr.onerror = () => reject(new Error(t('el.files.offline')));
    xhr.onabort = () => reject(new Error('aborted'));
    const fd = new FormData();
    fd.append('file', file);
    xhr.send(fd);
  });
}

export function ElAttachments({ v, variant = 'list', studio, parts, className, record, entity, name, form, title, readOnly = false, accept }: AttachmentsProps) {
  const qc = useQueryClient();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const zoneId = React.useId();
  const [stage] = React.useState(() => `st-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`);
  const [pending, setPending] = React.useState<Pending[]>([]);
  const [over, setOver] = React.useState(false);
  const [view, setView] = React.useState<number | null>(null);
  const [announce, setAnnounce] = React.useState('');
  const recordId = record?.id ? String(record.id) : undefined;
  const staged = !recordId && !!name;
  const rules = entity ? entitySpec(entity).attachments : undefined;
  const kinds = (accept?.length ? accept.filter((k) => !rules || rules.accept.includes(k)) : rules?.accept) ?? ['image', 'pdf'];
  const maxMb = rules?.maxMb ?? 20;
  const max = rules?.max ?? 20;
  const canAdd = !readOnly && !!v.user && !!entity && (staged || !!recordId);

  // a create form carries the token; the files are the new record's once it saves
  React.useEffect(() => {
    if (staged && form && name && form.values[name] !== stage) form.set(name, stage);
  }, [staged, form, name, stage]);

  const key = ['attachments', entity ?? '', recordId ?? stage];
  const files = useQuery({
    queryKey: key,
    enabled: !!entity && !!v.user && (staged || !!recordId),
    queryFn: () => api.attachments(staged ? { stage } : { entity: entity!, recordId: recordId! }),
  });
  const rows = (files.data ?? []) as FileRow[];
  const images = rows.filter((r) => r.kind === 'image');

  const query = staged ? `entity=${encodeURIComponent(entity ?? '')}&stage=${stage}` : `entity=${encodeURIComponent(entity ?? '')}&recordId=${encodeURIComponent(recordId ?? '')}`;
  const pump = React.useRef(0);

  const start = React.useCallback(
    (p: Pending) => {
      pump.current++;
      setPending((all) => all.map((x) => (x.key === p.key ? { ...x, state: 'sending', progress: 0, error: undefined } : x)));
      send(
        p.file,
        query,
        (pr) => setPending((all) => all.map((x) => (x.key === p.key ? { ...x, progress: pr } : x))),
        (xhr) => setPending((all) => all.map((x) => (x.key === p.key ? { ...x, xhr } : x))),
      )
        .then((row) => {
          setPending((all) => all.filter((x) => x.key !== p.key));
          setAnnounce(t('el.files.added', { name: row.name }));
          void qc.invalidateQueries({ queryKey: key });
        })
        .catch((err: Error) => {
          if (err.message === 'aborted') setPending((all) => all.filter((x) => x.key !== p.key));
          else {
            setPending((all) => all.map((x) => (x.key === p.key ? { ...x, state: 'failed', error: err.message } : x)));
            setAnnounce(err.message);
          }
        })
        .finally(() => {
          pump.current--;
          setPending((all) => [...all]);
        });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [query, qc, key.join('|')],
  );

  // three at a time
  React.useEffect(() => {
    const sending = pending.filter((p) => p.state === 'sending').length;
    const next = pending.filter((p) => p.state === 'queued').slice(0, Math.max(0, 3 - sending));
    next.forEach(start);
  }, [pending, start]);

  const add = (list: FileList | File[]) => {
    if (!canAdd) return;
    const room = max - rows.length - pending.length;
    const picked = [...list];
    const out: Pending[] = [];
    for (const [i, file] of picked.entries()) {
      const k = guess(file);
      if (i >= room) {
        toast.error(t('el.files.tooMany', { max }));
        break;
      }
      if (file.size > maxMb * 1024 * 1024) {
        toast.error(t('el.files.tooBig', { name: file.name, mb: maxMb }));
        continue;
      }
      if (!kinds.includes(k) && !kinds.includes('any')) {
        toast.error(t('el.files.wrongType', { name: file.name }));
        continue;
      }
      if (rows.some((r) => r.name === file.name && r.size === file.size) || pending.some((p) => p.file.name === file.name && p.file.size === file.size)) {
        toast(t('el.files.duplicate', { name: file.name }));
        continue;
      }
      out.push({ key: `${file.name}-${file.size}-${Date.now()}-${i}`, file, progress: 0, state: 'queued' });
    }
    if (out.length) setPending((all) => [...all, ...out]);
  };

  const remove = async (f: FileRow) => {
    try {
      await api.removeAttachment(f.id);
      setAnnounce(t('el.files.removed', { name: f.name }));
      await qc.invalidateQueries({ queryKey: key });
    } catch (err) {
      toast.error((err as Error)?.message ?? t('el.files.failed'));
    }
  };

  const mayRemove = (f: FileRow) => !readOnly && (f.uploaderId === v.user?.id || (entity ? entitySpec(entity).access.update.some((r) => v.roles.includes(r)) : false));
  const acceptAttr = kinds.includes('any') ? undefined : kinds.map((k) => MIME[k]).filter(Boolean).join(',');
  const limits = t('el.files.limits', { kinds: kinds.map(kindWord).join(', '), mb: maxMb, max });

  const browse = () => inputRef.current?.click();
  const dropProps = canAdd
    ? {
        onDragOver: (e: React.DragEvent) => {
          if (!e.dataTransfer.types.includes('Files')) return;
          e.preventDefault();
          setOver(true);
        },
        onDragLeave: () => setOver(false),
        onDrop: (e: React.DragEvent) => {
          e.preventDefault();
          setOver(false);
          if (e.dataTransfer.files?.length) add(e.dataTransfer.files);
        },
        onPaste: (e: React.ClipboardEvent) => {
          const pasted = [...e.clipboardData.files];
          if (pasted.length) {
            e.preventDefault();
            add(pasted);
          }
        },
      }
    : {};

  const hidden = <input ref={inputRef} type="file" multiple className="sr-only" tabIndex={-1} aria-hidden accept={acceptAttr} onChange={(e) => (e.target.files && add(e.target.files), (e.target.value = ''))} />;

  const pendingList = pending.length > 0 && (
    <ul {...part(EL, 'queue', parts, 'flex flex-col gap-2')} aria-label={t('el.files.sending')}>
      {pending.map((p) => (
        <li key={p.key} {...part(EL, 'pending', parts, cn('flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2 text-sm', p.state === 'failed' && 'border-danger/50'), p.state)}>
          {p.state === 'failed' ? <X className="size-4 shrink-0 text-danger" aria-hidden /> : <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none" aria-hidden />}
          <span className="min-w-0 flex-1">
            <span title={p.file.name} className="block truncate font-medium text-foreground">{p.file.name}</span>
            {p.state === 'failed' ? (
              <span className="block text-xs text-danger">{p.error}</span>
            ) : (
              <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={t('el.files.progress', { name: p.file.name })} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p.progress * 100)}>
                <span {...part(EL, 'progress', parts, 'block h-full rounded-full bg-primary transition-[width] motion-reduce:transition-none')} style={{ width: `${Math.max(4, p.progress * 100)}%` }} />
              </span>
            )}
          </span>
          {p.state === 'failed' ? (
            <button type="button" onClick={() => setPending((all) => all.map((x) => (x.key === p.key ? { ...x, state: 'queued' } : x)))} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground" aria-label={t('el.files.retry', { name: p.file.name })}>
              <RotateCcw className="size-4" aria-hidden />
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => (p.xhr && p.state === 'sending' ? p.xhr.abort() : setPending((all) => all.filter((x) => x.key !== p.key)))}
            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label={t('el.files.cancel', { name: p.file.name })}
          >
            <X className="size-4" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );

  const byLine = (f: FileRow) => [sizeText(f.size), f.uploaderName, timeAgo(f.createdAt)].filter(Boolean).join(' · ');
  const actions = (f: FileRow, compact = false) => (
    <span className={cn('flex shrink-0 items-center', compact ? 'gap-0' : 'gap-1')}>
      <a href={fileUrl(f.id, true)} {...part(EL, 'download', parts, 'rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground')} aria-label={t('el.files.download', { name: f.name })} title={t('el.files.downloadShort')}>
        <Download className="size-4" aria-hidden />
      </a>
      {mayRemove(f) && (
        <button type="button" onClick={() => void remove(f)} {...part(EL, 'remove', parts, 'rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-danger')} aria-label={t('el.files.remove', { name: f.name })} title={t('el.files.removeShort')}>
          <Trash2 className="size-4" aria-hidden />
        </button>
      )}
    </span>
  );

  const empty = !files.isLoading && rows.length === 0 && pending.length === 0;
  const head = (
    <div className="flex items-center gap-3">
      <h3 {...part(EL, 'title', parts, 'text-sm font-semibold text-foreground')}>
        {title ?? t('el.files.title')}
        {rows.length > 0 && <span className="ml-1.5 font-normal text-muted-foreground">{rows.length}</span>}
      </h3>
      {canAdd && variant !== 'dropzone' && (
        <button type="button" onClick={browse} {...part(EL, 'add', parts, 'ml-auto inline-flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted')}>
          <Paperclip className="size-3.5" aria-hidden />
          {t('el.files.add')}
        </button>
      )}
    </div>
  );

  let body: React.ReactNode;
  if (variant === 'grid') {
    body = (
      <ul {...part(EL, 'grid', parts, 'grid grid-cols-2 gap-3 @md:grid-cols-3 @2xl:grid-cols-4')}>
        {rows.map((f) => (
          <li key={f.id} {...part(EL, 'tile', parts, 'group relative overflow-hidden rounded-xl border border-border bg-card')}>
            {f.kind === 'image' ? (
              <button type="button" onClick={() => setView(images.indexOf(f))} className="block aspect-[4/3] w-full overflow-hidden bg-muted outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring" aria-label={t('el.files.view', { name: f.name })}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={fileUrl(f.id)} alt="" loading="lazy" className="size-full object-cover transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none" />
              </button>
            ) : (
              <a href={fileUrl(f.id, true)} className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 bg-muted text-foreground outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring" aria-label={t('el.files.download', { name: f.name })}>
                <KindIcon kind={f.kind} name={f.name} className="size-8" />
                <span className="text-[11px] font-semibold uppercase">{f.name.split('.').pop()}</span>
              </a>
            )}
            <div className="flex items-center gap-1 px-2.5 py-2">
              <span className="min-w-0 flex-1">
                <span {...part(EL, 'name', parts, 'block truncate text-xs font-medium text-foreground')} title={f.name}>
                  {f.name}
                </span>
                <span title={sizeText(f.size)} {...part(EL, 'meta', parts, 'block truncate text-[11px] text-muted-foreground')}>{sizeText(f.size)}</span>
              </span>
              {actions(f, true)}
            </div>
          </li>
        ))}
        {canAdd && (
          <li>
            <button type="button" onClick={browse} {...part(EL, 'zone', parts, cn('flex aspect-[4/3] h-full w-full flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-border text-sm text-muted-foreground transition-colors hover:border-primary hover:text-foreground', over && 'border-primary bg-primary-soft'), over && 'over')}>
              <UploadCloud className="size-5" aria-hidden />
              {t('el.files.add')}
            </button>
          </li>
        )}
      </ul>
    );
  } else if (variant === 'dropzone') {
    body = (
      <>
        {canAdd && (
          <button
            type="button"
            id={zoneId}
            onClick={browse}
            {...part(EL, 'zone', parts, cn('flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-border bg-muted/40 px-6 py-10 text-center transition-colors hover:border-primary/60 hover:bg-primary-soft/40', over && 'border-primary bg-primary-soft'), over ? 'over' : undefined)}
          >
            <span className="flex size-12 items-center justify-center rounded-full bg-background text-primary shadow-sm">
              <UploadCloud className="size-6" aria-hidden />
            </span>
            <span className="text-base font-semibold text-foreground">{t('el.files.drop')}</span>
            <span {...part(EL, 'limits', parts, 'text-sm text-muted-foreground')}>{limits}</span>
          </button>
        )}
        {rows.length > 0 && (
          <ul {...part(EL, 'chips', parts, 'flex flex-wrap gap-2')}>
            {rows.map((f) => (
              <li key={f.id} {...part(EL, 'chip', parts, 'inline-flex max-w-full items-center gap-2 rounded-full border border-border bg-card py-1 pl-3 pr-1 text-sm')}>
                <KindIcon kind={f.kind} name={f.name} className="size-4 shrink-0 text-muted-foreground" />
                <a href={f.kind === 'image' ? fileUrl(f.id) : fileUrl(f.id, true)} target={f.kind === 'image' ? '_blank' : undefined} rel="noreferrer" title={f.name} className="min-w-0 truncate font-medium text-foreground hover:underline">
                  {f.name}
                </a>
                <span className="shrink-0 text-xs text-muted-foreground">{sizeText(f.size)}</span>
                {mayRemove(f) && (
                  <button type="button" onClick={() => void remove(f)} className="rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-danger" aria-label={t('el.files.remove', { name: f.name })}>
                    <X className="size-3.5" aria-hidden />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </>
    );
  } else if (variant === 'inline') {
    body = (
      <div {...part(EL, 'chips', parts, 'flex flex-wrap items-center gap-1.5')}>
        {canAdd && (
          <button type="button" onClick={browse} {...part(EL, 'add', parts, 'inline-flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground')} aria-label={t('el.files.add')} title={t('el.files.add')}>
            <Paperclip className="size-4" aria-hidden />
          </button>
        )}
        {rows.map((f) => (
          <span key={f.id} {...part(EL, 'chip', parts, 'inline-flex max-w-[14rem] items-center gap-1.5 rounded-md bg-muted px-2 py-1 text-xs')}>
            <KindIcon kind={f.kind} name={f.name} className="size-3.5 shrink-0 text-muted-foreground" />
            <a href={fileUrl(f.id, f.kind !== 'image')} target={f.kind === 'image' ? '_blank' : undefined} rel="noreferrer" title={f.name} className="min-w-0 truncate font-medium text-foreground hover:underline">
              {f.name}
            </a>
            {mayRemove(f) && (
              <button type="button" onClick={() => void remove(f)} className="-mr-0.5 rounded p-0.5 text-muted-foreground hover:text-danger" aria-label={t('el.files.remove', { name: f.name })}>
                <X className="size-3" aria-hidden />
              </button>
            )}
          </span>
        ))}
        {empty && !canAdd && <span className="text-xs text-muted-foreground">{t('el.files.none')}</span>}
      </div>
    );
  } else {
    body = (
      <ul {...part(EL, 'list', parts, 'divide-y divide-border overflow-hidden rounded-xl border border-border')}>
        {rows.map((f) => (
          <li key={f.id} {...part(EL, 'file', parts, 'flex items-center gap-3 bg-card px-3 py-2.5')}>
            {f.kind === 'image' ? (
              <button type="button" onClick={() => setView(images.indexOf(f))} {...part(EL, 'thumb', parts, 'size-10 shrink-0 overflow-hidden rounded-md bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring')} aria-label={t('el.files.view', { name: f.name })}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={fileUrl(f.id)} alt="" loading="lazy" className="size-full object-cover" />
              </button>
            ) : (
              <span {...part(EL, 'thumb', parts, 'flex size-10 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground')}>
                <KindIcon kind={f.kind} name={f.name} className="size-5" />
              </span>
            )}
            <span className="min-w-0 flex-1">
              <a href={fileUrl(f.id, f.kind !== 'image' && f.kind !== 'pdf')} target="_blank" rel="noreferrer" title={f.name} {...part(EL, 'name', parts, 'block truncate text-sm font-medium text-foreground hover:underline')}>
                {f.name}
              </a>
              <span title={byLine(f)} {...part(EL, 'meta', parts, 'block truncate text-xs text-muted-foreground')}>{byLine(f)}</span>
            </span>
            {actions(f)}
          </li>
        ))}
        {empty && (
          <li className="flex items-center justify-center gap-2 px-4 py-6 text-sm text-muted-foreground">
            {canAdd ? (
              <button type="button" onClick={browse} className="inline-flex items-center gap-2 font-medium text-primary hover:underline">
                <UploadCloud className="size-4" aria-hidden />
                {t('el.files.dropOrBrowse')}
              </button>
            ) : (
              t('el.files.none')
            )}
          </li>
        )}
      </ul>
    );
  }

  const shown = view !== null ? images[view] : undefined;
  return (
    <div
      {...part(EL, 'root', parts, cn('@container relative flex flex-col gap-3', over && variant !== 'dropzone' && 'rounded-xl outline-2 outline-dashed outline-offset-4 outline-primary', className), files.isLoading ? 'loading' : over ? 'over' : rows.length ? 'filled' : 'empty')} data-studio={studio}
      data-variant={variant}
      data-cc-files={name ?? undefined}
      {...dropProps}
    >
      {variant !== 'inline' && head}
      {hidden}
      {files.isError && <p className="text-sm text-danger">{t('el.files.loadFailed')}</p>}
      {files.isLoading ? (
        <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
          {t('el.files.loading')}
        </div>
      ) : (
        body
      )}
      {pendingList}
      {variant !== 'dropzone' && canAdd && rows.length === 0 && variant !== 'inline' && <p {...part(EL, 'limits', parts, 'text-xs text-muted-foreground')}>{limits}</p>}
      <p className="sr-only" aria-live="polite">
        {announce}
      </p>
      <Dialog open={!!shown} onOpenChange={(o) => !o && setView(null)}>
        <DialogContent className="max-w-4xl gap-3 p-3 sm:p-4" onKeyDown={(e) => {
          if (e.key === 'ArrowRight') setView((x) => (x === null ? x : (x + 1) % images.length));
          if (e.key === 'ArrowLeft') setView((x) => (x === null ? x : (x - 1 + images.length) % images.length));
        }}>
          <DialogTitle className="truncate pr-8 text-sm font-medium">{shown?.name}</DialogTitle>
          {shown && (
            <div className="relative flex items-center justify-center overflow-hidden rounded-lg bg-muted">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={fileUrl(shown.id)} alt={shown.name} className="max-h-[70vh] w-auto object-contain" />
              {images.length > 1 && (
                <>
                  <button type="button" onClick={() => setView((x) => (x === null ? x : (x - 1 + images.length) % images.length))} className="absolute left-2 rounded-full bg-background/80 p-2 shadow hover:bg-background" aria-label={t('el.files.previous')}>
                    <ChevronLeft className="size-4" aria-hidden />
                  </button>
                  <button type="button" onClick={() => setView((x) => (x === null ? x : (x + 1) % images.length))} className="absolute right-2 rounded-full bg-background/80 p-2 shadow hover:bg-background" aria-label={t('el.files.next')}>
                    <ChevronRight className="size-4" aria-hidden />
                  </button>
                </>
              )}
            </div>
          )}
          {shown && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>{tn('el.files.position', images.length, { at: (view ?? 0) + 1 })}</span>
              <span>·</span>
              <span>{byLine(shown)}</span>
              <a href={fileUrl(shown.id, true)} className="ml-auto inline-flex items-center gap-1 font-medium text-primary hover:underline">
                <Download className="size-3.5" aria-hidden />
                {t('el.files.downloadShort')}
              </a>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
