'use client';

/**
 * Kit element `richText`: a record's rich text field, written in place with the rich text engine (loaded the first
 * time a page draws one). `save: "auto"` keeps it a moment after typing stops and when the text loses focus;
 * `save: "button"` keeps it when Save is pressed. A status line says Saving…, Saved or why it failed (with Retry);
 * leaving the page with unsaved text asks first. Read-only: the text, cleanly typeset, with no toolbar.
 */
import * as React from 'react';
import { Check, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { api } from './api';
import { Engine } from './engine';
import { part, type ElBase } from './el-kit';
import { Html } from './kind-values';
import type { KindInfo } from './controls';
import { t } from './text';

type Status = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

export function ElRichText({
  record,
  entity,
  info,
  label,
  placeholder,
  save = 'auto',
  maxLength,
  readOnly,
  variant = 'minimal',
  studio,
  parts,
  className,
}: ElBase & { record?: any; entity?: string; field?: string; info?: KindInfo; label?: string; placeholder?: string; save?: 'auto' | 'button'; maxLength?: number; readOnly?: boolean }) {
  const id = React.useId();
  const name = info?.name ?? '';
  const stored = (record?.[name] as string | null | undefined) ?? '';
  const [html, setHtml] = React.useState(stored);
  const [status, setStatus] = React.useState<Status>('idle');
  const [error, setError] = React.useState<string | null>(null);
  const latest = React.useRef(html);
  latest.current = html;
  const savedText = React.useRef(stored);
  // a reloaded record replaces the text only while nothing is waiting to be saved
  React.useEffect(() => {
    if (status === 'idle' || status === 'saved') {
      setHtml(stored);
      savedText.current = stored;
    }
  }, [stored]); // eslint-disable-line react-hooks/exhaustive-deps
  const persist = React.useCallback(async () => {
    if (!record?.id || !entity) return;
    const text = latest.current;
    if (text === savedText.current) return setStatus('saved');
    setStatus('saving');
    setError(null);
    try {
      await api.update(entity, record.id, { [name]: text || null });
      savedText.current = text;
      setStatus(latest.current === text ? 'saved' : 'dirty');
    } catch (err) {
      setStatus('error');
      setError((err as { message?: string })?.message ?? t('el.richText.failed'));
    }
  }, [record?.id, entity, name]);
  // auto: a moment after typing stops
  React.useEffect(() => {
    if (save !== 'auto' || status !== 'dirty') return;
    const timer = setTimeout(() => void persist(), 1200);
    return () => clearTimeout(timer);
  }, [html, status, save, persist]);
  // unsaved text: the browser asks before the page is left
  React.useEffect(() => {
    if (status !== 'dirty' && status !== 'saving' && status !== 'error') return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [status]);
  if (!info || !entity) return null;
  const heading = label ?? info.label;
  if (readOnly) {
    return (
      <section aria-label={heading} data-variant={variant} {...part('richText', 'root', parts, cn('grid gap-2', className))} data-studio={studio}>
        {label !== '' ? <h3 {...part('richText', 'label', parts, 'text-sm font-medium text-foreground')}>{heading}</h3> : null}
        {stored ? <Html html={stored} /> : <p className="text-sm text-muted-foreground">—</p>}
      </section>
    );
  }
  return (
    <div data-variant={variant} {...part('richText', 'root', parts, cn('grid gap-1.5', className))} data-studio={studio}>
      <label id={`${id}-label`} htmlFor={`${id}-editor`} {...part('richText', 'label', parts, 'text-sm font-medium text-foreground')}>
        {heading}
      </label>
      <Engine
        name="tiptap"
        props={{
          id: `${id}-editor`,
          value: html,
          label: heading,
          placeholder,
          maxLength,
          variant,
          parts,
          invalid: status === 'error',
          describedBy: `${id}-status`,
          onChange: (next: string) => {
            setHtml(next === '<p></p>' ? '' : next);
            setStatus('dirty');
          },
        }}
        fallback={<div aria-hidden className={cn('animate-pulse rounded-lg border border-input bg-muted', variant === 'document' ? 'h-96' : 'h-36')} />}
      />
      <div className="flex min-h-6 items-center justify-between gap-3" onBlur={() => save === 'auto' && status === 'dirty' && void persist()}>
        <p id={`${id}-status`} role="status" aria-live="polite" {...part('richText', 'status', parts, cn('inline-flex items-center gap-1.5 text-xs', status === 'error' ? 'text-danger' : 'text-muted-foreground'))}>
          {status === 'saving' ? <Loader2 aria-hidden className="size-3.5 animate-spin" /> : status === 'saved' ? <Check aria-hidden className="size-3.5" /> : null}
          {status === 'saving' ? t('el.richText.saving') : status === 'saved' ? t('el.richText.saved') : status === 'error' ? (error ?? t('el.richText.failed')) : status === 'dirty' && save === 'button' ? t('el.richText.unsaved') : ''}
        </p>
        {save === 'button' || status === 'error' ? (
          <button
            type="button"
            onClick={() => void persist()}
            disabled={status === 'saving' || status === 'idle' || status === 'saved'}
            {...part('richText', 'save', parts, 'ds-shape inline-flex h-9 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90 disabled:opacity-50')}
          >
            {status === 'error' ? t('engine.retry') : t('el.richText.save')}
          </button>
        ) : null}
      </div>
    </div>
  );
}
