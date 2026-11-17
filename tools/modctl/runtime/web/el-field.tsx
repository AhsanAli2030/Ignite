'use client';

/**
 * Kit element `field`: one input of the enclosing form with its label, hint and the right control for its kind (text,
 * long text, number, money, date, a choice, a switch, a card) — and `ElFormFields`, which a form with no markup of its
 * own draws: every input of its action, the form's error and its submit button. The compiler hands each field what
 * the action says about the input (kind, label, bounds, options), so a manifest names the input and nothing else.
 */
import * as React from 'react';
import { Loader2Icon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { part, type ElBase, type ElForm } from './el-kit';
import { t } from './text';

export interface FieldInfo {
  name: string;
  kind: 'string' | 'text' | 'int' | 'money' | 'boolean' | 'date' | 'datetime' | 'enum' | 'email' | 'password' | 'card';
  label: string;
  required?: boolean;
  min?: number;
  max?: number;
  options?: readonly { value: string; label: string }[];
  /** a different control: textarea, select, pills, tel, url */
  type?: string;
  hint?: string;
  placeholder?: string;
  rows?: number;
  autoComplete?: string;
  /** spans both columns of a two-column form */
  wide?: boolean;
}

type Parts = Record<string, string> | undefined;

const CONTROL =
  'w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground shadow-xs outline-none transition placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-60';

function Control({ form, info, parts, id }: ElForm & { info: FieldInfo; parts: Parts; id: string }) {
  if (!form) return null;
  const req = info.required ? { 'aria-required': true as const } : {};
  const describedBy = info.hint ? { 'aria-describedby': `${id}-hint` } : {};
  const ctl = (extra?: string) => part('field', 'control', parts, cn(CONTROL, extra));
  const type = info.type;
  if (info.kind === 'card') {
    const cell = (p: 'number' | 'expiry' | 'cvc' | 'name', label: string, placeholder: string, cls?: string) => (
      <label className={cn('grid gap-1', cls)}>
        <span className="text-xs text-muted-foreground">{label}</span>
        <input {...form.card(info.name, p)} placeholder={placeholder} {...req} {...ctl('h-11 tabular-nums')} />
      </label>
    );
    return (
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {cell('number', t('el.field.cardNumber'), t('el.field.cardNumberPlaceholder'), 'col-span-2')}
        {cell('expiry', t('el.field.cardExpiry'), t('el.field.cardExpiryPlaceholder'))}
        {cell('cvc', t('el.field.cardCvc'), t('el.field.cardCvcPlaceholder'))}
      </div>
    );
  }
  if (info.kind === 'text' || type === 'textarea') {
    return <textarea {...form.input(info.name)} rows={info.rows ?? 4} placeholder={info.placeholder} {...req} {...describedBy} {...ctl('min-h-24 py-2.5 leading-relaxed')} />;
  }
  if (info.kind === 'enum' && type === 'pills') {
    return (
      <div role="radiogroup" aria-labelledby={`${id}-label`} className="flex flex-wrap gap-2">
        {(info.options ?? []).map((o) => {
          const opt = form.option(info.name, o.value);
          return (
            <div
              key={o.value}
              {...opt}
              {...part(
                'field',
                'option',
                parts,
                'ds-shape inline-flex h-10 cursor-pointer select-none items-center rounded-full border border-border bg-background px-4 text-sm font-medium text-foreground outline-none transition hover:border-foreground/40 focus-visible:ring-2 focus-visible:ring-ring aria-checked:border-foreground aria-checked:bg-foreground aria-checked:text-background',
                opt['aria-checked'] && 'on',
              )}
            >
              {o.label}
            </div>
          );
        })}
      </div>
    );
  }
  if (info.kind === 'enum') {
    return (
      <select {...form.input(info.name)} {...req} {...describedBy} {...ctl('h-11 pe-8')}>
        <option value="" />
        {(info.options ?? []).map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    );
  }
  if (info.kind === 'int') return <input type="number" {...form.number(info.name)} min={info.min} max={info.max} placeholder={info.placeholder} {...req} {...describedBy} {...ctl('h-11 tabular-nums')} />;
  if (info.kind === 'money') return <input type="text" {...form.money(info.name)} placeholder={info.placeholder} {...req} {...describedBy} {...ctl('h-11 tabular-nums')} />;
  if (info.kind === 'datetime') return <input type="datetime-local" {...form.datetime(info.name)} {...req} {...describedBy} {...ctl('h-11')} />;
  if (info.kind === 'date') return <input type="date" {...form.input(info.name)} {...req} {...describedBy} {...ctl('h-11')} />;
  const inputType = info.kind === 'email' || info.kind === 'password' ? info.kind : type === 'tel' || type === 'url' ? type : 'text';
  const auto = info.autoComplete ?? (info.kind === 'email' ? 'email' : undefined);
  return <input type={inputType} {...form.input(info.name)} placeholder={info.placeholder} autoComplete={auto} {...req} {...describedBy} {...ctl('h-11')} />;
}

function FieldRow({ form, info, parts, variant, className, mark }: ElForm & { info: FieldInfo; parts: Parts; variant?: string; className?: string; mark?: string }) {
  const id = form ? form.id(info.name) : info.name;
  if (info.kind === 'boolean') {
    return (
      <div {...part('field', 'root', parts, cn('flex items-start gap-3', className))} data-studio={mark}>
        <input type="checkbox" {...form?.checkbox(info.name)} className="mt-0.5 size-4 shrink-0 rounded border-input accent-[var(--primary)]" />
        <span className="grid gap-0.5">
          <label htmlFor={id} {...part('field', 'label', parts, 'text-sm font-medium text-foreground')}>
            {info.label}
          </label>
          {info.hint ? (
            <span id={`${id}-hint`} {...part('field', 'hint', parts, 'text-xs text-muted-foreground')}>
              {info.hint}
            </span>
          ) : null}
        </span>
      </div>
    );
  }
  const inline = variant === 'inline';
  return (
    <div {...part('field', 'root', parts, cn(inline ? 'grid gap-1.5 sm:grid-cols-[12rem_1fr] sm:items-start sm:gap-6' : 'grid gap-1.5', className))} data-studio={mark}>
      <label id={`${id}-label`} htmlFor={info.kind === 'card' || info.type === 'pills' ? undefined : id} {...part('field', 'label', parts, cn('text-sm font-medium text-foreground', inline && 'sm:pt-2.5'))}>
        {info.label}
        {info.required ? null : <span {...part('field', 'optional', parts, 'ms-1.5 font-normal text-muted-foreground')}>{t('el.field.optional')}</span>}
      </label>
      <div className="grid gap-1.5">
        <Control form={form} info={info} parts={parts} id={id} />
        {info.hint ? (
          <p id={`${id}-hint`} {...part('field', 'hint', parts, 'text-xs text-muted-foreground')}>
            {info.hint}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** One input of the enclosing form: label, control, hint. */
export function ElField({ form, info, variant, mark, parts, className }: ElBase & ElForm & { info: FieldInfo }) {
  return <FieldRow form={form} info={info} parts={parts} variant={variant} className={className} mark={mark} />;
}

/** A form's whole body when it has no markup of its own: its fields, its error line and its submit button. */
export function ElFormFields({ form, fields, submit, columns = 1, variant, parts, className }: ElBase & ElForm & { fields: FieldInfo[]; submit: string; columns?: number }) {
  const span = columns === 2 ? 'sm:col-span-2' : undefined;
  return (
    <div {...part('field', 'grid', parts, cn('grid gap-5', columns === 2 && 'sm:grid-cols-2', className))}>
      {fields.map((fi) => (
        <FieldRow key={fi.name} form={form} info={fi} parts={parts} variant={variant} className={cn((fi.wide || fi.kind === 'text' || fi.kind === 'card' || fi.type === 'textarea') && span)} />
      ))}
      {form?.error ? (
        <p role="alert" {...part('field', 'error', parts, cn('text-sm font-medium text-danger', span))}>
          {form.error}
        </p>
      ) : null}
      <div className={span}>
        <button
          type="submit"
          disabled={form?.pending}
          aria-busy={form?.pending}
          data-slot="button"
          {...part('field', 'submit', parts, 'ds-shape inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-primary px-6 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90 disabled:opacity-60')}
        >
          {form?.pending ? <Loader2Icon aria-hidden className="size-4 animate-spin" /> : null}
          {submit}
        </button>
      </div>
    </div>
  );
}
