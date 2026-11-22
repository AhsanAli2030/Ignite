'use client';

import * as React from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertCircle, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { api, errorMessage, fieldErrors } from './api';
import { controlFromField, FieldInput, initialValue, missingRequired, sendValue, type Control } from './inputs';
import type { EntitySpec } from './types';
import { useRoles } from './ui';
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

export function EntityForm({
  entity,
  record,
  fields,
  studio,
  onSaved,
  onCancel,
  submitLabel,
  given,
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
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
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
  return (
    <form onSubmit={submit} className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {placed.map(({ c, k }) => (
          <div key={c.name} data-studio={fields && studio ? `${studio}/fields/${k}` : undefined} className={c.type === 'text' || c.type === 'boolean' || wide(c) ? 'sm:col-span-2' : undefined}>
            <FieldInput c={record ? { ...c, recordId: record.id } : c} record={record} error={errors[c.name]} value={values[c.name]} onChange={(v) => setValues((s) => ({ ...s, [c.name]: v }))} />
          </div>
        ))}
      </div>
      <Problem text={problem} />
      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
        )}
        <Button type="submit" disabled={busy}>
          {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {submitLabel ?? (record ? t('form.saveChanges') : t('form.create', { entity: entity.label }))}
        </Button>
      </div>
    </form>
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
