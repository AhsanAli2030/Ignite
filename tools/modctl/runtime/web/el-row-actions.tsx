'use client';

/**
 * Kit element `rowActions`: what can be done to one record, where the record is shown (a table row, a card, a list
 * item). The server says which moves and actions are open to the reader right now, asked when the menu opens (a list
 * of a hundred rows asks nothing until one is opened); a closed one shows why. Edit opens the record's form; Delete asks
 * first (to the trash, when the entity keeps one). `menu` is a ⋯ button; `inline` shows the first actions as small
 * buttons and the rest behind ⋯.
 */
import * as React from 'react';
import { recordLabel } from './format';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Loader2, Lock, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { fromProcedure, fromTransition, useActionRunner, type UiAction } from './actions';
import { api, errorMessage } from './api';
import { part, type ElBase } from './el-kit';
import { EntityFormDialog } from './forms';
import { hasAny, SPEC, workflowOf } from './spec';
import { t } from './text';
import { useRoles } from './ui';

export interface RowActionsProps extends ElBase {
  /** the record's entity (the compiler fills it in from the record) */
  entity: string;
  record?: { id?: unknown } | null;
  /** Edit (the record's form) among the actions */
  edit?: boolean;
  /** Delete among the actions, asked first */
  delete?: boolean;
  /** how many actions `inline` shows as buttons (default 2) */
  shown?: number;
}

/** The record's open moves and actions, asked of the server only once `on`. */
function useOpenActions(entity: string, id: string | undefined, on: boolean) {
  const machines = [workflowOf(entity), ...Object.values(SPEC.workflows).filter((w) => w.entity === entity)].filter((w): w is NonNullable<typeof w> => !!w);
  // the server answers "what is open now" only for a record with moves or actions of its own; asking for any other
  // record was a 404 on every menu (QA 2026-11-29: parts, reviews, reactions in three apps)
  const asks = machines.length > 0 || Object.values(SPEC.procedures).some((p) => p.entity === entity);
  const q = useQuery({ queryKey: ['available', entity, id], queryFn: () => api.available(entity, id!), enabled: !!id && on && asks, staleTime: 15_000 });
  const actions: UiAction[] = [];
  for (const a of q.data ?? []) {
    if (a.kind === 'transition') {
      const tr = machines.map((w) => w.transitions.find((x) => x.action === a.name)).find(Boolean);
      if (tr) actions.push({ ...fromTransition(entity, tr), enabled: a.enabled, reason: a.reason });
    } else {
      const p = SPEC.procedures[a.name];
      if (p) actions.push({ ...fromProcedure(p), enabled: a.enabled, reason: a.reason });
    }
  }
  return { loading: q.isLoading && on, actions };
}

export function ElRowActions({ variant = 'menu', studio, parts, className, entity, record, edit, delete: canRemove, shown = 2 }: RowActionsProps) {
  const id = record?.id ? String(record.id) : undefined;
  const spec = SPEC.entities[entity];
  const roles = useRoles();
  const qc = useQueryClient();
  const inline = variant === 'inline';
  const [open, setOpen] = React.useState(false);
  const [editing, setEditing] = React.useState(false);
  const [asking, setAsking] = React.useState(false);
  const [removing, setRemoving] = React.useState(false);
  // inline buttons are on show, so they are asked for at once; a menu waits until it opens
  const { loading, actions } = useOpenActions(entity, id, open || inline);
  const runner = useActionRunner();
  if (!id || !spec) return null;
  const mayEdit = !!edit && hasAny(roles, spec.access.update);
  const mayRemove = !!canRemove && hasAny(roles, spec.access.delete);
  // the record's own name as the app shows it (a date reads as a date, not "2026-12-01T19:00:00.000Z")
  const label = recordLabel(record, spec.labelFields) || spec.label;
  const remove = async () => {
    setRemoving(true);
    try {
      await api.remove(entity, id);
      toast.success(spec.trash ? t('console.trashed', { thing: spec.label }) : t('record.deleted', { entity: spec.label }));
      await qc.invalidateQueries({ queryKey: ['view'] });
      await qc.invalidateQueries({ queryKey: ['load'] });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setRemoving(false);
      setAsking(false);
    }
  };
  const buttons = inline ? actions.filter((a) => a.enabled).slice(0, shown) : [];
  const rest = actions.filter((a) => !buttons.includes(a));
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  const item = (a: UiAction) => (
    <DropdownMenuItem key={`${a.kind}:${a.name}`} disabled={!a.enabled} className={cn('gap-2', a.danger && 'text-danger focus:text-danger')} onSelect={() => runner.run(a, record)}>
      {!a.enabled && <Lock className="h-3.5 w-3.5" aria-hidden />}
      <span className="grid">
        <span>{a.label}</span>
        {!a.enabled && a.reason && <span className="text-xs text-muted-foreground">{a.reason}</span>}
      </span>
    </DropdownMenuItem>
  );
  const anything = rest.length > 0 || mayEdit || mayRemove || loading || !open;
  return (
    // a row that opens its record never opens it when its actions are used
    <div onClick={stop} onKeyDown={stop} {...part('rowActions', 'root', parts, cn('relative z-10 inline-flex items-center gap-1', className))} data-studio={studio}>
      {buttons.map((a) => {
        const key = `${a.kind}:${a.name}:${id}`;
        return (
          <button
            key={key}
            type="button"
            disabled={runner.busy === key}
            onClick={() => runner.run(a, record)}
            {...part('rowActions', 'button', parts, cn('inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60', a.danger ? 'border-danger/40 text-danger' : 'border-input bg-background'))}
          >
            {runner.busy === key && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}
            {a.label}
          </button>
        );
      })}
      {anything && (
        <DropdownMenu open={open} onOpenChange={setOpen}>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label={t('el.rowActions.for', { what: label })}
              {...part('rowActions', 'trigger', parts, 'flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted data-[state=open]:text-foreground')}
            >
              <MoreHorizontal className="h-4 w-4" aria-hidden />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" {...part('rowActions', 'menu', parts, 'min-w-[12rem]')}>
            <DropdownMenuLabel className="max-w-[16rem] truncate text-xs font-medium text-muted-foreground">{label}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {loading ? (
              <div className="flex items-center gap-2 px-2 py-1.5 text-sm text-muted-foreground" role="status">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> {t('common.loading')}
              </div>
            ) : (
              rest.map(item)
            )}
            {!loading && rest.length === 0 && !mayEdit && !mayRemove && <div className="px-2 py-1.5 text-sm text-muted-foreground">{t('el.rowActions.none')}</div>}
            {(mayEdit || mayRemove) && rest.length > 0 && <DropdownMenuSeparator />}
            {mayEdit && (
              <DropdownMenuItem className="gap-2" onSelect={() => setEditing(true)}>
                <Pencil className="h-3.5 w-3.5" aria-hidden /> {t('common.edit')}
              </DropdownMenuItem>
            )}
            {mayRemove && (
              <DropdownMenuItem className="gap-2 text-danger focus:text-danger" onSelect={() => setAsking(true)}>
                <Trash2 className="h-3.5 w-3.5" aria-hidden /> {t('el.rowActions.delete')}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {runner.element}
      {mayEdit && <EntityFormDialog entity={spec} open={editing} onOpenChange={setEditing} record={record} onSaved={() => void qc.invalidateQueries({ queryKey: ['view'] })} />}
      <AlertDialog open={asking} onOpenChange={setAsking}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('record.confirmDelete', { entity: spec.label })}</AlertDialogTitle>
            <AlertDialogDescription>{spec.trash ? t('el.rowActions.toTrash', { what: label }) : t('el.rowActions.forGood', { what: label })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              disabled={removing}
              onClick={(e) => {
                e.preventDefault();
                void remove();
              }}
              className="bg-danger text-white hover:bg-danger/90"
            >
              {removing && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden />}
              {t('common.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
