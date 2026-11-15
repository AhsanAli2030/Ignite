'use client';

import * as React from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2, MoreHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { api, errorMessage } from './api';
import { interpolate } from './format';
import { ActionDialog } from './forms';
import { controlFromInput, type Control } from './inputs';
import { SPEC, workflowOf } from './spec';
import type { ProcedureSpec, TransitionSpec } from './types';
import { t } from './text';

export interface UiAction {
  kind: 'transition' | 'procedure';
  name: string;
  label: string;
  entity?: string;
  kebab?: string;
  controls: Control[];
  note?: { mode: 'optional' | 'required'; label?: string; message?: string };
  confirm?: string;
  danger?: boolean;
  successToast?: string;
  enabled: boolean;
  reason?: string;
}

export function fromTransition(entity: string, t: TransitionSpec): UiAction {
  return {
    kind: 'transition',
    name: t.action,
    label: t.label,
    entity,
    controls: t.input.map(controlFromInput),
    note: t.note === 'none' ? undefined : { mode: t.note, label: t.noteLabel, message: t.noteMessage },
    confirm: t.confirm,
    danger: t.danger,
    successToast: t.successToast,
    enabled: true,
  };
}

export function fromProcedure(p: ProcedureSpec): UiAction {
  return {
    kind: 'procedure',
    name: p.name,
    label: p.label,
    entity: p.entity,
    kebab: p.kebab,
    controls: p.input.map(controlFromInput),
    confirm: p.confirm,
    danger: p.danger,
    successToast: p.successToast,
    enabled: true,
  };
}

/** Legal actions for a row in a list, computed client-side from its state and the user's roles. */
export function rowActions(entityName: string, row: any, roles: string[], opts: { transitions?: true | string[]; procedures?: string[] } | undefined): UiAction[] {
  if (!opts || !row) return [];
  const out: UiAction[] = [];
  // D15: every machine on the entity, each judged by the column it moves
  const machines = Object.values(SPEC.workflows).filter((w) => w.entity === entityName);
  if (machines.length && opts.transitions) {
    for (const wf of machines) for (const t of wf.transitions) {
      if (!t.http || !t.from.includes(row[wf.field ?? 'state']) || !roles.some((r) => t.roles.includes(r))) continue;
      if (Array.isArray(opts.transitions) && !opts.transitions.includes(t.action)) continue;
      out.push(fromTransition(entityName, t));
    }
  }
  for (const name of opts.procedures ?? []) {
    const p = SPEC.procedures[name];
    if (!p || !roles.some((r) => p.roles.includes(r))) continue;
    if (p.when && !p.when.includes(row.state)) continue;
    out.push(fromProcedure(p));
  }
  return out;
}

function needsDialog(a: UiAction): boolean {
  return a.controls.length > 0 || a.note?.mode === 'required' || !!a.confirm || !!a.danger;
}

/** Runs actions: opens a dialog when input is needed, otherwise executes directly. */
export function useActionRunner(onDone?: (a: UiAction, result: any) => void) {
  const qc = useQueryClient();
  const [pending, setPending] = React.useState<{ action: UiAction; row: any; preset?: Record<string, unknown> } | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);

  const execute = React.useCallback(
    async (a: UiAction, row: any, values: Record<string, any>, note: string | null) => {
      let result: any;
      if (a.kind === 'transition') {
        result = await api.transition(a.entity!, row.id, a.name, { note, input: values });
      } else if (a.entity) {
        result = await api.runRow(a.entity, row.id, a.kebab!, values);
      } else {
        result = await api.runCollection(a.kebab!, values);
      }
      await qc.invalidateQueries();
      if (result && result.approved === false) {
        toast.error(result.message ?? t('common.declined'));
        return result;
      }
      toast.success(a.successToast ?? (result?.message && a.kind === 'procedure' ? result.message : t('action.done', { action: a.label })));
      onDone?.(a, result);
      return result;
    },
    [qc, onDone],
  );

  // `preset`: inputs the caller already has (a picked slot's start, a seat): the dialog asks only for the rest
  const run = React.useCallback(
    async (a: UiAction, row: any, preset?: Record<string, unknown>) => {
      const asked = preset ? { ...a, controls: a.controls.filter((c) => !(c.name in preset)) } : a;
      if (needsDialog(asked)) {
        setPending({ action: asked, row, preset });
        return;
      }
      setBusy(`${a.kind}:${a.name}:${row?.id ?? ''}`);
      try {
        await execute(a, row, preset ?? {}, null);
      } catch (err) {
        toast.error(errorMessage(err));
      } finally {
        setBusy(null);
      }
    },
    [execute],
  );

  const element = pending ? (
    <ActionDialog
      open={!!pending}
      onOpenChange={(o) => !o && setPending(null)}
      title={pending.action.label}
      description={pending.action.confirm ? interpolate(pending.action.confirm, {}, pending.row) : undefined}
      danger={pending.action.danger}
      controls={pending.action.controls}
      note={pending.action.note}
      record={pending.row}
      submitLabel={pending.action.label}
      onSubmit={(values, note) => execute(pending.action, pending.row, { ...pending.preset, ...values }, note)}
    />
  ) : null;

  return { run, element, busy };
}

/** A compact menu of row actions (tables). */
export function RowActionsMenu({ actions, row, runner }: { actions: UiAction[]; row: any; runner: ReturnType<typeof useActionRunner> }) {
  if (!actions.length) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={(e) => e.stopPropagation()} aria-label={t('action.menu')}>
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuLabel>{t('action.menu')}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {actions.map((a) => (
          <DropdownMenuItem key={`${a.kind}:${a.name}`} className={cn(a.danger && 'text-danger')} onSelect={() => runner.run(a, row)}>
            {a.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Inline buttons (queues, record panels). */
export function ActionButtons({ actions, row, runner, size = 'sm', className }: { actions: UiAction[]; row: any; runner: ReturnType<typeof useActionRunner>; size?: 'sm' | 'default'; className?: string }) {
  return (
    <div className={cn('flex flex-wrap gap-2', className)}>
      {actions.map((a, i) => {
        const key = `${a.kind}:${a.name}:${row?.id ?? ''}`;
        return (
          <Button
            key={key}
            size={size}
            variant={a.danger ? 'outline' : i === 0 ? 'default' : 'secondary'}
            className={cn('rounded-lg', a.danger && 'border-danger/40 text-danger hover:bg-danger-soft hover:text-danger')}
            disabled={!a.enabled || runner.busy === key}
            title={a.reason}
            onClick={(e) => {
              e.stopPropagation();
              runner.run(a, row);
            }}
          >
            {runner.busy === key && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
            {a.label}
          </Button>
        );
      })}
    </div>
  );
}

/** Server-authoritative actions for one record (GET /:id/actions) — enabled state + reasons. */
export function useRecordActions(entityName: string, record: any, filter?: { procedures?: string[]; exclude?: string[] }) {
  const q = useQuery({
    queryKey: ['available', entityName, record?.id],
    queryFn: () => api.available(entityName, record.id),
    enabled: !!record?.id,
  });
  // D15: a record may move in several machines (its state, its payment state): look in each
  const machines = [workflowOf(entityName), ...Object.values(SPEC.workflows).filter((w) => w.entity === entityName)].filter((w): w is NonNullable<typeof w> => !!w);
  const actions: UiAction[] = [];
  for (const a of q.data ?? []) {
    if (filter?.exclude?.includes(a.name)) continue;
    if (a.kind === 'transition') {
      const t = machines.map((w) => w.transitions.find((x) => x.action === a.name)).find(Boolean);
      if (t) actions.push({ ...fromTransition(entityName, t), enabled: a.enabled, reason: a.reason });
    } else {
      if (filter?.procedures && !filter.procedures.includes(a.name)) continue;
      const p = SPEC.procedures[a.name];
      if (p) actions.push({ ...fromProcedure(p), enabled: a.enabled, reason: a.reason });
    }
  }
  return { query: q, actions };
}
