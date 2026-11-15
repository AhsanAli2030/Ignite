'use client';

/**
 * A value of one of the richer field types (D1–D11), drawn the way it reads best: a decimal with its places, a
 * percent, a duration, a time of day, a colour swatch, a link for a web address, an email or a phone number, chips
 * for a list, a thumbnail or a file link, an address's lines, a point with a map link, a JSON value's keys, rich text
 * and markdown as clean HTML (the API cleaned it when it was written). `compact` keeps it to one line (a table cell).
 */
import * as React from 'react';
import { FileText, MapPin } from 'lucide-react';
import { cn } from '@/lib/utils';
import { enumLabel } from './format';
import { addressLines, asFile, fileHref, formatBytes, formatClock, formatDecimal, formatDuration, formatGeo, formatPercent, isImage, mapLink, shortUrl, weekdayName, type FileValue, type GeoPoint, type Recurrence } from './kinds';
import { SPEC } from './spec';
import { t } from './text';
import type { FieldSpec } from './types';
import { MediaKindValue } from './kind-media';

/** Typography for HTML from rich text and markdown, in the app's tokens (no plugin needed). */
export const PROSE = cn(
  'ds-prose max-w-none text-sm leading-relaxed text-foreground',
  '[&_p]:my-2 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0',
  '[&_h1]:mt-5 [&_h1]:mb-2 [&_h1]:text-xl [&_h1]:font-semibold [&_h2]:mt-4 [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:mt-3 [&_h3]:mb-1.5 [&_h3]:font-semibold',
  '[&_strong]:font-semibold [&_em]:italic [&_mark]:rounded-sm [&_mark]:bg-warning-soft [&_mark]:px-0.5',
  '[&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2 hover:[&_a]:text-primary/80',
  '[&_ul]:my-2 [&_ul]:list-disc [&_ul]:ps-5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:ps-5 [&_li]:my-0.5 [&_li]:marker:text-primary',
  "[&_ul[data-type=taskList]]:list-none [&_ul[data-type=taskList]]:ps-0 [&_li[data-type=taskItem]]:flex [&_li[data-type=taskItem]]:gap-2",
  '[&_blockquote]:my-3 [&_blockquote]:border-s-2 [&_blockquote]:border-border [&_blockquote]:ps-3 [&_blockquote]:text-muted-foreground',
  '[&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.85em]',
  '[&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-muted [&_pre]:p-3 [&_pre_code]:bg-transparent [&_pre_code]:p-0',
  '[&_hr]:my-4 [&_hr]:border-border [&_img]:my-3 [&_img]:max-w-full [&_img]:rounded-lg',
  '[&_table]:my-3 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-border [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:border-border [&_th]:bg-muted [&_th]:px-2 [&_th]:py-1 [&_th]:text-start [&_th]:font-medium',
);

/** HTML the API already cleaned (rich text, markdown's HTML). */
/** T3: a repeat rule in words: "Every 2 weeks on Mon and Wed, until 31 Mar 2026 (skips 1 day)". */
export function recurrenceText(r: Recurrence | null): string {
  if (!r?.freq) return '';
  const n = r.interval ?? 1;
  const loc = SPEC.app.locale ?? 'en';
  const unit = t(`kind.recurrence.${n === 1 ? 'one' : 'many'}.${r.freq}` as never, { n: String(n) });
  const days = r.freq === 'WEEKLY' && r.byDay?.length ? ` ${t('kind.recurrence.on', { days: new Intl.ListFormat(loc, { type: 'conjunction', style: 'short' }).format(r.byDay.map((d) => weekdayName(d, loc))) })}` : '';
  const end = r.until ? `, ${t('kind.recurrence.until', { day: new Intl.DateTimeFormat(loc, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${r.until}T00:00:00Z`)) })}` : r.count ? `, ${t('kind.recurrence.timesTotal', { n: String(r.count) })}` : '';
  const skips = r.except?.length ? ` (${t('kind.recurrence.skips', { n: String(r.except.length) })})` : '';
  return `${unit}${days}${end}${skips}`;
}

export function Html({ html, compact, className }: { html: string; compact?: boolean; className?: string }) {
  if (compact) {
    const text = html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
    return <span className={cn('line-clamp-1', className)}>{text}</span>;
  }
  return <div className={cn(PROSE, className)} dangerouslySetInnerHTML={{ __html: html }} />;
}

export function Chips({ items, compact }: { items: { key: string; label: React.ReactNode }[]; compact?: boolean }) {
  const shown = compact ? items.slice(0, 3) : items;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {shown.map((i) => (
        <span key={i.key} className="inline-flex h-6 items-center rounded-full border border-border bg-muted px-2 text-xs text-foreground">
          {i.label}
        </span>
      ))}
      {compact && items.length > shown.length ? <span className="text-xs text-muted-foreground">{t('kind.list.more', { n: String(items.length - shown.length) })}</span> : null}
    </span>
  );
}

export function FileLink({ file, compact }: { file: FileValue; compact?: boolean }) {
  const href = fileHref(file);
  return (
    <a href={href ?? undefined} target="_blank" rel="noopener noreferrer" className="inline-flex min-w-0 items-center gap-1.5 text-primary underline-offset-2 hover:underline">
      <FileText aria-hidden className="size-4 shrink-0" />
      <span className="truncate">{file.name ?? shortUrl(file.url)}</span>
      {!compact && file.size ? <span className="shrink-0 text-xs text-muted-foreground">{formatBytes(file.size)}</span> : null}
    </a>
  );
}

export function ImageThumb({ file, alt, size = 'sm' }: { file: FileValue; alt: string; size?: 'sm' | 'md' | 'lg' }) {
  const px = size === 'sm' ? 40 : size === 'md' ? 96 : 240;
  const src = fileHref(file, px * 2);
  if (!src) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} width={file.width && file.height ? undefined : px} height={file.width && file.height ? undefined : px} loading="lazy" className={cn('shrink-0 rounded-md border border-border bg-muted object-cover', size === 'sm' ? 'size-10' : size === 'md' ? 'size-24' : 'h-60 w-auto max-w-full')} />
  );
}

/**
 * One value of a richer field type. `entity` names whose field it is (for a list of choices' labels); `row` gives
 * markdown its HTML (`<name>Html`).
 */
export function KindValue({ field, value, entity, row, compact }: { field: FieldSpec; value: unknown; entity?: string; row?: Record<string, unknown>; compact?: boolean }) {
  const v = value;
  const empty = <span className="text-muted-foreground">—</span>;
  if (v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length)) {
    // markdown's HTML is kept beside it; the source may be all a row has
    if (field.kind !== 'markdown') return empty;
  }
  switch (field.kind) {
    case 'percent':
      return <span className="tabular-nums">{formatPercent(v)}</span>;
    case 'duration':
      return <span className="tabular-nums">{formatDuration(v)}</span>;
    case 'time':
      return <span className="tabular-nums">{formatClock(v)}</span>;
    case 'color':
      return (
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden data-colour="content" className="size-4 rounded border border-border" style={{ background: String(v) }} />
          <span className="font-mono text-xs uppercase">{String(v)}</span>
        </span>
      );
    case 'url':
      return (
        <a href={String(v)} target="_blank" rel="noopener noreferrer nofollow" className="text-primary underline-offset-2 hover:underline">
          <span className={cn(compact && 'line-clamp-1 break-all')}>{shortUrl(String(v))}</span>
        </a>
      );
    case 'email':
      return (
        <a href={`mailto:${String(v)}`} className="text-primary underline-offset-2 hover:underline">
          {String(v)}
        </a>
      );
    case 'phone':
      return (
        <a href={`tel:${String(v)}`} className="tabular-nums text-primary underline-offset-2 hover:underline">
          {String(v)}
        </a>
      );
    case 'richtext':
      return <Html html={String(v)} compact={compact} />;
    case 'markdown': {
      const html = row?.[`${field.name}Html`];
      if (typeof html === 'string' && html) return <Html html={html} compact={compact} />;
      return v ? <span className="whitespace-pre-line">{String(v)}</span> : empty;
    }
    // a film, a recording, a document: played or shown in place on a record page; a table cell names the file
    case 'video':
    case 'audio':
    case 'pdf': {
      if (compact) break;
      return <MediaKindValue field={field} value={v} row={row} entity={entity} />;
    }
    case 'source':
      return compact ? (
        <code className="line-clamp-1 font-mono text-xs">{String(v).split('\n')[0]}</code>
      ) : (
        <pre className="max-h-96 overflow-auto rounded-lg border border-border bg-muted/40 p-3 font-mono text-xs leading-relaxed"><code>{String(v)}</code></pre>
      );
    case 'area': {
      const pts = Array.isArray(v) ? (v as unknown[]).filter((x) => Array.isArray(x) && x.length === 2) : [];
      return pts.length ? <span className="tabular-nums">{t('kind.area.points', { n: pts.length })}</span> : empty;
    }
    case 'form': {
      const qs = (v as { questions?: unknown[] } | null)?.questions;
      return Array.isArray(qs) ? <span>{t('kind.form.questions', { n: qs.length })}</span> : empty;
    }
    case 'recurrence': {
      const text = recurrenceText(v as Recurrence | null);
      return text ? <span>{text}</span> : empty;
    }
    case 'address': {
      const lines = addressLines(v as never);
      if (!lines.length) return empty;
      return compact ? <span className="line-clamp-1">{lines.join(', ')}</span> : <address className="not-italic leading-snug">{lines.map((l, i) => <div key={i}>{l}</div>)}</address>;
    }
  }
  switch (field.type) {
    case 'decimal':
      return <span className="tabular-nums">{formatDecimal(v, field.scale)}</span>;
    case 'secret':
      return <span className="text-muted-foreground">••••</span>;
    case 'geo': {
      const p = v as GeoPoint;
      return (
        <a href={mapLink(p)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 tabular-nums text-primary underline-offset-2 hover:underline" aria-label={t('kind.geo.openMap')}>
          <MapPin aria-hidden className="size-3.5" />
          {formatGeo(p)}
        </a>
      );
    }
    case 'file': {
      const f = asFile(v);
      if (!f) return empty;
      return isImage(f, field) ? <ImageThumb file={f} alt={field.label} size={compact ? 'sm' : 'md'} /> : <FileLink file={f} compact={compact} />;
    }
    case 'list': {
      const items = Array.isArray(v) ? v : [];
      if (field.of === 'file') {
        const files = items.map(asFile).filter((x): x is FileValue => !!x);
        const images = files.every((f) => isImage(f, field));
        return images ? (
          <span className="inline-flex flex-wrap gap-1.5">
            {(compact ? files.slice(0, 4) : files).map((f, i) => (
              <ImageThumb key={f.id ?? f.url ?? i} file={f} alt={`${field.label} ${i + 1}`} size={compact ? 'sm' : 'md'} />
            ))}
          </span>
        ) : (
          <span className="grid gap-1">
            {files.map((f, i) => (
              <FileLink key={f.id ?? f.url ?? i} file={f} compact={compact} />
            ))}
          </span>
        );
      }
      return <Chips compact={compact} items={items.map((x, i) => ({ key: `${String(x)}-${i}`, label: field.of === 'enum' && entity ? enumLabel(entity, field.name, String(x)).text : String(x) }))} />;
    }
    case 'relation': {
      const rows = Array.isArray(v) ? (v as { id: string; _label?: string }[]) : [];
      return <Chips compact={compact} items={rows.map((r) => ({ key: r.id, label: r._label ?? r.id }))} />;
    }
    case 'json': {
      if (typeof v !== 'object' || v === null) return <span className="font-mono text-xs">{JSON.stringify(v)}</span>;
      const entries = Object.entries(v as Record<string, unknown>);
      if (compact) return <span className="line-clamp-1 font-mono text-xs">{entries.map(([k, x]) => `${k}: ${typeof x === 'object' ? JSON.stringify(x) : String(x)}`).join(' · ')}</span>;
      return (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          {entries.map(([k, x]) => (
            <React.Fragment key={k}>
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="min-w-0 break-words font-mono text-xs leading-5">{typeof x === 'object' ? JSON.stringify(x) : String(x)}</dd>
            </React.Fragment>
          ))}
        </dl>
      );
    }
  }
  return <span>{String(v)}</span>;
}
