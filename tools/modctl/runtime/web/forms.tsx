'use client';

import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertCircle, Check, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { api, errorMessage, fieldErrors } from './api';
import { controlFromField, FieldInput, initialValue, missingRequired, sendValue, type Control } from './inputs';
import type { EntitySpec } from './types';
import { useRoles } from './ui';
import { cn } from '@/lib/utils';
import { house } from './spec';
import { t } from './text';

function Problem({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <div className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      <span>{text}</span>
    </div>
  );
}

/** A control that wants the form's whole width: rich text, markdown, an address, a point, JSON, files, many choices. */
const wide = (c: Control) => {
  const f = c.field;
  return !!f && (f.type === 'json' || f.type === 'geo' || f.type === 'list' || f.type === 'file' || f.kind === 'richtext' || f.kind === 'markdown' || (f.type === 'relation' && !!f.many));
};

/** The form fields of an entity, as controls (relations post their FK), each with its place (`k`) in the list it came from. */
function controlsAt(entity: EntitySpec, fields?: string[], roles: readonly string[] = []): { c: Control; k: number }[] {
  // A scoped role's owner ("my" customer, "my" patient) is stamped by the API — never asked for.
  const mine = new Set(roles.map((r) => entity.owner[r]).filter(Boolean));
  return (fields ?? entity.form).flatMap((n, k) => (!mine.has(n) && entity.fields[n] ? [{ c: controlFromField(entity, entity.fields[n]), k }] : []));
}

/** The form fields of an entity, as controls (relations post their FK). */
export const entityControls = (entity: EntitySpec, fields?: string[], roles: readonly string[] = []): Control[] => controlsAt(entity, fields, roles).map((x) => x.c);

/**
 * How a record's form is laid out. Each is a different structure, not a different colour, so two apps drawing different
 * layouts don't share a form: `columns` two columns in a card (the default), `single` one column, `sections` the fields
 * grouped under headings beside them, `inline` labels beside the fields, row by row, `aside` the form beside a checklist
 * of what is filled, `steps` one group at a time with a progress line.
 */
export type FormLayout = 'columns' | 'single' | 'sections' | 'inline' | 'aside' | 'steps';
export const FORM_LAYOUTS: readonly FormLayout[] = ['columns', 'single', 'sections', 'inline', 'aside', 'steps'];

type Group = 'details' | 'links' | 'when' | 'amounts' | 'more';
const GROUP_ORDER: Group[] = ['details', 'links', 'when', 'amounts', 'more'];
/** Which heading a field sits under when a form is grouped (`sections`, `steps`). */
function groupOf(c: Control): Group {
  if (wide(c) || c.type === 'text' || c.type === 'boolean') return 'more';
  if (c.type === 'ref') return 'links';
  if (c.type === 'date' || c.type === 'datetime' || (c.type as string) === 'time') return 'when';
  if (c.type === 'money' || c.type === 'int' || (c.type as string) === 'decimal' || (c.type as string) === 'float') return 'amounts';
  return 'details';
}
/** The fields in their groups, in a fixed order; small groups are merged so no heading stands over a single field when avoidable. */
export function groupControls<T extends { c: Control }>(placed: T[]): { group: Group; items: T[] }[] {
  const by = new Map<Group, T[]>();
  for (const x of placed) by.set(groupOf(x.c), [...(by.get(groupOf(x.c)) ?? []), x]);
  const out = GROUP_ORDER.filter((g) => by.has(g)).map((g) => ({ group: g, items: by.get(g)! }));
  // a lone field joins the group before it (or after it, for the first)
  for (let i = out.length - 1; i >= 0 && out.length > 1; i--) {
    if (out[i].items.length > 1) continue;
    const into = i > 0 ? out[i - 1] : out[i + 1];
    into.items = i > 0 ? [...into.items, ...out[i].items] : [...out[i].items, ...into.items];
    out.splice(i, 1);
  }
  return out;
}
const groupWord = (g: Group) => t(({ details: 'form.group.details', links: 'form.group.links', when: 'form.group.when', amounts: 'form.group.amounts', more: 'form.group.more' } as const)[g]);
const filled = (c: Control, v: unknown) => (c.type === 'boolean' ? true : Array.isArray(v) ? v.length > 0 : v !== undefined && v !== null && v !== '');

export function EntityForm({
  entity,
  record,
  fields,
  studio,
  onSaved,
  onCancel,
  submitLabel,
  given,
  layout = 'columns',
}: {
  entity: EntitySpec;
  record?: any;
  fields?: string[];
  /** Where the block's `fields` list lives in the manifest: each field is marked `<studio>/fields/<k>`. */
  studio?: string;
  onSaved?: (row: any) => void;
  onCancel?: () => void;
  submitLabel?: string;
  /** What the page already knows, by field (its query string): what someone chose on the way here isn't asked for twice. */
  given?: Record<string, string>;
  layout?: FormLayout;
}) {
  const qc = useQueryClient();
  const roles = useRoles();
  const placed = React.useMemo(() => controlsAt(entity, fields, roles), [entity, fields, roles]);
  const controls = React.useMemo(() => placed.map((x) => x.c), [placed]);
  const [values, setValues] = React.useState<Record<string, any>>(() =>
    Object.fromEntries(controls.map((c) => [c.name, record ? (record[c.name] ?? null) : (given?.[c.name] ?? given?.[c.name.replace(/Id$/, '')] ?? initialValue(c))])),
  );
  const [problem, setProblem] = React.useState<string>();
  // V3: what the server said about each field, shown beside it
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const groups = React.useMemo(() => groupControls(placed), [placed]);
  // `steps` with one group is a plain form; so are `sections`
  const shape: FormLayout = (layout === 'steps' || layout === 'sections') && groups.length < 2 ? 'single' : layout;
  const [at, setAt] = React.useState(0);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (shape === 'steps' && at < groups.length - 1) {
      const here = missingRequired(groups[at].items.map((x) => x.c), values);
      if (here) return setProblem(here);
      setProblem(undefined);
      return setAt(at + 1);
    }
    const missing = missingRequired(controls, values);
    if (missing) return setProblem(missing);
    setBusy(true);
    setProblem(undefined);
    setErrors({});
    try {
      const body: Record<string, any> = {};
      for (const c of controls) if (values[c.name] !== undefined) body[c.name] = sendValue(c, values[c.name]);
      // L9: a versioned record is saved only over the version this form was opened on (else 409, someone changed it)
      if (record && entity.version && record.updatedAt) body._ifUnchangedSince = record.updatedAt;
      const row = record ? await api.update(entity.name, record.id, body) : await api.create(entity.name, body);
      toast.success(record ? t('record.saved', { entity: entity.label }) : t('record.created', { entity: entity.label }));
      await qc.invalidateQueries();
      onSaved?.(row);
    } catch (err) {
      const byField = fieldErrors(err);
      const shown = controls.some((c) => byField[c.name]);
      setErrors(byField);
      // the form's own line only for what no field shows
      setProblem(shown ? t('form.fixFields') : errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const one = ({ c, k }: { c: Control; k: number }, cls?: string) => (
    <div key={c.name} data-studio={fields && studio ? `${studio}/fields/${k}` : undefined} className={cls}>
      <FieldInput c={record ? { ...c, recordId: record.id } : c} record={record} error={errors[c.name]} value={values[c.name]} beside={shape === 'inline'} onChange={(v) => setValues((s) => ({ ...s, [c.name]: v }))} />
    </div>
  );
  const spanned = (c: Control) => (c.type === 'text' || c.type === 'boolean' || wide(c) ? 'sm:col-span-2' : undefined);
  const last = shape !== 'steps' || at === groups.length - 1;
  const finish = submitLabel ?? (record ? t('form.saveChanges') : t('form.create', { entity: entity.label }));
  // where this app puts a form's buttons (design.house.formActions): at the end of the row (the kit's own), at the
  // start with the main one first, one full-width button with the others under it, Cancel and Save at opposite ends,
  // or a bar that stays at the foot of the screen while the form scrolls
  const actions = house().formActions ?? 'end';
  const buttons = (
    <div
      data-form-actions={actions}
      className={cn(
        'flex gap-2',
        shape === 'inline' && 'pt-2',
        actions === 'end' && 'justify-end',
        actions === 'start' && 'flex-row-reverse justify-end',
        actions === 'full' && 'flex-col-reverse',
        actions === 'split' && 'justify-between',
        actions === 'bar' && 'sticky bottom-[var(--frame-bottom,0px)] z-10 -mx-4 justify-end border-t border-border bg-background/95 px-4 py-3 backdrop-blur',
      )}
    >
      {onCancel && (
        <Button type="button" variant={actions === 'full' ? 'ghost' : 'outline'} onClick={onCancel}>
          {t('common.cancel')}
        </Button>
      )}
      {shape === 'steps' && at > 0 && (
        <Button type="button" variant="outline" onClick={() => { setProblem(undefined); setAt(at - 1); }}>
          {t('common.back')}
        </Button>
      )}
      <Button type="submit" disabled={busy} size={actions === 'full' ? 'lg' : undefined} className={cn(actions === 'split' && 'ms-auto')}>
        {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        {last ? finish : t('common.continue')}
      </Button>
    </div>
  );
  let body: React.ReactNode;
  if (shape === 'single') body = <div className="grid gap-5">{placed.map((x) => one(x))}</div>;
  else if (shape === 'inline') body = <div className="grid divide-y divide-border/70">{placed.map((x) => one(x, 'py-4 first:pt-0'))}</div>;
  else if (shape === 'sections')
    body = (
      <div className="grid gap-0">
        {groups.map(({ group, items }, i) => (
          <section key={group} className={cn('grid gap-4 py-6 md:grid-cols-[minmax(0,13rem)_minmax(0,1fr)] md:gap-10', i > 0 && 'border-t border-border/70', i === 0 && 'pt-0')}>
            <h3 className="text-sm font-semibold text-foreground">{groupWord(group)}</h3>
            <div className="grid gap-4 sm:grid-cols-2">{items.map((x) => one(x, spanned(x.c)))}</div>
          </section>
        ))}
      </div>
    );
  else if (shape === 'steps')
    body = (
      <div className="grid gap-5">
        <div className="grid gap-2">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="font-semibold text-foreground">{groupWord(groups[at].group)}</span>
            <span className="text-muted-foreground">{t('form.step', { n: at + 1, total: groups.length })}</span>
          </div>
          <div className="flex gap-1.5" aria-hidden>
            {groups.map((g, i) => (
              <span key={g.group} className={cn('h-1 flex-1 rounded-full', i <= at ? 'bg-primary' : 'bg-muted')} />
            ))}
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">{groups[at].items.map((x) => one(x, spanned(x.c)))}</div>
      </div>
    );
  else body = <div className="grid gap-4 sm:grid-cols-2">{placed.map((x) => one(x, spanned(x.c)))}</div>;
  const form = (
    <form onSubmit={submit} className={shape === 'sections' ? 'grid gap-2' : 'grid gap-4'} data-form-layout={shape}>
      {body}
      <Problem text={problem} />
      {buttons}
    </form>
  );
  if (shape !== 'aside') return form;
  const done = controls.filter((c) => filled(c, values[c.name])).length;
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0">{form}</div>
      <aside className="grid gap-3 rounded-xl border border-border/70 bg-muted/40 p-4 lg:sticky lg:top-6">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-sm font-semibold text-foreground">{t('form.checklist')}</p>
          <p className="text-xs text-muted-foreground">{t('form.filled', { n: done, total: controls.length })}</p>
        </div>
        <ul className="grid gap-2 text-sm">
          {controls.map((c) => (
            <li key={c.name} className="flex items-center gap-2">
              <span className={cn('grid size-4 shrink-0 place-items-center rounded-full border', filled(c, values[c.name]) ? 'border-primary bg-primary text-primary-foreground' : 'border-border')}>
                {filled(c, values[c.name]) ? <Check className="size-3" aria-hidden /> : null}
              </span>
              <span className={filled(c, values[c.name]) ? 'text-foreground' : 'text-muted-foreground'}>
                {c.label}
                {c.required && !filled(c, values[c.name]) ? <span className="text-danger"> *</span> : null}
              </span>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}

export function EntityFormDialog({
  entity,
  open,
  onOpenChange,
  record,
  onSaved,
}: {
  entity: EntitySpec;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  record?: any;
  onSaved?: (row: any) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{record ? t('record.edit', { entity: entity.label }) : t('record.new', { entity: entity.label })}</DialogTitle>
          <DialogDescription>{record ? t('form.editHint') : t('form.createHint')}</DialogDescription>
        </DialogHeader>
        {open && (
          <EntityForm
            entity={entity}
            record={record}
            onCancel={() => onOpenChange(false)}
            onSaved={(row) => {
              onOpenChange(false);
              onSaved?.(row);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

export interface ActionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  danger?: boolean;
  controls: Control[];
  note?: { mode: 'optional' | 'required'; label?: string; message?: string };
  record?: any;
  submitLabel: string;
  onSubmit: (values: Record<string, any>, note: string | null) => Promise<{ ok?: boolean; approved?: boolean; message?: string } | void>;
}

/** A dialog that collects a transition's note/inputs or a procedure's inputs, then runs it. */
export function ActionDialog({ open, onOpenChange, title, description, danger, controls, note, record, submitLabel, onSubmit }: ActionDialogProps) {
  const [values, setValues] = React.useState<Record<string, any>>({});
  const [noteText, setNoteText] = React.useState('');
  const [problem, setProblem] = React.useState<string>();
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (open) {
      setValues(Object.fromEntries(controls.map((c) => [c.name, initialValue(c as Control & { default?: unknown })])));
      setNoteText('');
      setProblem(undefined);
    }
  }, [open, controls]);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const missing = missingRequired(controls, values);
    if (missing) return setProblem(missing);
    if (note?.mode === 'required' && !noteText.trim()) return setProblem(note.message ?? t('action.noteRequired'));
    setBusy(true);
    setProblem(undefined);
    try {
      const res = await onSubmit(values, noteText.trim() || null);
      if (res && res.approved === false) {
        setProblem(res.message ?? t('common.declined'));
        if (controls.some((c) => c.type === 'card')) setValues((s) => ({ ...s, card: { ...(s.card ?? {}), cvc: '' } }));
        return;
      }
      onOpenChange(false);
    } catch (err) {
      setProblem(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4">
          {controls.map((c) => (
            <FieldInput key={c.name} c={c} value={values[c.name]} record={record} onChange={(v) => setValues((s) => ({ ...s, [c.name]: v }))} />
          ))}
          {note && (
            <div className="grid gap-1.5">
              <Label htmlFor="action-note">
                {note.label ?? t('action.note')}
                {note.mode === 'required' && <span className="text-danger"> *</span>}
              </Label>
              <Textarea id="action-note" value={noteText} onChange={(e) => setNoteText(e.target.value)} rows={3} placeholder={note.message ?? (note.mode === 'optional' ? t('common.optional') : '')} />
            </div>
          )}
          <Problem text={problem} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t('common.close')}
            </Button>
            <Button type="submit" variant={danger ? 'destructive' : 'default'} disabled={busy}>
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
