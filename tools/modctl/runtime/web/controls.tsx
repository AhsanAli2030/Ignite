'use client';

/**
 * V4/K1: the controls for the richer field types, one set for both form systems — a block form (`inputs.tsx`
 * FieldInput) and a view form (`el-field.tsx`) draw the same control for the same kind. Each takes the value as the
 * API reads and writes it, and gives one back:
 *
 *   decimal, percent        a number typed with its places (",", "." both accepted)
 *   duration                hours and minutes (seconds to the API)
 *   time                    a time of day, "HH:MM"
 *   color                   a swatch and its hex
 *   email, url, phone       checked text of that kind; slug and code may be left for the server
 *   secret                  write-only: says whether one is set, never shows it
 *   string[], int[]         chips: type and press Enter, Backspace removes the last
 *   enum many               a pill per choice (checkboxes)
 *   relation                a searchable picker of the other rows (V6): one, or several as chips
 *   json                    JSON text, checked as it is typed
 *   address                 its lines
 *   geo                     latitude and longitude, or the device's location
 *   file, image, image[]    upload (button, drop, paste), progress, thumbnails, remove
 *   markdown                text with its syntax hint
 *   richtext                the rich text editor (an engine loaded only where used)
 *
 * Words come from t(); colours and shapes from the design tokens, so every look restyles them.
 */
import * as React from 'react';
import { Check, ImagePlus, Loader2, LocateFixed, Paperclip, Plus, Search, Upload, X } from 'lucide-react';
import { OTPInput, REGEXP_ONLY_DIGITS, type SlotProps } from 'input-otp';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { api } from './api';
import { Engine } from './engine';
import { enumLabel, formatDate, formatMoney, MINOR } from './format';
import { ImageThumb, FileLink } from './kind-values';
import { MediaKindControl } from './kind-media';
import { CropDialog } from './crop';
import { asFile, isImage, weekdayName, WEEKDAYS, type Address, type FileValue, type GeoPoint, type Recurrence } from './kinds';
import { SPEC } from './spec';
import { t } from './text';
import type { FieldSpec } from './types';

/** What a control knows about its field. */
export interface KindInfo extends Pick<FieldSpec, 'type' | 'kind' | 'of' | 'many' | 'scale' | 'values' | 'target'> {
  name: string;
  label: string;
  required?: boolean;
  /** the entity whose field it is (labels of choices, where files are uploaded) */
  entity?: string;
  /** the record being edited, if any (an upload is checked against it) */
  recordId?: string;
  placeholder?: string;
  min?: number;
  max?: number;
  /** a record picker's own condition on the rows it offers (P28) */
  where?: Record<string, unknown>;
  /** V5: a child list written with its parent: the child's fields as a repeater's columns */
  rows?: RowsSpec;
}

/** V5: what a repeater draws: the child's fields, and a kept amount it can show as it is typed (one field × another). */
export interface RowsSpec {
  entity: string;
  /** what one row is called ("line") */
  noun?: string;
  fields: KindInfo[];
  preview?: { label: string; a: string; b: string; money: boolean };
}

export interface KindControlProps {
  info: KindInfo;
  value: unknown;
  onChange: (v: unknown) => void;
  id: string;
  invalid?: boolean;
  describedBy?: string;
  disabled?: boolean;
}

/** The input look every control shares (the same as the kit's fields). */
export const CONTROL =
  'w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground shadow-xs outline-none transition placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-60 aria-[invalid=true]:border-danger';

/** Does this field get a control from here (the older kinds keep their own)? */
export function hasKindControl(info: Pick<FieldSpec, 'type' | 'kind' | 'many'>): boolean {
  if (['decimal', 'json', 'list', 'file', 'geo', 'secret'].includes(info.type)) return true;
  if (info.type === 'relation' && info.many) return true;
  return !!info.kind;
}

/** The control for a field of one of the richer types. */
export function KindControl(p: KindControlProps) {
  const { info } = p;
  if (info.rows) return <RepeaterInput {...p} />;
  switch (info.kind) {
    // a pad to sign on, the colour picker, the code editor: whole elements, loaded when the form shows one
    case 'signature':
    case 'color':
    case 'source':
    case 'form':
      return <MediaKindControl {...p} />;
    case 'percent':
      return <DecimalInput {...p} suffix="%" />;
    case 'duration':
      return <DurationInput {...p} />;
    case 'time':
      return <TextInput {...p} type="time" />;
    case 'email':
      return <TextInput {...p} type="email" autoComplete="email" />;
    case 'url':
      return <TextInput {...p} type="url" inputMode="url" placeholder={info.placeholder ?? t('kind.url.placeholder')} />;
    case 'phone':
      return <TextInput {...p} type="tel" autoComplete="tel" inputMode="tel" />;
    case 'slug':
      return <TextInput {...p} placeholder={info.placeholder ?? t('kind.slug.auto')} />;
    case 'code':
      return <TextInput {...p} placeholder={info.placeholder ?? t('kind.code.auto')} className="font-mono uppercase" />;
    case 'markdown':
      return <MarkdownInput {...p} />;
    case 'richtext':
      return <RichTextInput {...p} />;
    case 'address':
      return <AddressInput {...p} />;
    case 'recurrence':
      return <RecurrenceInput {...p} />;
  }
  switch (info.type) {
    case 'decimal':
      return <DecimalInput {...p} />;
    case 'secret':
      return <SecretInput {...p} />;
    case 'json':
      return <JsonInput {...p} />;
    case 'geo':
      return <GeoInput {...p} />;
    case 'file':
      return <FileInput {...p} multiple={false} />;
    case 'list':
      if (info.of === 'file') return <FileInput {...p} multiple />;
      if (info.of === 'enum') return <MultiChoice {...p} />;
      return <TagsInput {...p} numeric={info.of === 'int'} />;
    case 'relation':
      return p.info.many ? <RefsInput {...p} /> : <RefInput {...p} />;
  }
  return <TextInput {...p} />;
}

const aria = (p: KindControlProps) => ({ id: p.id, 'aria-invalid': p.invalid || undefined, 'aria-describedby': p.describedBy, 'aria-required': p.info.required || undefined, disabled: p.disabled });

function TextInput(p: KindControlProps & { type?: string; autoComplete?: string; inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode']; placeholder?: string; className?: string }) {
  return (
    <input
      {...aria(p)}
      type={p.type ?? 'text'}
      autoComplete={p.autoComplete}
      inputMode={p.inputMode}
      placeholder={p.placeholder ?? p.info.placeholder}
      value={p.value === null || p.value === undefined ? '' : String(p.value)}
      onChange={(e) => p.onChange(e.target.value === '' ? null : e.target.value)}
      className={cn(CONTROL, 'h-11', p.className)}
    />
  );
}

/** A number with places: what is typed stays as typed until it is a number ("12," on the way to "12,5"). */
function DecimalInput(p: KindControlProps & { suffix?: string }) {
  const scale = p.info.scale ?? 2;
  const [text, setText] = React.useState(() => (p.value === null || p.value === undefined ? '' : String(p.value)));
  // the value changed from outside (a reset, a loaded record): show it
  const last = React.useRef(p.value);
  React.useEffect(() => {
    if (p.value !== last.current) {
      last.current = p.value;
      const shown = Number(text.replace(',', '.'));
      if (p.value === null || p.value === undefined) setText('');
      else if (shown !== Number(p.value)) setText(String(p.value));
    }
  }, [p.value, text]);
  const commit = (raw: string) => {
    setText(raw);
    const clean = raw.replace(/\s/g, '').replace(',', '.');
    if (clean === '') {
      last.current = null;
      p.onChange(null);
      return;
    }
    if (!/^-?\d*\.?\d*$/.test(clean) || clean === '-' || clean === '.') return;
    const n = Math.round(Number(clean) * 10 ** scale) / 10 ** scale;
    last.current = n;
    p.onChange(n);
  };
  return (
    <div className="relative">
      <input {...aria(p)} type="text" inputMode="decimal" value={text} placeholder={p.info.placeholder} onChange={(e) => commit(e.target.value)} className={cn(CONTROL, 'h-11 tabular-nums', p.suffix && 'pe-9')} />
      {p.suffix ? (
        <span aria-hidden className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-sm text-muted-foreground">
          {p.suffix}
        </span>
      ) : null}
    </div>
  );
}

/** Hours and minutes; the API keeps seconds. */
function DurationInput(p: KindControlProps) {
  const total = typeof p.value === 'number' ? p.value : p.value === null || p.value === undefined || p.value === '' ? null : Number(p.value);
  const h = total === null ? '' : String(Math.floor(total / 3600));
  const m = total === null ? '' : String(Math.floor((total % 3600) / 60));
  const set = (hh: string, mm: string) => {
    if (hh === '' && mm === '') return p.onChange(null);
    p.onChange((Number(hh || 0) * 60 + Number(mm || 0)) * 60);
  };
  return (
    <div role="group" aria-labelledby={`${p.id}-label`} className="flex items-center gap-2">
      <label className="flex items-center gap-1.5">
        <input {...aria(p)} type="number" min={0} inputMode="numeric" value={h} onChange={(e) => set(e.target.value, m)} className={cn(CONTROL, 'h-11 w-20 tabular-nums')} />
        <span className="text-sm text-muted-foreground">{t('kind.duration.hours')}</span>
      </label>
      <label className="flex items-center gap-1.5">
        <input type="number" min={0} max={59} inputMode="numeric" value={m} disabled={p.disabled} aria-invalid={p.invalid || undefined} onChange={(e) => set(h, e.target.value)} className={cn(CONTROL, 'h-11 w-20 tabular-nums')} />
        <span className="text-sm text-muted-foreground">{t('kind.duration.minutes')}</span>
      </label>
    </div>
  );
}

/** A secret is write-only: the form says whether one is set; typing replaces it. */
function SecretInput(p: KindControlProps) {
  return (
    <input
      {...aria(p)}
      type="password"
      autoComplete="new-password"
      placeholder={p.info.placeholder ?? (p.info.recordId ? t('kind.secret.set') : t('kind.secret.unset'))}
      value={typeof p.value === 'string' ? p.value : ''}
      onChange={(e) => p.onChange(e.target.value === '' ? undefined : e.target.value)}
      className={cn(CONTROL, 'h-11')}
    />
  );
}

function MarkdownInput(p: KindControlProps) {
  return (
    <div className="grid gap-1">
      <textarea {...aria(p)} rows={6} value={typeof p.value === 'string' ? p.value : ''} onChange={(e) => p.onChange(e.target.value === '' ? null : e.target.value)} className={cn(CONTROL, 'min-h-32 py-2.5 font-mono text-[13px] leading-relaxed')} />
      <p className="text-xs text-muted-foreground">{t('kind.markdown.hint')}</p>
    </div>
  );
}

/** Rich text: the editor engine, loaded when a page first draws one (a skeleton until then). */
function RichTextInput(p: KindControlProps) {
  return (
    <Engine
      name="tiptap"
      props={{ id: p.id, value: typeof p.value === 'string' ? p.value : '', onChange: (html: string) => p.onChange(html === '<p></p>' ? null : html), label: p.info.label, invalid: p.invalid, describedBy: p.describedBy, disabled: p.disabled, variant: 'minimal' }}
      fallback={<div aria-hidden className={cn(CONTROL, 'h-32 animate-pulse bg-muted')} />}
    />
  );
}

/** Chips: type and press Enter (or a comma); Backspace on an empty box removes the last one. */
function TagsInput(p: KindControlProps & { numeric?: boolean }) {
  const items = Array.isArray(p.value) ? (p.value as unknown[]) : [];
  const [draft, setDraft] = React.useState('');
  const add = (raw: string) => {
    const s = raw.trim();
    if (!s) return;
    const v = p.numeric ? Number(s) : s;
    if (p.numeric && !Number.isInteger(v)) return;
    if (!items.some((x) => String(x) === String(v))) p.onChange([...items, v]);
    setDraft('');
  };
  return (
    <div className={cn(CONTROL, 'flex min-h-11 flex-wrap items-center gap-1.5 py-1.5')} aria-invalid={p.invalid || undefined}>
      {items.map((x, i) => (
        <span key={`${String(x)}-${i}`} className="inline-flex h-7 items-center gap-1 rounded-full bg-muted ps-2.5 pe-1 text-xs text-foreground">
          {String(x)}
          <button type="button" disabled={p.disabled} aria-label={t('kind.tags.remove', { value: String(x) })} onClick={() => p.onChange(items.filter((_, j) => j !== i))} className="inline-flex size-5 items-center justify-center rounded-full text-muted-foreground hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <X aria-hidden className="size-3" />
          </button>
        </span>
      ))}
      <input
        id={p.id}
        aria-describedby={p.describedBy}
        disabled={p.disabled}
        value={draft}
        inputMode={p.numeric ? 'numeric' : undefined}
        placeholder={items.length ? '' : t('kind.tags.placeholder')}
        onChange={(e) => (e.target.value.endsWith(',') ? add(e.target.value.slice(0, -1)) : setDraft(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            add(draft);
          } else if (e.key === 'Backspace' && !draft && items.length) p.onChange(items.slice(0, -1));
        }}
        onBlur={() => add(draft)}
        className="h-7 min-w-24 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
      />
    </div>
  );
}

/** Several of a field's choices: a pill each, on or off. */
function MultiChoice(p: KindControlProps) {
  const chosen = new Set(Array.isArray(p.value) ? (p.value as string[]) : []);
  const values = p.info.values ?? [];
  const flip = (v: string) => {
    const next = new Set(chosen);
    if (next.has(v)) next.delete(v);
    else next.add(v);
    // in the order the choices are declared
    p.onChange(values.filter((x) => next.has(x)));
  };
  return (
    // the field's label names the group; each pill is named by its own words (a label pointed at one pill would rename it)
    <div id={p.id} role="group" aria-labelledby={`${p.id}-label`} aria-describedby={p.describedBy} className="flex flex-wrap gap-2">
      {values.map((v) => {
        const on = chosen.has(v);
        return (
          <button
            key={v}
            type="button"
            role="checkbox"
            aria-checked={on}
            disabled={p.disabled}
            onClick={() => flip(v)}
            className={cn(
              'ds-shape inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium outline-none transition focus-visible:ring-2 focus-visible:ring-ring',
              on ? 'border-[var(--sel,var(--foreground))] bg-[var(--sel,var(--foreground))] text-[var(--sel-fg,var(--background))]' : 'border-border bg-background text-foreground hover:border-foreground/40',
            )}
          >
            {on ? <Check aria-hidden className="size-3.5" /> : null}
            {p.info.entity ? enumLabel(p.info.entity, p.info.name, v).text : v}
          </button>
        );
      })}
    </div>
  );
}

/** Many-to-many: search the other rows, pick several; the chosen show as chips. */
/** The rows a picker offers as you type: its search, its own condition (P28), the names of rows known so far. */
function useRowOptions(target: string, where: Record<string, unknown> | undefined, open: boolean, q: string) {
  const [options, setOptions] = React.useState<{ value: string; label: string }[]>([]);
  const [loading, setLoading] = React.useState(false);
  const cond = where ? JSON.stringify(where) : undefined;
  React.useEffect(() => {
    if (!open) return;
    let live = true;
    setLoading(true);
    const timer = setTimeout(() => {
      api
        .options(target, { q, where: cond })
        .then((rows) => live && setOptions(rows))
        .catch(() => live && setOptions([]))
        .finally(() => live && setLoading(false));
    }, 200);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [open, q, target, cond]);
  return { options, loading };
}

/**
 * V6: one record of another entity, searched as you type (the rows the person may see, narrowed by the picker's own
 * condition). Holds the row's id; a loaded record gives its row, whose name is known already.
 */
function RefInput(p: KindControlProps) {
  const target = p.info.target!;
  const raw = p.value;
  const id = raw && typeof raw === 'object' ? String((raw as { id: string }).id) : raw === null || raw === undefined || raw === '' ? '' : String(raw);
  const [names, setNames] = React.useState<Record<string, string>>({});
  const given = raw && typeof raw === 'object' ? ((raw as { _label?: string })._label ?? undefined) : undefined;
  const [open, setOpen] = React.useState(false);
  const [q, setQ] = React.useState('');
  const { options, loading } = useRowOptions(target, p.info.where, open, q);
  // the chosen row's name when only its id is known (a value from the URL, a draft)
  React.useEffect(() => {
    if (!id || given || names[id]) return;
    let live = true;
    api.options(target, { ids: id }).then((rows) => live && rows[0] && setNames((m) => ({ ...m, [id]: rows[0].label })));
    return () => {
      live = false;
    };
  }, [id, given, names, target]);
  const label = id ? (given ?? names[id] ?? options.find((o) => o.value === id)?.label ?? '…') : '';
  const pick = (value: string, text: string) => {
    setNames((m) => ({ ...m, [value]: text }));
    p.onChange(value);
    setOpen(false);
    setQ('');
  };
  return (
    <div className="relative">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            {...aria(p)}
            role="combobox"
            aria-haspopup="listbox"
            aria-expanded={open}
            className={cn(CONTROL, 'flex h-11 items-center gap-2 text-start', id ? 'pe-10' : 'text-muted-foreground')}
          >
            <span className="min-w-0 flex-1 truncate">{id ? label : (p.info.placeholder ?? t('kind.ref.choose', { field: p.info.label }))}</span>
            <Search aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-[min(24rem,90vw)] p-0" align="start">
          <Command shouldFilter={false}>
            <CommandInput placeholder={t('kind.refs.search', { field: p.info.label })} value={q} onValueChange={setQ} />
            <CommandList>
              {loading ? (
                <div className="flex items-center gap-2 px-3 py-6 text-sm text-muted-foreground">
                  <Loader2 aria-hidden className="size-4 animate-spin" />
                </div>
              ) : (
                <CommandEmpty>{t('input.noResults')}</CommandEmpty>
              )}
              <CommandGroup>
                {options.map((o) => (
                  <CommandItem key={o.value} value={o.value} onSelect={() => pick(o.value, o.label)}>
                    <Check aria-hidden className={cn('me-2 size-4', o.value === id ? 'opacity-100' : 'opacity-0')} />
                    {o.label}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {id && !p.info.required && !p.disabled ? (
        <button
          type="button"
          aria-label={t('kind.ref.clear', { field: p.info.label })}
          onClick={() => p.onChange(null)}
          className="absolute inset-y-0 end-9 my-auto inline-flex size-6 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X aria-hidden className="size-3.5" />
        </button>
      ) : null}
    </div>
  );
}

function RefsInput(p: KindControlProps) {
  const target = p.info.target!;
  // the value is the ids (a form keeps ids); a loaded record gives rows: their names are known already
  const raw = Array.isArray(p.value) ? (p.value as unknown[]) : [];
  const ids = raw.map((x) => (typeof x === 'object' && x ? String((x as { id: string }).id) : String(x)));
  const known = React.useRef(new Map<string, string>());
  for (const x of raw) if (typeof x === 'object' && x && (x as { _label?: string })._label) known.current.set((x as { id: string }).id, String((x as { _label?: string })._label));
  const [open, setOpen] = React.useState(false);
  const [q, setQ] = React.useState('');
  const [options, setOptions] = React.useState<{ value: string; label: string }[]>([]);
  const [loading, setLoading] = React.useState(false);
  const cond = p.info.where ? JSON.stringify(p.info.where) : undefined;
  React.useEffect(() => {
    if (!open) return;
    let live = true;
    setLoading(true);
    const timer = setTimeout(() => {
      api
        .options(target, { q, where: cond })
        .then((rows) => {
          if (!live) return;
          for (const r of rows) known.current.set(r.value, r.label);
          setOptions(rows);
        })
        .catch(() => live && setOptions([]))
        .finally(() => live && setLoading(false));
    }, 200);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [open, q, target, cond]);
  // names of chosen rows that arrived as bare ids
  React.useEffect(() => {
    const missing = ids.filter((id) => !known.current.has(id));
    if (!missing.length) return;
    let live = true;
    api.options(target, { ids: missing.join(',') }).then((rows) => {
      if (!live) return;
      for (const r of rows) known.current.set(r.value, r.label);
      setOptions((o) => [...o]);
    });
    return () => {
      live = false;
    };
  }, [ids.join(','), target]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (next: string[]) => p.onChange(next);
  return (
    <div className="grid gap-2">
      {ids.length ? (
        <div className="flex flex-wrap gap-1.5">
          {ids.map((id) => (
            <span key={id} className="inline-flex h-7 items-center gap-1 rounded-full bg-muted ps-2.5 pe-1 text-xs text-foreground">
              {known.current.get(id) ?? '…'}
              <button type="button" disabled={p.disabled} aria-label={t('kind.refs.remove', { value: known.current.get(id) ?? id })} onClick={() => set(ids.filter((x) => x !== id))} className="inline-flex size-5 items-center justify-center rounded-full text-muted-foreground hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                <X aria-hidden className="size-3" />
              </button>
            </span>
          ))}
        </div>
      ) : null}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" {...aria(p)} aria-haspopup="listbox" aria-expanded={open} className={cn(CONTROL, 'flex h-11 items-center gap-2 text-start text-muted-foreground')}>
            <Plus aria-hidden className="size-4" />
            {t('kind.refs.add')}
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-[min(24rem,90vw)] p-0" align="start">
          <Command shouldFilter={false}>
            <CommandInput placeholder={t('kind.refs.search', { field: p.info.label })} value={q} onValueChange={setQ} />
            <CommandList>
              {loading ? (
                <div className="flex items-center gap-2 px-3 py-6 text-sm text-muted-foreground">
                  <Loader2 aria-hidden className="size-4 animate-spin" />
                  <Search aria-hidden className="size-4 opacity-0" />
                </div>
              ) : (
                <CommandEmpty>{t('input.noResults')}</CommandEmpty>
              )}
              <CommandGroup>
                {options.map((o) => {
                  const on = ids.includes(o.value);
                  return (
                    <CommandItem key={o.value} value={o.value} onSelect={() => set(on ? ids.filter((x) => x !== o.value) : [...ids, o.value])}>
                      <Check aria-hidden className={cn('me-2 size-4', on ? 'opacity-100' : 'opacity-0')} />
                      {o.label}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}

/** JSON as text, checked as it is typed: the value changes only once the text is valid. */
function JsonInput(p: KindControlProps) {
  const [text, setText] = React.useState(() => (p.value === null || p.value === undefined ? '' : JSON.stringify(p.value, null, 2)));
  const [bad, setBad] = React.useState(false);
  return (
    <div className="grid gap-1">
      <textarea
        {...aria(p)}
        aria-invalid={bad || p.invalid || undefined}
        rows={6}
        spellCheck={false}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          if (!e.target.value.trim()) {
            setBad(false);
            return p.onChange(null);
          }
          try {
            p.onChange(JSON.parse(e.target.value));
            setBad(false);
          } catch {
            setBad(true);
          }
        }}
        className={cn(CONTROL, 'min-h-32 py-2.5 font-mono text-[13px] leading-relaxed')}
      />
      {bad ? <p className="text-xs text-danger">{t('kind.json.invalid')}</p> : null}
    </div>
  );
}

function AddressInput(p: KindControlProps) {
  const a = (p.value && typeof p.value === 'object' ? p.value : {}) as Address;
  const set = (k: keyof Address, v: string) => {
    const next = { ...a, [k]: v || null };
    p.onChange(Object.values(next).some((x) => x) ? next : null);
  };
  const words: Record<keyof Address, string> = {
    line1: t('kind.address.line1'),
    line2: t('kind.address.line2'),
    city: t('kind.address.city'),
    region: t('kind.address.region'),
    postcode: t('kind.address.postcode'),
    country: t('kind.address.country'),
  };
  const cell = (k: keyof Address, auto: string, cls?: string, first = false) => (
    <label className={cn('grid gap-1', cls)}>
      <span className="text-xs text-muted-foreground">{words[k]}</span>
      <input id={first ? p.id : undefined} aria-describedby={first ? p.describedBy : undefined} disabled={p.disabled} autoComplete={auto} value={a[k] ?? ''} onChange={(e) => set(k, e.target.value)} className={cn(CONTROL, 'h-11')} />
    </label>
  );
  return (
    <div role="group" aria-labelledby={`${p.id}-label`} className="grid grid-cols-2 gap-3">
      {cell('line1', 'address-line1', 'col-span-2', true)}
      {cell('line2', 'address-line2', 'col-span-2')}
      {cell('city', 'address-level2')}
      {cell('postcode', 'postal-code')}
      {cell('region', 'address-level1')}
      {cell('country', 'country-name')}
    </div>
  );
}

/** A child row's cell, by its field's type (money typed in the currency's units, kept in cents). */
function RowCell({ f, value, onChange, id, disabled, label }: { f: KindInfo; value: unknown; onChange: (v: unknown) => void; id: string; disabled?: boolean; label: string }) {
  const box = cn(CONTROL, 'h-9');
  if (f.kind || f.type === 'relation' || ['decimal', 'list', 'json'].includes(f.type)) {
    if (f.type === 'decimal' && !f.kind) {
      return <input id={id} aria-label={label} type="number" step="any" disabled={disabled} value={value === null || value === undefined ? '' : String(value)} onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))} className={cn(box, 'text-end tabular-nums')} />;
    }
    return <KindControl info={{ ...f, label }} value={value} onChange={onChange} id={id} disabled={disabled} />;
  }
  if (f.type === 'enum') {
    return (
      <select id={id} aria-label={label} disabled={disabled} value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value || null)} className={box}>
        {!f.required && <option value="">—</option>}
        {(f.values ?? []).map((v) => (
          <option key={v} value={v}>
            {enumLabel(f.entity ?? '', f.name, v).text}
          </option>
        ))}
      </select>
    );
  }
  if (f.type === 'boolean') return <input id={id} aria-label={label} type="checkbox" disabled={disabled} checked={!!value} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />;
  if (f.type === 'money') {
    const minor = MINOR;
    return <input id={id} aria-label={label} type="number" step={1 / minor} min={0} disabled={disabled} value={typeof value === 'number' ? String(value / minor) : ''} onChange={(e) => onChange(e.target.value === '' ? null : Math.round(Number(e.target.value) * minor))} className={cn(box, 'text-end tabular-nums')} />;
  }
  if (f.type === 'int') return <input id={id} aria-label={label} type="number" step={1} disabled={disabled} value={value === null || value === undefined ? '' : String(value)} onChange={(e) => onChange(e.target.value === '' ? null : Math.round(Number(e.target.value)))} className={cn(box, 'text-end tabular-nums')} />;
  if (f.type === 'date') return <input id={id} aria-label={label} type="date" disabled={disabled} value={typeof value === 'string' ? value.slice(0, 10) : ''} onChange={(e) => onChange(e.target.value || null)} className={box} />;
  if (f.type === 'datetime') return <input id={id} aria-label={label} type="datetime-local" disabled={disabled} value={typeof value === 'string' ? value.slice(0, 16) : ''} onChange={(e) => onChange(e.target.value ? new Date(e.target.value).toISOString() : null)} className={box} />;
  return <input id={id} aria-label={label} disabled={disabled} value={(value as string) ?? ''} onChange={(e) => onChange(e.target.value)} className={box} />;
}

/**
 * V5: a child list inside its parent's form (an invoice's lines, a recipe's ingredients): a row per child, each field
 * a cell; add, remove and move rows; a kept amount shown as it is typed, and its total. On a phone each row is a card.
 * The list is saved with the parent in one go: a row it had keeps its id, a new one has none, a removed one is left out.
 */
/** True on a phone-sized screen (below the `sm` breakpoint), after the first paint. */
function usePhone(): boolean {
  const [phone, setPhone] = React.useState(false);
  React.useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)');
    const on = () => setPhone(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return phone;
}

function RepeaterInput(p: KindControlProps) {
  const spec = p.info.rows!;
  // one set of inputs: a table on a wide screen, a card per row on a phone
  const phone = usePhone();
  const names = spec.fields.map((f) => f.name);
  const numeric = new Set(spec.fields.filter((f) => ['int', 'money', 'decimal', 'percent'].includes(f.type)).map((f) => f.name));
  const rows = (Array.isArray(p.value) ? p.value : []).map((r) => {
    const o = (r ?? {}) as Record<string, unknown>;
    // only what a row carries back: its id and its own fields (never what the server keeps); a number the API
    // wrote as text (a 64-bit amount, a decimal) is a number again
    const val = (n: string) => (numeric.has(n) && typeof o[n] === 'string' && o[n] !== '' && !Number.isNaN(Number(o[n])) ? Number(o[n]) : o[n]);
    return Object.fromEntries([...(o.id ? [['id', o.id]] : []), ...names.filter((n) => n in o).map((n) => [n, val(n)])]) as Record<string, unknown>;
  });
  const set = (next: Record<string, unknown>[]) => p.onChange(next);
  const edit = (i: number, k: string, v: unknown) => set(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const move = (i: number, by: number) => {
    const j = i + by;
    if (j < 0 || j >= rows.length) return;
    const next = [...rows];
    [next[i], next[j]] = [next[j], next[i]];
    set(next);
  };
  const pv = spec.preview;
  const amount = (r: Record<string, unknown>) => (pv ? Number(r[pv.a] ?? 0) * Number(r[pv.b] ?? 0) : 0);
  const total = rows.reduce((t, r) => t + amount(r), 0);
  const money = (n: number) => formatMoney(Math.round(n));
  const fid = (i: number, n: string) => `${p.id}-${i}-${n}`;
  return (
    <div role="group" aria-labelledby={`${p.id}-label`} data-part="repeater" className="grid min-w-0 gap-2">
      {rows.length > 0 && !phone && (
        // a narrow column scrolls the rows inside their box: their width never widens the page around them
        <div className="relative w-full overflow-x-auto rounded-xl border border-border [contain:inline-size]">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                {spec.fields.map((f) => (
                  <th key={f.name} scope="col" className={cn('px-2 py-2 font-medium', ['int', 'money', 'decimal'].includes(f.type) && 'text-end')}>
                    {f.label}
                    {f.required && <span className="text-danger"> *</span>}
                  </th>
                ))}
                {pv && (
                  <th scope="col" className="px-2 py-2 text-end font-medium">
                    {pv.label}
                  </th>
                )}
                <th scope="col" className="w-24 px-2 py-2">
                  <span className="sr-only">{t('kind.rows.actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((r, i) => (
                <tr key={String(r.id ?? `new-${i}`)} data-part="row">
                  {spec.fields.map((f) => (
                    <td key={f.name} className={cn('px-1.5 py-1.5 align-top', f.type === 'string' || f.type === 'text' ? 'min-w-[12rem]' : 'w-32 min-w-[6.5rem]')}>
                      <RowCell f={f} value={r[f.name]} onChange={(v) => edit(i, f.name, v)} id={fid(i, f.name)} disabled={p.disabled} label={t('kind.rows.cell', { field: f.label, n: String(i + 1) })} />
                    </td>
                  ))}
                  {pv && <td className="whitespace-nowrap px-2 py-1.5 text-end align-middle tabular-nums text-muted-foreground">{pv.money ? money(amount(r)) : amount(r).toLocaleString()}</td>}
                  <td className="px-1 py-1.5 align-middle">
                    <span className="flex justify-end gap-0.5">
                      <button type="button" disabled={p.disabled || i === 0} onClick={() => move(i, -1)} aria-label={t('kind.rows.up', { n: String(i + 1) })} className="rounded p-1 text-muted-foreground hover:text-foreground disabled:opacity-30">
                        ↑
                      </button>
                      <button type="button" disabled={p.disabled || i === rows.length - 1} onClick={() => move(i, 1)} aria-label={t('kind.rows.down', { n: String(i + 1) })} className="rounded p-1 text-muted-foreground hover:text-foreground disabled:opacity-30">
                        ↓
                      </button>
                      <button type="button" disabled={p.disabled} onClick={() => set(rows.filter((_, j) => j !== i))} aria-label={t('kind.rows.remove', { n: String(i + 1) })} className="rounded p-1 text-muted-foreground hover:text-danger">
                        <X className="h-4 w-4" aria-hidden />
                      </button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
            {pv && (
              <tfoot className="border-t-2 border-border bg-muted/40">
                <tr>
                  <th scope="row" colSpan={spec.fields.length} className="px-2 py-2 text-end text-sm font-medium">
                    {t('kind.rows.total')}
                  </th>
                  <td data-part="total" className="px-2 py-2 text-end font-semibold tabular-nums">
                    {pv.money ? money(total) : total.toLocaleString()}
                  </td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
      {/* a phone: each row a card of its fields */}
      {phone && (
      <ul className="grid gap-2">
        {rows.map((r, i) => (
          <li key={String(r.id ?? `new-${i}`)} className="grid gap-2 rounded-xl border border-border p-3">
            {spec.fields.map((f) => (
              <label key={f.name} className="grid gap-1 text-xs text-muted-foreground">
                {f.label}
                <RowCell f={f} value={r[f.name]} onChange={(v) => edit(i, f.name, v)} id={fid(i, f.name)} disabled={p.disabled} label={t('kind.rows.cell', { field: f.label, n: String(i + 1) })} />
              </label>
            ))}
            <div className="flex items-center justify-between text-sm">
              {pv ? <span className="tabular-nums">{pv.money ? money(amount(r)) : amount(r)}</span> : <span />}
              <button type="button" onClick={() => set(rows.filter((_, j) => j !== i))} className="text-danger">
                {t('kind.rows.removeShort')}
              </button>
            </div>
          </li>
        ))}
        {pv && rows.length > 0 && (
          <li className="flex justify-between px-1 text-sm font-semibold">
            <span>{t('kind.rows.total')}</span>
            <span data-part="total" className="tabular-nums">{pv.money ? money(total) : total}</span>
          </li>
        )}
      </ul>
      )}
      <button type="button" disabled={p.disabled} onClick={() => set([...rows, {}])} className="inline-flex h-9 w-fit items-center gap-1.5 rounded-lg border border-dashed border-input px-3 text-sm font-medium text-muted-foreground hover:border-primary hover:text-foreground">
        <Plus className="h-4 w-4" aria-hidden /> {t('kind.rows.add', { thing: spec.noun ?? (SPEC.labels.entities[spec.entity]?.name ?? spec.entity).toLowerCase() })}
      </button>
    </div>
  );
}

/**
 * T3: how something repeats: never, or every n days / weeks (on chosen weekdays) / months / years; ending never, on a
 * day, or after a number of times; and days it skips.
 */
function RecurrenceInput(p: KindControlProps) {
  // an empty object (a form's blank start) is "never", not a rule with its fields missing
  const r = (p.value && typeof p.value === 'object' && (p.value as Recurrence).freq ? p.value : null) as Recurrence | null;
  const set = (patch: Partial<Recurrence> | null) => p.onChange(patch === null ? null : { ...(r ?? { freq: 'WEEKLY', interval: 1 }), ...patch });
  const [skip, setSkip] = React.useState('');
  const ends = r?.until ? 'until' : r?.count ? 'count' : 'never';
  const unit = (f: Recurrence['freq']) => t(`kind.recurrence.unit.${f}` as never);
  return (
    <div role="group" aria-labelledby={`${p.id}-label`} className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <select
          id={p.id}
          aria-describedby={p.describedBy}
          disabled={p.disabled}
          value={r?.freq ?? ''}
          onChange={(e) => (e.target.value ? set({ freq: e.target.value as Recurrence['freq'], ...(e.target.value !== 'WEEKLY' ? { byDay: undefined } : {}) }) : set(null))}
          className={cn(CONTROL, 'h-10 w-auto min-w-[9rem]')}
        >
          <option value="">{t('kind.recurrence.never')}</option>
          {(['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'] as const).map((f) => (
            <option key={f} value={f}>
              {t(`kind.recurrence.freq.${f}` as never)}
            </option>
          ))}
        </select>
        {r && (
          <label className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">{t('kind.recurrence.every')}</span>
            <input type="number" min={1} max={365} disabled={p.disabled} value={r.interval ?? 1} onChange={(e) => set({ interval: Math.max(1, Number(e.target.value) || 1) })} className={cn(CONTROL, 'h-10 w-20 tabular-nums')} aria-label={t('kind.recurrence.every')} />
            <span className="text-muted-foreground">{unit(r.freq)}</span>
          </label>
        )}
      </div>
      {r?.freq === 'WEEKLY' && (
        <div role="group" aria-label={t('kind.recurrence.onDays')} className="flex flex-wrap gap-1.5">
          {WEEKDAYS.map((d) => {
            const on = !!r.byDay?.includes(d);
            return (
              <button
                key={d}
                type="button"
                aria-pressed={on}
                disabled={p.disabled}
                onClick={() => set({ byDay: on ? (r.byDay ?? []).filter((x) => x !== d) : WEEKDAYS.filter((x) => x === d || r.byDay?.includes(x)) })}
                className={cn('h-9 min-w-11 rounded-full border px-3 text-sm font-medium outline-none transition focus-visible:ring-2 focus-visible:ring-ring', on ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-background text-foreground hover:bg-muted')}
              >
                {weekdayName(d, SPEC.app.locale ?? 'en')}
              </button>
            );
          })}
        </div>
      )}
      {r && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">{t('kind.recurrence.ends')}</span>
          <select disabled={p.disabled} value={ends} onChange={(e) => set(e.target.value === 'never' ? { until: undefined, count: undefined } : e.target.value === 'until' ? { until: new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10), count: undefined } : { count: 10, until: undefined, start: r.start ?? new Date().toISOString().slice(0, 10) })} className={cn(CONTROL, 'h-10 w-auto')} aria-label={t('kind.recurrence.ends')}>
            <option value="never">{t('kind.recurrence.endsNever')}</option>
            <option value="until">{t('kind.recurrence.endsOn')}</option>
            <option value="count">{t('kind.recurrence.endsAfter')}</option>
          </select>
          {ends === 'until' && <input type="date" disabled={p.disabled} value={r.until ?? ''} onChange={(e) => set({ until: e.target.value || undefined })} className={cn(CONTROL, 'h-10 w-auto')} aria-label={t('kind.recurrence.endsOn')} />}
          {ends === 'count' && (
            <label className="flex items-center gap-2">
              <input type="number" min={1} max={1000} disabled={p.disabled} value={r.count ?? 10} onChange={(e) => set({ count: Math.max(1, Number(e.target.value) || 1) })} className={cn(CONTROL, 'h-10 w-20 tabular-nums')} aria-label={t('kind.recurrence.times')} />
              <span className="text-muted-foreground">{t('kind.recurrence.times')}</span>
            </label>
          )}
        </div>
      )}
      {r && (
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground">{t('kind.recurrence.skip')}</span>
            <input type="date" disabled={p.disabled} value={skip} onChange={(e) => setSkip(e.target.value)} className={cn(CONTROL, 'h-10 w-auto')} aria-label={t('kind.recurrence.skip')} />
            <button type="button" disabled={p.disabled || !skip} onClick={() => (set({ except: [...new Set([...(r.except ?? []), skip])].sort() }), setSkip(''))} className="h-10 rounded-lg border border-input px-3 font-medium hover:bg-muted disabled:opacity-50">
              {t('kind.recurrence.addSkip')}
            </button>
          </div>
          {!!r.except?.length && (
            <ul className="flex flex-wrap gap-1.5" aria-label={t('kind.recurrence.skipped')}>
              {r.except.map((d) => (
                <li key={d} className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs">
                  {formatDate(`${d}T00:00:00Z`)}
                  <button type="button" disabled={p.disabled} aria-label={t('kind.recurrence.unskip', { day: d })} onClick={() => set({ except: r.except!.filter((x) => x !== d) })} className="rounded-full px-1 text-muted-foreground hover:text-foreground">
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

/** A point: typed, or the device's own location (asked for only when pressed). */
function GeoInput(p: KindControlProps) {
  const g = (p.value && typeof p.value === 'object' ? p.value : null) as GeoPoint | null;
  const [state, setState] = React.useState<'idle' | 'locating' | 'denied'>('idle');
  const [canLocate, setCanLocate] = React.useState(false);
  React.useEffect(() => setCanLocate(typeof navigator !== 'undefined' && !!navigator.geolocation), []);
  const set = (k: 'lat' | 'lng', v: string) => {
    const n = v === '' ? null : Number(v);
    const next = { lat: g?.lat ?? null, lng: g?.lng ?? null, [k]: n } as { lat: number | null; lng: number | null };
    p.onChange(next.lat === null && next.lng === null ? null : next);
  };
  const locate = () => {
    setState('locating');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setState('idle');
        p.onChange({ lat: Math.round(pos.coords.latitude * 1e6) / 1e6, lng: Math.round(pos.coords.longitude * 1e6) / 1e6 });
      },
      () => setState('denied'),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };
  return (
    <div className="grid gap-2">
      <div role="group" aria-labelledby={`${p.id}-label`} className="grid grid-cols-2 gap-3">
        <label className="grid gap-1">
          <span className="text-xs text-muted-foreground">{t('kind.geo.lat')}</span>
          <input {...aria(p)} type="number" step="any" min={-90} max={90} inputMode="decimal" value={g?.lat ?? ''} onChange={(e) => set('lat', e.target.value)} className={cn(CONTROL, 'h-11 tabular-nums')} />
        </label>
        <label className="grid gap-1">
          <span className="text-xs text-muted-foreground">{t('kind.geo.lng')}</span>
          <input type="number" step="any" min={-180} max={180} inputMode="decimal" disabled={p.disabled} value={g?.lng ?? ''} onChange={(e) => set('lng', e.target.value)} className={cn(CONTROL, 'h-11 tabular-nums')} />
        </label>
      </div>
      {canLocate ? (
        <div className="flex items-center gap-3">
          <button type="button" onClick={locate} disabled={p.disabled || state === 'locating'} className="inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60">
            {state === 'locating' ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <LocateFixed aria-hidden className="size-4" />}
            {state === 'locating' ? t('kind.geo.locating') : t('kind.geo.locate')}
          </button>
          {state === 'denied' ? (
            <span role="status" className="text-xs text-muted-foreground">
              {t('kind.geo.denied')}
            </span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

interface Pending {
  key: string;
  name: string;
  progress: number;
  error?: string;
  abort: AbortController;
}

/**
 * Files for a file field: pressed, dropped or pasted, uploaded at once (with progress), kept as the field's value.
 * An image shows as a thumbnail; anything else as its name. One file (`multiple` false) is replaced by the next.
 */
export function FileInput(p: KindControlProps & { multiple: boolean; look?: 'drop' | 'button' | 'gallery'; crop?: number; round?: boolean }) {
  const look = p.look ?? 'drop';
  const { info } = p;
  const image = info.kind === 'image' || info.kind === 'signature';
  const files = (p.multiple ? (Array.isArray(p.value) ? p.value : []) : p.value ? [p.value] : []).map(asFile).filter((x): x is FileValue => !!x);
  const [pending, setPending] = React.useState<Pending[]>([]);
  const [over, setOver] = React.useState(false);
  const input = React.useRef<HTMLInputElement>(null);
  const latest = React.useRef(files);
  latest.current = files;
  // with `crop`, each picture goes through the crop dialog first; only the crop is uploaded
  const [cropping, setCropping] = React.useState<File[]>([]);
  const start = (list: FileList | File[]) => {
    const chosen = Array.from(list).slice(0, p.multiple ? 20 : 1);
    if (p.crop && image) {
      setCropping((xs) => [...xs, ...chosen.filter((f) => /^image\//.test(f.type))]);
      const rest = chosen.filter((f) => !/^image\//.test(f.type));
      if (rest.length) upload(rest);
      return;
    }
    upload(chosen);
  };
  const upload = (chosen: File[]) => {
    for (const file of chosen) {
      const key = `${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`;
      const abort = new AbortController();
      setPending((xs) => [...xs, { key, name: file.name, progress: 0, abort }]);
      api
        .uploadField(info.entity ?? '', info.name, file, { recordId: info.recordId, signal: abort.signal, onProgress: (pr) => setPending((xs) => xs.map((x) => (x.key === key ? { ...x, progress: pr } : x))) })
        .then((up) => {
          setPending((xs) => xs.filter((x) => x.key !== key));
          const v = { id: up.id, name: up.name, size: up.size, mime: up.mime, kind: up.kind, url: up.url, ...(up.width ? { width: up.width, height: up.height } : {}) };
          p.onChange(p.multiple ? [...latest.current, v] : v);
        })
        .catch((err: Error & { aborted?: boolean }) => {
          if (err.aborted) return setPending((xs) => xs.filter((x) => x.key !== key));
          setPending((xs) => xs.map((x) => (x.key === key ? { ...x, error: err.message } : x)));
        });
    }
  };
  const remove = (i: number) => p.onChange(p.multiple ? files.filter((_, j) => j !== i) : null);
  const accept = image ? 'image/*' : info.kind === 'video' ? 'video/*' : info.kind === 'audio' ? 'audio/*' : info.kind === 'pdf' ? 'application/pdf' : undefined;
  const label = image ? (p.multiple ? t('kind.file.chooseMany') : t('kind.file.chooseImage')) : p.multiple ? t('kind.file.chooseMany') : t('kind.file.choose');
  const canAdd = p.multiple || !files.length;
  const cropper = p.crop ? (
    <CropDialog
      file={cropping[0] ?? null}
      aspect={p.crop}
      round={p.round}
      onDone={(f) => {
        setCropping((xs) => xs.slice(1));
        upload([f]);
      }}
      onCancel={() => setCropping((xs) => xs.slice(1))}
    />
  ) : null;
  // each piece is a part of the element (`design.elements.fileInput.parts`), whichever form draws it
  const pt = (name: string) => ({ 'data-el': 'fileInput', 'data-part': name });
  const dropProps = {
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault();
      setOver(true);
    },
    onDragLeave: () => setOver(false),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setOver(false);
      if (!p.disabled && e.dataTransfer.files.length) start(e.dataTransfer.files);
    },
    onPaste: (e: React.ClipboardEvent) => {
      if (!p.disabled && e.clipboardData.files.length) start(e.clipboardData.files);
    },
  };
  const picker = (
    <input
      ref={input}
      type="file"
      hidden
      accept={accept}
      multiple={p.multiple}
      onChange={(e) => {
        if (e.target.files?.length) start(e.target.files);
        e.target.value = '';
      }}
    />
  );
  const pickButton = (cls?: string) => (
    <button
      id={p.id}
      type="button"
      aria-describedby={p.describedBy}
      disabled={p.disabled}
      onClick={() => input.current?.click()}
      {...pt('pick')}
      className={cn('inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60', cls)}
    >
      {image ? <ImagePlus aria-hidden className="size-4" /> : <Paperclip aria-hidden className="size-4" />}
      {files.length && !p.multiple ? t('kind.file.replace') : label}
    </button>
  );
  const removeButton = (i: number, f: FileValue, floating: boolean) => (
    <button
      type="button"
      disabled={p.disabled}
      aria-label={t('kind.file.remove', { name: f.name ?? info.label })}
      onClick={() => remove(i)}
      className={cn(
        'inline-flex size-7 items-center justify-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        floating && 'absolute -end-2 -top-2 border border-border bg-background shadow-sm',
      )}
    >
      <X aria-hidden className="size-3.5" />
    </button>
  );
  const uploads = pending.map((x) => (
    <div key={x.key} role="status" {...pt('upload')} className={cn('flex items-center gap-3 rounded-lg border px-3 py-2 text-sm', x.error ? 'border-danger/40 text-danger' : 'border-border text-muted-foreground')}>
      {x.error ? null : <Loader2 aria-hidden className="size-4 shrink-0 animate-spin" />}
      <span className="min-w-0 flex-1 truncate">{x.error ? t('kind.file.failed', { name: x.name, reason: x.error }) : t('kind.file.uploading', { name: x.name })}</span>
      {!x.error ? (
        <span className="h-1.5 w-24 overflow-hidden rounded-full bg-muted" aria-hidden>
          <span className="block h-full bg-primary transition-[width]" style={{ width: `${Math.round(x.progress * 100)}%` }} />
        </span>
      ) : null}
      <button type="button" aria-label={t('kind.file.cancel')} onClick={() => (x.error ? setPending((xs) => xs.filter((y) => y.key !== x.key)) : x.abort.abort())} className="inline-flex size-6 items-center justify-center rounded-full hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <X aria-hidden className="size-3.5" />
      </button>
    </div>
  ));

  // gallery: square tiles in a grid, the last one an "add" tile (a drop target too)
  if (look === 'gallery') {
    return (
      <div className="grid gap-2">
        {cropper}
        <ul {...pt('grid')} className="grid grid-cols-[repeat(auto-fill,minmax(6rem,1fr))] gap-3">
          {files.map((f, i) => (
            <li key={f.id ?? f.url} {...pt('item')} className="group relative aspect-square">
              {isImage(f, info) ? <ImageThumb file={f} alt={`${info.label} ${i + 1}`} size="md" /> : <FileLink file={f} />}
              {removeButton(i, f, true)}
            </li>
          ))}
          {canAdd ? (
            <li className="aspect-square">
              <button
                id={p.id}
                type="button"
                aria-describedby={p.describedBy}
                aria-label={label}
                disabled={p.disabled}
                onClick={() => input.current?.click()}
                {...dropProps}
                {...pt('add')}
                className={cn(
                  'flex size-full flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed text-xs font-medium text-muted-foreground transition hover:border-primary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60',
                  over ? 'border-primary bg-primary/5' : 'border-input',
                  p.invalid && 'border-danger',
                )}
              >
                <Plus aria-hidden className="size-5" />
                {t('kind.file.add')}
              </button>
            </li>
          ) : null}
        </ul>
        {uploads}
        {picker}
      </div>
    );
  }

  // button: one button, the chosen file beside it — no frame
  if (look === 'button') {
    return (
      <div className="grid gap-2">
        {cropper}
        <div {...dropProps} className="flex flex-wrap items-center gap-2">
          {pickButton()}
          {files.map((f, i) => (
            <span key={f.id ?? f.url} {...pt('file')} className="inline-flex max-w-full items-center gap-1 rounded-full bg-muted py-0.5 ps-3 pe-0.5 text-sm text-foreground">
              <span className="min-w-0 truncate">{f.name ?? info.label}</span>
              {removeButton(i, f, false)}
            </span>
          ))}
        </div>
        {uploads}
        {picker}
      </div>
    );
  }

  // dropzone: a large area to drop on (or choose from), the files as rows under it
  return (
    <div className="grid gap-2">
        {cropper}
      {files.length ? (
        <ul {...pt('files')} className={cn(image ? 'flex flex-wrap gap-2' : 'grid gap-1.5')}>
          {files.map((f, i) => (
            <li key={f.id ?? f.url} {...pt('file')} className={cn('group relative', !image && 'flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2')}>
              {isImage(f, info) ? <ImageThumb file={f} alt={`${info.label} ${i + 1}`} size={image ? 'md' : 'sm'} /> : <FileLink file={f} />}
              {removeButton(i, f, image)}
            </li>
          ))}
        </ul>
      ) : null}
      {uploads}
      {canAdd || !p.multiple ? (
        <div
          {...dropProps}
          {...pt('zone')}
          className={cn(
            'grid justify-items-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-center transition',
            over ? 'border-primary bg-primary/5' : 'border-input',
            p.invalid && 'border-danger',
          )}
        >
          <span aria-hidden className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <Upload className="size-5" />
          </span>
          <span className="text-sm text-muted-foreground">{t('kind.file.dropHere')}</span>
          {pickButton()}
        </div>
      ) : null}
      {picker}
    </div>
  );
}

// ── otp: a one-time code typed into boxes ─────────────────────────────────────────

function OtpSlot({ char, hasFakeCaret, isActive, invalid }: SlotProps & { invalid?: boolean }) {
  return (
    <div
      className={cn(
        'relative flex h-12 w-10 items-center justify-center rounded-lg border bg-background text-lg font-semibold tabular-nums text-foreground transition-[border-color,box-shadow] sm:w-11',
        isActive ? 'z-10 border-ring ring-2 ring-ring/40' : 'border-input',
        invalid && !isActive && 'border-danger',
      )}
    >
      {char}
      {hasFakeCaret && (
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden>
          <span className="h-5 w-px animate-pulse bg-foreground motion-reduce:animate-none" />
        </span>
      )}
    </div>
  );
}

/**
 * A one-time code (two-factor, a confirmation, a check-in) in boxes: digits only, pasted or filled from a text message
 * or an email in one go, `onComplete` once every box is filled. One real input under the boxes, so a screen reader and
 * the browser's autofill see one field.
 */
export function OtpInput({
  id,
  value,
  onChange,
  length = 6,
  label,
  invalid,
  disabled,
  autoFocus,
  onComplete,
}: {
  id?: string;
  value: string;
  onChange: (v: string) => void;
  length?: number;
  label?: string;
  invalid?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  onComplete?: (v: string) => void;
}) {
  const half = length % 2 === 0 && length >= 6 ? length / 2 : 0;
  return (
    <OTPInput
      id={id}
      aria-label={label}
      aria-invalid={invalid || undefined}
      maxLength={length}
      value={value}
      onChange={(v) => onChange(v.replace(/\D/g, ''))}
      onComplete={onComplete}
      pattern={REGEXP_ONLY_DIGITS}
      inputMode="numeric"
      autoComplete="one-time-code"
      disabled={disabled}
      autoFocus={autoFocus}
      containerClassName="flex items-center gap-2 has-[:disabled]:opacity-60"
      render={({ slots }) => (
        <>
          {slots.map((slot, i) => (
            <React.Fragment key={i}>
              {half > 0 && i === half && <span className="mx-0.5 h-1 w-2.5 rounded-full bg-border-strong" aria-hidden />}
              <OtpSlot {...slot} invalid={invalid} />
            </React.Fragment>
          ))}
        </>
      )}
    />
  );
}
