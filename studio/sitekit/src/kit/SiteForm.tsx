'use client';

import { ChevronDown, CircleAlert, CircleCheck } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { forms } from '@/site/forms';
import { Button } from './Button';
import { cn } from './cn';
import { fieldError, HONEYPOT } from './form-rules';
import { EASE, feel, useReducedMotion } from './internal/motion';
import type { SiteFormDef, SiteFormField } from './types';

/**
 * How the form is drawn (2026-11-29: every site's form was the same two columns of boxed fields with "Optional" tags and a
 * big button, so the site's variety card picks one):
 *   boxed      two columns of boxed fields (the default)
 *   underline  two columns of fields drawn as a single rule under the words, the button small
 *   ledger     one field a row: its label in a column on the left, ruled rows like a filled-in sheet
 *   single     one wide column of large fields, the button the full width
 */
export type FormLook = 'boxed' | 'underline' | 'ledger' | 'single';

export interface SiteFormProps {
  /** A key of src/site/forms.ts. */
  id: string;
  submitLabel?: string;
  look?: FormLook;
  className?: string;
}

/**
 * A form from src/site/forms.ts: fields, checks, spam protection and sending are all handled. An unknown id draws
 * nothing and warns in the console.
 */
export function SiteForm({ id, submitLabel = 'Send', look = 'boxed', className }: SiteFormProps) {
  const def = Object.hasOwn(forms, id) ? forms[id] : undefined;

  useEffect(() => {
    if (!def) console.warn(`SiteForm: there is no form "${id}" in src/site/forms.ts.`);
  }, [def, id]);

  return def ? <FormBody key={id} def={def} submitLabel={submitLabel} look={look} className={className} /> : null;
}

type Values = Record<string, string | boolean>;
type Status = 'idle' | 'sending' | 'sent';

const SEND_FAILED = 'The message could not be sent. Check your connection and try again.';

function FormBody({ def, submitLabel, look, className }: { def: SiteFormDef; submitLabel: string; look: FormLook; className?: string }) {
  const baseId = useId();
  const reduced = useReducedMotion();
  const formRef = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState<Values>(() => Object.fromEntries(def.fields.map((f) => [f.key, f.type === 'checkbox' ? false : ''])));
  const [trap, setTrap] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [successText, setSuccessText] = useState(def.success);

  const set = (field: SiteFormField, value: string | boolean) => {
    setValues((now) => ({ ...now, [field.key]: value }));
    if (errors[field.key]) setErrors((now) => withoutKey(now, field.key));
  };

  const focusFirstError = (found: Record<string, string>) => {
    const first = def.fields.find((f) => found[f.key]);
    if (first) formRef.current?.querySelector<HTMLElement>(`[name="${first.key}"]`)?.focus();
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (status === 'sending') return;
    setFailure('');

    const found: Record<string, string> = {};
    for (const field of def.fields) {
      const problem = fieldError(field, values[field.key]);
      if (problem) found[field.key] = problem;
    }
    setErrors(found);
    if (Object.keys(found).length) {
      focusFirstError(found);
      return;
    }

    setStatus('sending');
    try {
      const response = await fetch(`/api/forms/${encodeURIComponent(def.key)}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...values, [HONEYPOT]: trap }),
      });
      const reply = (await response.json().catch(() => ({}))) as { ok?: boolean; message?: string; fields?: Record<string, string> };
      if (response.ok && reply.ok !== false) {
        if (reply.message) setSuccessText(reply.message);
        setStatus('sent');
        return;
      }
      setStatus('idle');
      setFailure(reply.message || SEND_FAILED);
      if (reply.fields) {
        setErrors(reply.fields);
        focusFirstError(reply.fields);
      }
    } catch {
      setStatus('idle');
      setFailure(SEND_FAILED);
    }
  };

  const enter = reduced ? { duration: 0 } : { duration: feel.duration, ease: EASE };

  return (
    <AnimatePresence mode="wait" initial={false}>
      {status === 'sent' ? (
        <motion.div key="sent" role="status" initial={{ opacity: 0, y: reduced ? 0 : 12 }} animate={{ opacity: 1, y: 0 }} transition={enter} className={cn('flex items-start gap-3 text-lede', className)}>
          <CircleCheck aria-hidden="true" className="mt-[0.2em] size-[1.1em] shrink-0 text-accent" />
          <p>{successText || 'Your message has been sent.'}</p>
        </motion.div>
      ) : (
        <motion.form
          key="form"
          ref={formRef}
          noValidate
          aria-label={def.title}
          onSubmit={submit}
          exit={{ opacity: 0 }}
          transition={reduced ? { duration: 0 } : { duration: 0.2 }}
          className={cn('relative grid', look === 'boxed' && 'gap-x-6 gap-y-5 sm:grid-cols-2', look === 'underline' && 'gap-x-10 gap-y-7 sm:grid-cols-2', look === 'ledger' && 'gap-0 border-t border-rule', look === 'single' && 'max-w-xl gap-y-6', className)}
        >
          {def.fields.map((field) => (
            <Field key={field.key} field={field} look={look} id={`${baseId}-${field.key}`} value={values[field.key]} error={errors[field.key]} onChange={(v) => set(field, v)} />
          ))}

          {/* Off-screen and out of the tab order: only a bot fills this in. */}
          <div aria-hidden="true" className="absolute -left-[9999px] top-0 h-px w-px overflow-hidden">
            <label htmlFor={`${baseId}-${HONEYPOT}`}>Company website</label>
            <input id={`${baseId}-${HONEYPOT}`} type="text" name={HONEYPOT} tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} />
          </div>

          <div className={cn('flex flex-col gap-4 sm:col-span-2', look === 'single' ? 'items-stretch' : 'items-start', look === 'ledger' && 'items-end pt-6')}>
            {failure && (
              <p role="alert" className="flex items-start gap-2 font-medium">
                <CircleAlert aria-hidden="true" className="mt-[0.15em] size-[1.1em] shrink-0 text-accent" />
                {failure}
              </p>
            )}
            <Button type="submit" size={look === 'underline' ? 'md' : 'lg'} className={cn(look === 'single' && 'w-full justify-center')} disabled={status === 'sending'} aria-busy={status === 'sending'}>
              {status === 'sending' ? 'Sending…' : submitLabel}
            </Button>
          </div>
        </motion.form>
      )}
    </AnimatePresence>
  );
}

function withoutKey(from: Record<string, string>, key: string) {
  const next = { ...from };
  delete next[key];
  return next;
}

const INPUT =
  'block min-h-12 w-full min-w-0 rounded-site border border-rule bg-transparent px-4 py-2.5 text-base text-ink transition-colors duration-200 placeholder:text-muted hover:border-muted focus-visible:border-accent aria-invalid:border-accent';
/** A field drawn as one rule under the words (underline, ledger). */
const LINE =
  'block min-h-11 w-full min-w-0 rounded-none border-0 border-b border-rule bg-transparent px-0 py-2 text-base text-ink transition-colors duration-200 placeholder:text-muted hover:border-muted focus-visible:border-accent focus-visible:outline-none aria-invalid:border-accent';
const inputFor = (look: FormLook) => (look === 'underline' || look === 'ledger' ? LINE : look === 'single' ? cn(INPUT, 'min-h-14 text-lg') : INPUT);

function autoCompleteFor(field: SiteFormField): string | undefined {
  if (field.type === 'email') return 'email';
  if (field.type === 'phone') return 'tel';
  return /name$/i.test(field.key) ? 'name' : undefined;
}

interface FieldProps {
  field: SiteFormField;
  look: FormLook;
  id: string;
  value: string | boolean;
  error?: string;
  onChange: (value: string | boolean) => void;
}

function Field({ field, look, id, value, error, onChange }: FieldProps) {
  const INPUT = inputFor(look);
  const described = error ? `${id}-error` : undefined;
  const common = {
    id,
    name: field.key,
    required: field.required,
    'aria-required': field.required,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': described,
  };
  const wide = field.type === 'longText' || field.type === 'checkbox';

  const message = error && (
    <p id={described} className="mt-2 flex items-start gap-1.5 text-sm font-medium">
      <CircleAlert aria-hidden="true" className="mt-[0.15em] size-[1.1em] shrink-0 text-accent" />
      {error}
    </p>
  );

  if (field.type === 'checkbox') {
    return (
      <div className="sm:col-span-2">
        <label htmlFor={id} className="flex cursor-pointer items-start gap-3">
          <input {...common} type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} className="mt-[0.2em] size-5 shrink-0 accent-[var(--accent)]" />
          <span>{field.label}</span>
        </label>
        {message}
      </div>
    );
  }

  const label =
    look === 'boxed' ? (
      <label htmlFor={id} className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 text-sm font-medium">
        {field.label}
        {!field.required && <span className="font-normal text-muted">Optional</span>}
      </label>
    ) : look === 'ledger' ? (
      <label htmlFor={id} className="flex flex-col pt-3 text-sm font-medium sm:pt-4">
        {field.label}
        {!field.required && <span className="text-xs font-normal text-muted">if you like</span>}
      </label>
    ) : (
      <label htmlFor={id} className={cn('block', look === 'single' ? 'mb-2 text-base font-medium' : 'mb-1 text-sm text-muted')}>
        {field.label}
        {!field.required && <span className="font-normal text-muted"> (optional)</span>}
      </label>
    );

  return (
    <div className={cn('min-w-0', wide && 'sm:col-span-2', look === 'ledger' && 'grid gap-x-8 border-b border-rule pb-3 sm:col-span-2 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)]')}>
      {label}
      {field.type === 'longText' ? (
        <textarea {...common} rows={5} value={String(value)} onChange={(e) => onChange(e.target.value)} className={cn(INPUT, 'resize-y')} />
      ) : field.type === 'select' ? (
        <div className="relative">
          <select {...common} value={String(value)} onChange={(e) => onChange(e.target.value)} className={cn(INPUT, 'cursor-pointer appearance-none pr-10')}>
            <option value="">Choose one</option>
            {field.options?.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
          <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 size-5 -translate-y-1/2 text-muted" />
        </div>
      ) : (
        <input
          {...common}
          type={field.type === 'email' ? 'email' : field.type === 'phone' ? 'tel' : field.type === 'date' ? 'date' : field.type === 'number' ? 'number' : 'text'}
          inputMode={field.type === 'number' ? 'decimal' : undefined}
          step={field.type === 'number' ? 'any' : undefined}
          autoComplete={autoCompleteFor(field)}
          value={String(value)}
          onChange={(e) => onChange(e.target.value)}
          className={INPUT}
        />
      )}
      {message}
    </div>
  );
}
