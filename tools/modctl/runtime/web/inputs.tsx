'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, ChevronsUpDown, CreditCard, Minus, Plus, Star, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { api } from './api';
import { hasKindControl, KindControl } from './controls';
import { centsFromInput, enumLabel, evalExpr, formatMoney, inputFromCents } from './format';
import { SPEC } from './spec';
import type { EntitySpec, FieldSpec, InputSpec } from './types';
import { t, tn } from './text';

/** What any input control needs to know. */
export interface Control {
  name: string;
  label: string;
  type: InputSpec['type'];
  required: boolean;
  min?: number;
  max?: number;
  values?: string[];
  valueLabels?: Record<string, string>;
  entity?: string;
  lines?: InputSpec['lines'];
  help?: string;
  /** the entity field it edits (the richer types draw their own control from it) */
  field?: FieldSpec;
  /** whose field it is, and the record being edited (uploads are checked against them) */
  entityName?: string;
  recordId?: string;
}

export function controlFromField(entity: EntitySpec, f: FieldSpec): Control {
  return {
    name: f.type === 'relation' ? f.fk! : f.name,
    label: f.label,
    type: f.type === 'relation' ? 'ref' : (f.type as Control['type']),
    required: !f.optional,
    values: f.values,
    valueLabels: f.values ? Object.fromEntries(f.values.map((v) => [v, enumLabel(entity.name, f.name, v).text])) : undefined,
    entity: f.target,
    field: f,
    entityName: entity.name,
  };
}

export function controlFromInput(i: InputSpec): Control {
  return { ...i };
}

const NONE = '__none__';

function EnumSelect({ id, c, value, onChange }: { id?: string; c: Control; value: any; onChange: (v: any) => void }) {
  return (
    <Select value={value ? String(value) : c.required || c.field?.notNull ? undefined : NONE} onValueChange={(v) => onChange(v === NONE ? null : v)}>
      <SelectTrigger id={id} className="w-full">
        <SelectValue placeholder={t('input.choose', { field: c.label })} />
      </SelectTrigger>
      <SelectContent>
        {!c.required && !c.field?.notNull && <SelectItem value={NONE}>—</SelectItem>}
        {(c.values ?? []).map((v) => (
          <SelectItem key={v} value={v}>
            {c.valueLabels?.[v] ?? v}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function useDebounced<T>(value: T, ms = 250): T {
  const [v, setV] = React.useState(value);
  React.useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Searchable picker for a related record (GET /<entities>/options). */
export function RelationSelect({ id, c, value, onChange }: { id?: string; c: Control; value: any; onChange: (v: any) => void }) {
  const [open, setOpen] = React.useState(false);
  const [q, setQ] = React.useState('');
  const dq = useDebounced(q);
  const target = c.entity!;
  const list = useQuery({ queryKey: ['options', target, dq], queryFn: () => api.options(target, { q: dq }), enabled: open });
  const current = useQuery({
    queryKey: ['options', target, 'ids', value],
    queryFn: () => api.options(target, { ids: value }),
    enabled: !!value,
  });
  const label = current.data?.find((o) => o.value === value)?.label;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button id={id} type="button" variant="outline" role="combobox" className="w-full justify-between font-normal">
          <span className={cn('truncate', !value && 'text-muted-foreground')}>{value ? (label ?? t('common.loading')) : t('input.choose', { field: c.label })}</span>
          <ChevronsUpDown className="h-4 w-4 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput placeholder={t('input.search')} value={q} onValueChange={setQ} />
          <CommandList>
            <CommandEmpty>{list.isLoading ? t('common.loading') : t('input.noResults')}</CommandEmpty>
            <CommandGroup>
              {!c.required && value && (
                <CommandItem
                  value="__clear__"
                  onSelect={() => {
                    onChange(null);
                    setOpen(false);
                  }}
                >
                  <X className="mr-2 h-4 w-4" /> {t('input.clear')}
                </CommandItem>
              )}
              {(list.data ?? []).map((o) => (
                <CommandItem
                  key={o.value}
                  value={o.value}
                  onSelect={() => {
                    onChange(o.value);
                    setOpen(false);
                  }}
                >
                  <Check className={cn('mr-2 h-4 w-4', o.value === value ? 'opacity-100' : 'opacity-0')} />
                  {o.label}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

export function MoneyInput({ value, onChange, id }: { value: any; onChange: (v: number | null) => void; id?: string }) {
  const [text, setText] = React.useState(inputFromCents(value));
  const [focused, setFocused] = React.useState(false);
  React.useEffect(() => {
    if (!focused) setText(inputFromCents(value));
  }, [value, focused]);
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
        {formatMoney(0).replace(/[\d.,\s]/g, '') || '$'}
      </span>
      <Input
        id={id}
        inputMode="decimal"
        className="pl-7 tabular-nums"
        value={text}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          setText(inputFromCents(centsFromInput(text)));
        }}
        onChange={(e) => {
          setText(e.target.value);
          onChange(centsFromInput(e.target.value));
        }}
        placeholder="0.00"
      />
    </div>
  );
}

function toDateInput(v: any, withTime: boolean): string {
  if (!v) return '';
  const d = new Date(String(v));
  if (Number.isNaN(d.getTime())) return '';
  if (!withTime) return d.toISOString().slice(0, 10);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function RatingInput({ value, onChange }: { value: any; onChange: (v: number) => void }) {
  const [hover, setHover] = React.useState(0);
  const v = Number(value) || 0;
  return (
    <div className="flex gap-1" onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map((i) => (
        <button key={i} type="button" aria-label={tn('input.ratingStar', i)} aria-pressed={v === i} onMouseEnter={() => setHover(i)} onClick={() => onChange(i)}>
          <Star className={cn('h-7 w-7 transition-colors', (hover || v) >= i ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground/40')} />
        </button>
      ))}
    </div>
  );
}

/** Pick line items (e.g. order lines to return) with a quantity each. */
export function LinesInput({ c, value, onChange, record }: { c: Control; value: any; onChange: (v: any) => void; record?: any }) {
  const rows: any[] = (record?.[c.lines?.include ?? ''] as any[]) ?? [];
  const current: { item: string; quantity: number }[] = Array.isArray(value) ? value : [];
  const qty = (id: string) => current.find((l) => l.item === id)?.quantity ?? 0;
  const set = (id: string, n: number) => {
    const rest = current.filter((l) => l.item !== id);
    onChange(n > 0 ? [...rest, { item: id, quantity: n }] : rest);
  };
  if (!rows.length) return <p className="text-sm text-muted-foreground">{t('input.lines.empty')}</p>;
  return (
    <div className="divide-y divide-border rounded-lg border border-border">
      {rows.map((r) => {
        const max = Math.max(0, Number(evalExpr(c.lines?.maxQty, { item: r }) ?? 0));
        const n = qty(r.id);
        const name = (c.lines?.display ?? []).slice(0, 2).map((d) => r[d]).filter(Boolean).join(' · ') || t('input.lines.item');
        return (
          <div key={r.id} className={cn('flex items-center gap-3 px-3 py-2.5', max === 0 && 'opacity-50')}>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{name}</p>
              <p className="text-xs text-muted-foreground">
                {(c.lines?.display ?? []).slice(2).map((d) => r[d]).filter(Boolean).join(' · ')} {max === 0 ? `· ${t('input.lines.none')}` : `· ${t('input.lines.upTo', { n: max })}`}
              </p>
            </div>
            <div className="flex items-center gap-1">
              <Button type="button" size="icon" variant="outline" className="h-8 w-8" disabled={n <= 0} onClick={() => set(r.id, n - 1)} aria-label={t('input.lines.fewer', { item: name })}>
                <Minus className="h-3.5 w-3.5" />
              </Button>
              <span className="w-6 text-center text-sm tabular-nums" aria-live="polite">{n}</span>
              <Button type="button" size="icon" variant="outline" className="h-8 w-8" disabled={n >= max} onClick={() => set(r.id, n + 1)} aria-label={t('input.lines.more', { item: name })}>
                <Plus className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export interface CardValue {
  number: string;
  expMonth: number | '';
  expYear: number | '';
  cvc: string;
  name?: string;
}

export function CardInput({ value, onChange }: { value: any; onChange: (v: CardValue) => void }) {
  const v: CardValue = value ?? { number: '', expMonth: '', expYear: '', cvc: '', name: '' };
  const [exp, setExp] = React.useState(v.expMonth && v.expYear ? `${String(v.expMonth).padStart(2, '0')}/${String(v.expYear).slice(-2)}` : '');
  const fmtNumber = (s: string) =>
    s
      .replace(/\D/g, '')
      .slice(0, 19)
      .replace(/(\d{4})(?=\d)/g, '$1 ');
  return (
    <div className="grid gap-3">
      <div className="grid gap-1.5">
        <Label htmlFor="cc-name">{t('input.card.name')}</Label>
        <Input id="cc-name" autoComplete="cc-name" value={v.name ?? ''} onChange={(e) => onChange({ ...v, name: e.target.value })} placeholder={t('input.card.namePlaceholder')} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="cc-number">{t('input.card.number')}</Label>
        <div className="relative">
          <CreditCard className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id="cc-number"
            className="pl-9 font-mono tracking-wider"
            inputMode="numeric"
            autoComplete="cc-number"
            value={fmtNumber(v.number)}
            onChange={(e) => onChange({ ...v, number: e.target.value.replace(/\D/g, '') })}
            placeholder="4242 4242 4242 4242"
          />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="cc-exp">{t('input.card.expiry')}</Label>
          <Input
            id="cc-exp"
            inputMode="numeric"
            autoComplete="cc-exp"
            value={exp}
            placeholder="12/30"
            onChange={(e) => {
              let s = e.target.value.replace(/[^\d]/g, '').slice(0, 4);
              if (s.length > 2) s = `${s.slice(0, 2)}/${s.slice(2)}`;
              setExp(s);
              const [mm, yy] = s.split('/');
              onChange({ ...v, expMonth: mm ? Number(mm) : '', expYear: yy && yy.length === 2 ? 2000 + Number(yy) : '' });
            }}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="cc-cvc">{t('input.card.cvc')}</Label>
          <Input id="cc-cvc" inputMode="numeric" autoComplete="cc-csc" value={v.cvc} placeholder="123" onChange={(e) => onChange({ ...v, cvc: e.target.value.replace(/\D/g, '').slice(0, 4) })} />
        </div>
      </div>
    </div>
  );
}

/** One labelled control of any kind. */
export function FieldInput({ c, value, onChange, record, error, beside }: { c: Control; value: any; onChange: (v: any) => void; record?: any; error?: string; /** the label beside the control (wide screens), not above it */ beside?: boolean }) {
  const id = `f-${c.name}`;
  let control: React.ReactNode;
  // the richer types (decimal, lists, files, a point, rich text …): one control set for both form systems
  const rich = c.field && hasKindControl(c.field) ? c.field : undefined;
  if (rich) {
    control = (
      <KindControl
        id={id}
        info={{ ...rich, name: rich.type === 'relation' ? rich.name : c.name, label: c.label, required: c.required, entity: c.entityName, recordId: c.recordId ?? record?.id }}
        value={value}
        onChange={onChange}
        invalid={!!error}
        describedBy={error ? `${id}-error` : undefined}
      />
    );
  } else switch (c.type) {
    case 'text':
      control = <Textarea id={id} value={value ?? ''} onChange={(e) => onChange(e.target.value)} rows={4} />;
      break;
    case 'int':
      control =
        c.name === 'rating' && c.max === 5 ? (
          <RatingInput value={value} onChange={onChange} />
        ) : (
          <Input
            id={id}
            type="number"
            inputMode="numeric"
            min={c.min}
            max={c.max}
            value={value ?? ''}
            onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
          />
        );
      break;
    case 'money':
      control = <MoneyInput id={id} value={value} onChange={onChange} />;
      break;
    case 'boolean':
      return (
        <div className="flex items-center justify-between gap-4 rounded-lg border border-border px-3 py-2.5">
          <Label htmlFor={id} className="font-normal">
            {c.label}
          </Label>
          <Switch id={id} checked={!!value} onCheckedChange={(v) => onChange(v)} />
        </div>
      );
    case 'date':
      control = <Input id={id} type="date" value={toDateInput(value, false)} onChange={(e) => onChange(e.target.value || null)} />;
      break;
    case 'datetime':
      control = (
        <Input
          id={id}
          type="datetime-local"
          value={toDateInput(value, true)}
          onChange={(e) => onChange(e.target.value ? new Date(e.target.value).toISOString() : null)}
        />
      );
      break;
    case 'enum':
      control = <EnumSelect id={id} c={c} value={value} onChange={onChange} />;
      break;
    case 'ref':
      control = <RelationSelect id={id} c={c} value={value} onChange={onChange} />;
      break;
    case 'lines':
      control = <LinesInput c={c} value={value} onChange={onChange} record={record} />;
      break;
    case 'card':
      control = <CardInput value={value} onChange={onChange} />;
      break;
    default:
      control = <Input id={id} value={value ?? ''} onChange={(e) => onChange(e.target.value)} maxLength={c.max} />;
  }
  return (
    <div className={beside ? 'grid gap-1.5 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)] sm:items-start sm:gap-x-6' : 'grid gap-1.5'}>
      {c.type !== 'card' && (
        <Label htmlFor={id} id={`${id}-label`} className={beside ? 'sm:pt-2.5' : undefined}>
          {c.label}
          {c.required && <span className="text-danger"> *</span>}
        </Label>
      )}
      <div className={beside ? 'min-w-0 sm:col-start-2' : 'contents'}>{control}</div>
      {c.help && <p className={beside ? 'text-xs text-muted-foreground sm:col-start-2' : 'text-xs text-muted-foreground'}>{c.help}</p>}
      {error && (
        <p id={`${id}-error`} role="alert" className={beside ? 'text-xs text-danger sm:col-start-2' : 'text-xs text-danger'}>
          {error}
        </p>
      )}
    </div>
  );
}

/** What a control's value is sent as: a many-to-many list as its ids (a loaded record holds the rows). */
export function sendValue(c: Control, v: unknown): unknown {
  if (c.field?.type === 'relation' && c.field.many && Array.isArray(v)) return v.map((x) => (x && typeof x === 'object' ? (x as { id: string }).id : x));
  return v;
}

/** Default value for a control (input defaults, booleans false). */
export function initialValue(c: Control & { default?: unknown }): unknown {
  if (c.default !== undefined) return c.default;
  if (c.type === 'boolean') return false;
  if (c.type === 'lines') return [];
  return undefined;
}

/** Client-side required check before hitting the server (the server re-validates everything). */
export function missingRequired(controls: Control[], values: Record<string, any>): string | undefined {
  for (const c of controls) {
    if (!c.required || c.type === 'boolean') continue;
    const v = values[c.name];
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)) return t('form.required', { field: c.label });
  }
  return undefined;
}

export const currencySymbol = () => SPEC.app.currency;
