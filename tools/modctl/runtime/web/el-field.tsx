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
import { house } from './spec';
import { hasKindControl, KindControl, type KindInfo } from './controls';
import { part, type ElBase, type ElForm } from './el-kit';
import { t } from './text';

export interface FieldInfo {
  name: string;
  kind: 'string' | 'text' | 'int' | 'money' | 'boolean' | 'date' | 'datetime' | 'enum' | 'email' | 'password' | 'card' | 'ref';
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
  /** an entity field of one of the richer types (decimal, a list, a file, a point, rich text …) or a record to pick: drawn by the shared controls (V4, V6) */
  field?: KindInfo;
  /** V15: not drawn while its condition doesn't hold (and not sent) */
  hidden?: boolean;
}

type Parts = Record<string, string> | undefined;

const CONTROL =
  'w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground shadow-xs outline-none transition placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-60';

function Control({ form, info, parts, id }: ElForm & { info: FieldInfo; parts: Parts; id: string }) {
  if (!form) return null;
  const req = info.required ? { 'aria-required': true as const } : {};
  const invalid = !!form.errors?.[info.name];
  const described = [info.hint ? `${id}-hint` : '', invalid ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined;
  const describedBy = { ...(described ? { 'aria-describedby': described } : {}), ...(invalid ? { 'aria-invalid': true as const } : {}) };
  const ctl = (extra?: string) => part('field', 'control', parts, cn(CONTROL, 'aria-[invalid=true]:border-danger', extra));
  const type = info.type;
  // the richer kinds, and a record to pick (V6: searchable, one or several)
  if (info.field && (hasKindControl(info.field) || info.field.type === 'relation')) {
    return <KindControl id={id} info={{ ...info.field, required: info.required }} value={form.values[info.name]} onChange={(v) => form.set(info.name, v)} invalid={invalid} describedBy={described} />;
  }
  if (info.kind === 'card') {
    const cell = (p: 'number' | 'expiry' | 'cvc' | 'name', label: string, placeholder: string, cls?: string) => (
      <label className={cn('grid gap-1', cls)}>
        <span className="text-xs text-muted-foreground">{label}</span>
        <input {...form.card(info.name, p)} placeholder={placeholder} {...req} {...(invalid ? { 'aria-invalid': true as const } : {})} {...ctl('h-11 tabular-nums')} />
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
                'ds-shape inline-flex h-10 cursor-pointer select-none items-center rounded-full border border-border bg-background px-4 text-sm font-medium text-foreground outline-none transition hover:border-foreground/40 focus-visible:ring-2 focus-visible:ring-ring aria-checked:border-[var(--sel,var(--foreground))] aria-checked:bg-[var(--sel,var(--foreground))] aria-checked:text-[var(--sel-fg,var(--background))]',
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
  if (info.kind === 'date') {
    // a date input takes the day alone: a record's date arrives as the day at midnight UTC ("2026-12-31T00:00:00.000Z")
    const own = form.input(info.name);
    const day = typeof own.value === 'string' ? own.value.slice(0, 10) : own.value;
    return <input type="date" {...own} value={day} {...req} {...describedBy} {...ctl('h-11')} />;
  }
  const inputType = info.kind === 'email' || info.kind === 'password' ? info.kind : type === 'tel' || type === 'url' ? type : 'text';
  const auto = info.autoComplete ?? (info.kind === 'email' ? 'email' : undefined);
  return <input type={inputType} {...form.input(info.name)} placeholder={info.placeholder} autoComplete={auto} {...req} {...describedBy} {...ctl('h-11')} />;
}

/** The line under a field that says what is wrong with it (V3). */
function FieldError({ form, name, id, parts }: ElForm & { name: string; id: string; parts: Parts }) {
  const message = form?.errors?.[name];
  if (!message) return null;
  return (
    <p id={`${id}-error`} {...part('field', 'fieldError', parts, 'text-xs font-medium text-danger')}>
      {message}
    </p>
  );
}

function FieldRow({ form, info, parts, variant, className, studio }: ElForm & { info: FieldInfo; parts: Parts; variant?: string; className?: string; studio?: string }) {
  const id = form ? form.id(info.name) : info.name;
  if (info.hidden) return null;
  if (info.kind === 'boolean') {
    return (
      <div {...part('field', 'root', parts, cn('flex items-start gap-3', className))} data-studio={studio}>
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
          <FieldError form={form} name={info.name} id={id} parts={parts} />
        </span>
      </div>
    );
  }
  const inline = variant === 'inline';
  return (
    <div {...part('field', 'root', parts, cn(inline ? 'grid gap-1.5 sm:grid-cols-[12rem_1fr] sm:items-start sm:gap-6' : 'grid gap-1.5', className))} data-studio={studio}>
      <label id={`${id}-label`} htmlFor={info.kind === 'card' || info.type === 'pills' || (info.field && ['duration', 'address'].includes(info.field.kind ?? '')) ? undefined : id} {...part('field', 'label', parts, cn('text-sm font-medium text-foreground', inline && 'sm:pt-2.5'))}>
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
        <FieldError form={form} name={info.name} id={id} parts={parts} />
      </div>
    </div>
  );
}

/** One input of the enclosing form: label, control, hint. */
export function ElField({ form, info, variant, studio, parts, className }: ElBase & ElForm & { info: FieldInfo }) {
  return <FieldRow form={form} info={info} parts={parts} variant={variant} className={className} studio={studio} />;
}

/**
 * A form's whole body when it has no markup of its own: its fields, its error line and its submit button. A wizard's
 * step drawn this way (V14) also has Back, and says so when what was typed last time came back (a draft).
 */
export function ElFormFields({
  form,
  fields,
  submit,
  columns = 1,
  back,
  draft,
  variant,
  parts,
  className,
}: ElBase & ElForm & { fields: FieldInfo[]; submit: string; columns?: number; back?: () => void; draft?: { restored: boolean; discard(): void } }) {
  const span = columns === 2 ? 'sm:col-span-2' : undefined;
  return (
    <div {...part('field', 'grid', parts, cn('grid gap-5', columns === 2 && 'sm:grid-cols-2', className))}>
      {draft?.restored ? (
        <p role="status" {...part('field', 'draft', parts, cn('flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground', span))}>
          {t('el.field.draftRestored')}
          <button type="button" onClick={draft.discard} className="font-medium text-foreground underline underline-offset-4 outline-none hover:no-underline focus-visible:ring-2 focus-visible:ring-ring">
            {t('el.field.draftDiscard')}
          </button>
        </p>
      ) : null}
      {fields.map((fi) => (
        <FieldRow key={fi.name} form={form} info={fi} parts={parts} variant={variant} className={cn((fi.wide || fi.kind === 'text' || fi.kind === 'card' || fi.type === 'textarea' || ['richtext', 'markdown', 'address'].includes(fi.field?.kind ?? '')) && span)} />
      ))}
      {form?.error ? (
        <p role="alert" {...part('field', 'error', parts, cn('text-sm font-medium text-danger', span))}>
          {form.error}
        </p>
      ) : null}
      <div data-form-actions={house().formActions} className={cn(back && 'flex flex-wrap items-center gap-3', house().formActions === 'end' && 'flex justify-end', house().formActions === 'full' && '[&>button[type=submit]]:w-full', span)}>
        {back ? (
          <button
            type="button"
            onClick={back}
            data-slot="button"
            {...part('field', 'back', parts, 'ds-shape inline-flex h-11 items-center justify-center rounded-lg border border-border bg-background px-5 text-sm font-medium text-foreground transition hover:bg-muted')}
          >
            {t('common.back')}
          </button>
        ) : null}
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
