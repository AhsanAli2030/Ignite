'use client';

/**
 * Kit element `keyValue`: structured data as names and values — a record's JSON field, or any object or list. Variants:
 * `table` (one row per name; nested values as compact JSON), `tree` (nested values open and close, deeper levels
 * indented), `inline` (one line: "Colour: Navy · Size: L"). Names read as words ("colourTemperature" is "Colour
 * temperature"; `keys: "raw"` shows them as written, for technical data); values by what they are (yes/no, numbers
 * grouped for the locale, text, empty as "—").
 */
import * as React from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { part, type ElBase } from './el-kit';
import { SPEC } from './spec';
import type { KindInfo } from './controls';
import { t } from './text';

type Parts = Record<string, string> | undefined;

const isNode = (v: unknown): v is Record<string, unknown> | unknown[] => !!v && typeof v === 'object';

/** A name as words: "colourTemperature" and "colour_temperature" are "Colour temperature"; "SKU" stays "SKU". */
export function wordsOf(key: string): string {
  if (/\s/.test(key) || !/[a-z][A-Z]|[_-]/.test(key)) return key.charAt(0).toUpperCase() + key.slice(1);
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .map((w, i) => (/^[A-Z0-9]{2,}$/.test(w) ? w : i === 0 ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase()));
  return words.join(' ');
}

/** A nested value on one line: "Width: 60 cm · Height: 90 cm", a list as "a, b, c". */
function flat(v: unknown, name: (k: string) => string): string {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'boolean') return v ? t('common.yes') : t('common.no');
  if (typeof v === 'number') return v.toLocaleString(SPEC.app.locale);
  if (Array.isArray(v)) return v.map((x) => flat(x, name)).join(', ');
  if (isNode(v)) return Object.entries(v).map(([k, x]) => `${name(k)}: ${flat(x, name)}`).join(' · ');
  return moment(v);
}

/** A stored moment ("2026-11-28T13:13:03.309Z") as people read one; any other text as it is. */
const moment = (v: unknown): string => {
  const s = String(v);
  if (!/^\d{4}-\d\d-\d\d(T\d\d:\d\d)/.test(s)) return s;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s : d.toLocaleString(SPEC.app.locale, { dateStyle: 'medium', timeStyle: 'short', ...(SPEC.app.timezone ? { timeZone: SPEC.app.timezone } : {}) });
};

function leaf(v: unknown, name: (k: string) => string): React.ReactNode {
  if (v === null || v === undefined || v === '') return <span className="text-muted-foreground">—</span>;
  if (typeof v === 'boolean') return v ? t('common.yes') : t('common.no');
  if (typeof v === 'number') return <span className="tabular-nums">{v.toLocaleString(SPEC.app.locale)}</span>;
  if (isNode(v)) return flat(v, name);
  return moment(v);
}

/** The bookkeeping of a stored record (its id, links by id, stamps): never shown when a whole record is handed over. */
const INTERNAL = /^(id|.+Id|createdAt|updatedAt|deletedAt|searchText|version|treePath|treeDepth|_count)$/;
const rowLike = (v: Record<string, unknown>) => typeof v.id === 'string' && ('createdAt' in v || 'updatedAt' in v);
const entries = (v: Record<string, unknown> | unknown[]): [string, unknown][] =>
  Array.isArray(v) ? v.map((x, i) => [String(i + 1), x]) : Object.entries(v).filter(([k]) => !rowLike(v) || !INTERNAL.test(k));

function Branch({ name, value, depth, parts, words }: { name: string; value: unknown; depth: number; parts: Parts; words: (k: string) => string }) {
  const [open, setOpen] = React.useState(depth < 1);
  const id = React.useId();
  if (!isNode(value)) {
    return (
      <div {...part('keyValue', 'row', parts, 'flex min-w-0 items-baseline justify-between gap-4 py-1.5')} style={{ paddingInlineStart: `${depth * 1.25}rem` }}>
        <dt {...part('keyValue', 'key', parts, 'min-w-0 text-sm text-muted-foreground [overflow-wrap:anywhere]')}>{words(name)}</dt>
        <dd {...part('keyValue', 'value', parts, 'min-w-0 text-end text-sm text-foreground [overflow-wrap:anywhere]')}>{leaf(value, words)}</dd>
      </div>
    );
  }
  const kids = entries(value);
  return (
    <div {...part('keyValue', 'row', parts)}>
      <dt style={{ paddingInlineStart: `${depth * 1.25}rem` }}>
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((x) => !x)} {...part('keyValue', 'toggle', parts, 'inline-flex w-full items-center gap-1 py-1.5 text-start text-sm font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring')}>
          <ChevronRight aria-hidden className={cn('size-4 shrink-0 text-muted-foreground transition-transform rtl:-scale-x-100', open && 'rotate-90')} />
          {words(name)}
          <span className="ms-1 text-xs font-normal text-muted-foreground">({kids.length})</span>
        </button>
      </dt>
      <dd id={id} hidden={!open}>
        <dl>
          {kids.map(([k, v]) => (
            <Branch key={k} name={k} value={v} depth={depth + 1} parts={parts} words={words} />
          ))}
        </dl>
      </dd>
    </div>
  );
}

export function ElKeyValue({
  record,
  info,
  value,
  label,
  keys = 'words',
  variant = 'table',
  studio,
  parts,
  className,
}: ElBase & { record?: any; entity?: string; field?: string; info?: KindInfo; value?: unknown; label?: string; keys?: 'words' | 'raw' }) {
  const data = info && record ? record[info.name] : value;
  const words = keys === 'raw' ? (k: string) => k : wordsOf;
  const heading = label ?? info?.label;
  const empty = !isNode(data) || entries(data).length === 0;
  return (
    <section data-variant={variant} aria-label={heading} {...part('keyValue', 'root', parts, cn('grid gap-2', className))} data-studio={studio}>
      {heading ? <h3 {...part('keyValue', 'label', parts, 'text-sm font-medium text-foreground')}>{heading}</h3> : null}
      {empty ? (
        <p {...part('keyValue', 'empty', parts, 'text-sm text-muted-foreground')}>{data === null || data === undefined || isNode(data) ? t('el.keyValue.empty') : String(data)}</p>
      ) : variant === 'inline' ? (
        <p className="text-sm text-foreground">
          {entries(data as Record<string, unknown>).map(([k, v], i) => (
            <React.Fragment key={k}>
              {i > 0 ? <span aria-hidden className="mx-1.5 text-muted-foreground">·</span> : null}
              <span {...part('keyValue', 'key', parts, 'text-muted-foreground')}>{words(k)}:</span> <span {...part('keyValue', 'value', parts)}>{leaf(v, words)}</span>
            </React.Fragment>
          ))}
        </p>
      ) : variant === 'tree' ? (
        <dl className="divide-y divide-border rounded-lg border border-border px-3">
          {entries(data as Record<string, unknown>).map(([k, v]) => (
            <Branch key={k} name={k} value={v} depth={0} parts={parts} words={words} />
          ))}
        </dl>
      ) : (
        // a description table: the names in a tinted column, on a surface with the look's corners
        <dl {...part('keyValue', 'table', parts, 'divide-y divide-border overflow-hidden rounded-lg border border-border bg-card')}>
          {entries(data as Record<string, unknown>).map(([k, v]) => (
            <div key={k} {...part('keyValue', 'row', parts, 'grid grid-cols-[minmax(7rem,1fr)_2fr]')}>
              <dt {...part('keyValue', 'key', parts, 'min-w-0 bg-muted/60 px-3 py-2 text-sm text-muted-foreground [overflow-wrap:anywhere]')}>{words(k)}</dt>
              <dd {...part('keyValue', 'value', parts, 'min-w-0 px-3 py-2 text-sm text-foreground [overflow-wrap:anywhere]')}>{leaf(v, words)}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
