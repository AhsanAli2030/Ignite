'use client';

/**
 * Kit elements `facts` and `featureList`. Facts are label and value (a record's fields, or facts written out): a
 * description list, tiles or one dotted line. A feature list is what a thing has — its boolean fields that are true,
 * each with its label and icon from the model — the first few, and the rest grouped in a "Show all" dialog.
 */
import * as React from 'react';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { framedBy, part, type ElBase, type IconComp } from './el-kit';
import { KindValue } from './kind-values';
import { InlineEdit } from './el-table';
import { hasAny, SPEC } from './spec';
import { useRoles } from './ui';
import { tn } from './text';

type Parts = Record<string, string> | undefined;

interface Fact {
  label?: string;
  value: React.ReactNode;
  icon?: IconComp;
  hint?: string;
  /** a record field of one of the richer types: its value, `Entity.field`, and the record */
  raw?: unknown;
  field?: string;
  row?: Record<string, unknown>;
  /** `Entity.field` changed in place (facts.edit), on `row` */
  edit?: string;
}

/** A fact the reader may change: the value as a quiet input; for anyone else, the value. */
function EditableValue({ f, parts, end }: { f: Fact; parts: Parts; end: boolean }) {
  const roles = useRoles();
  const [entity, name] = f.edit!.split('.');
  const spec = SPEC.entities[entity];
  if (!spec || !f.row?.id || !hasAny(roles, spec.access.update)) return <>{f.value}</>;
  return (
    <span {...part('facts', 'edit', parts, 'block w-full min-w-[8rem] sm:max-w-[16rem] sm:justify-self-end')}>
      <InlineEdit entity={entity} field={name} row={f.row} label={f.label ?? spec.fields[name]?.label ?? name} align={end ? 'end' : 'start'} />
    </span>
  );
}

const empty = (v: unknown) => v === '' || v === undefined || v === null || (Array.isArray(v) && !v.length);

/** A fact's value: written out, or a record field drawn by its kind (a thumbnail, chips, a link, an address). */
function valueOf(f: Fact, inline: boolean): React.ReactNode {
  if (!f.field) return f.value;
  const [entity, name] = f.field.split('.');
  const spec = SPEC.entities[entity]?.fields[name];
  return spec ? <KindValue field={spec} value={f.raw} entity={entity} row={f.row} compact={inline} /> : null;
}

export function ElFacts({ items = [], variant = 'list', studio, parts, className }: ElBase & { items?: Fact[] }) {
  const shown = items
    // a fact changed in place shows even while empty: that is where it gets its first value
    .filter((f) => f.edit || (f.field ? !empty(f.raw) || (f.field && !empty(f.row?.[`${f.field.split('.')[1]}Html`])) : !empty(f.value)))
    // a fact is short: a field drawn by its kind keeps to its compact form (a small thumbnail, a line of text, a few chips)
    .map((f) => ({ ...f, value: valueOf(f, true) }));
  if (!shown.length) return null;
  if (variant === 'inline') {
    return (
      <p data-variant={variant} {...part('facts', 'root', parts, cn('flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground', className))} data-studio={studio}>
        {shown.map((f, i) => (
          <React.Fragment key={`${f.label ?? ''}-${i}`}>
            {i > 0 ? <span aria-hidden>·</span> : null}
            <span {...part('facts', 'item', parts)}>
              {f.label ? <span {...part('facts', 'label', parts, 'sr-only')}>{f.label}: </span> : null}
              <span {...part('facts', 'value', parts)}>{f.value}</span>
            </span>
          </React.Fragment>
        ))}
      </p>
    );
  }
  const tiles = variant === 'tiles';
  // a look's frame on an item, written for tiles, on a list whose rows have no padding of their own
  const framed = !tiles && framedBy(parts?.item);
  return (
    <dl data-variant={variant} {...part('facts', 'root', parts, cn(tiles ? 'grid gap-3 sm:grid-cols-2 lg:grid-cols-3' : framed ? 'grid gap-2' : 'grid divide-y divide-border', className))} data-studio={studio}>
      {shown.map((f, i) => {
        const Icon = f.icon;
        return (
          <div
            key={`${f.label ?? ''}-${i}`}
            {...part('facts', 'item', parts, tiles ? 'flex min-w-0 items-start gap-3 rounded-xl border border-border bg-card p-4' : framed ? 'flex min-w-0 items-start gap-3 rounded-lg p-3' : 'flex min-w-0 items-start gap-3 py-3 first:pt-0 last:pb-0')}
          >
            {Icon ? (
              <span {...part('facts', 'icon', parts, 'mt-0.5 shrink-0 text-muted-foreground')}>
                <Icon aria-hidden className="size-5" />
              </span>
            ) : null}
            <div className={cn('grid min-w-0 flex-1 gap-0.5', !tiles && 'sm:flex sm:justify-between sm:gap-6', !tiles && (f.field ? 'sm:items-center' : 'sm:items-baseline'))}>
              {f.label ? <dt {...part('facts', 'label', parts, cn('text-sm', tiles ? 'text-muted-foreground' : 'text-foreground'))}>{f.label}</dt> : null}
              <dd {...part('facts', 'value', parts, cn('min-w-0 text-sm [overflow-wrap:anywhere]', tiles ? 'font-semibold text-foreground' : 'text-muted-foreground sm:text-end', f.edit && '-mx-2 text-foreground'))}>{f.edit ? <EditableValue f={f} parts={parts} end={!tiles} /> : f.value}</dd>
              {f.hint ? <dd {...part('facts', 'hint', parts, 'text-xs text-muted-foreground sm:basis-full')}>{f.hint}</dd> : null}
            </div>
          </div>
        );
      })}
    </dl>
  );
}

interface Feature {
  label: string;
  icon?: IconComp;
  on: unknown;
}

interface FeatureGroup {
  title: string;
  items: Feature[];
}

function FeatureItem({ f, parts, tiles, badge }: { f: Feature; parts: Parts; tiles: boolean; badge?: boolean }) {
  const Icon = f.icon;
  return (
    <li
      {...part(
        'facts',
        'item',
        parts,
        cn(
          'flex items-center text-foreground',
          badge ? 'gap-2 rounded-full ds-shape border border-border bg-card px-3 py-1.5 text-sm' : tiles ? 'gap-3 rounded-xl border border-border bg-card px-4 py-3 text-sm' : 'gap-3 text-[15px]',
        ),
      )}
    >
      {Icon ? (
        <span {...part('facts', 'icon', parts, 'shrink-0 text-foreground/80')}>
          <Icon aria-hidden className={badge ? 'size-4' : 'size-5'} />
        </span>
      ) : null}
      <span {...part('facts', 'label', parts)}>{f.label}</span>
    </li>
  );
}

export function ElFeatureList({
  groups = [],
  limit,
  columns = 2,
  showAll,
  title,
  variant = 'list',
  studio,
  parts,
  className,
}: ElBase & { groups?: FeatureGroup[]; limit?: number; columns?: number; showAll?: string; title?: string }) {
  const has = groups.map((g) => ({ ...g, items: g.items.filter((f) => !!f.on) })).filter((g) => g.items.length > 0);
  const all = has.flatMap((g) => g.items);
  if (!all.length) return null;
  const tiles = variant === 'tiles';
  const first = limit && limit < all.length ? all.slice(0, limit) : all;
  const badges = variant === 'badges';
  const grid = badges ? 'flex flex-wrap gap-2' : cn('grid gap-x-8 gap-y-4', columns === 2 && 'sm:grid-cols-2');
  return (
    <div data-variant={variant} {...part('facts', 'root', parts, cn('grid gap-6', className))} data-studio={studio}>
      <ul {...part('facts', 'list', parts, grid)}>
        {first.map((f) => (
          <FeatureItem key={f.label} f={f} parts={parts} tiles={tiles} badge={badges} />
        ))}
      </ul>
      {first.length < all.length ? (
        <Dialog>
          <DialogTrigger asChild>
            <button
              type="button"
              data-slot="button"
              {...part(
                'facts',
                'more',
                parts,
                'ds-shape inline-flex h-11 w-fit items-center rounded-lg border border-foreground px-5 text-sm font-semibold text-foreground transition hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              )}
            >
              {showAll ? showAll.replace('{count}', String(all.length)) : tn('el.features.showAll', all.length)}
            </button>
          </DialogTrigger>
          <DialogContent {...part('facts', 'dialog', parts, 'max-h-[85vh] max-w-xl overflow-y-auto')}>
            <DialogTitle className="ds-display text-xl font-semibold">{title ?? (showAll ? showAll.replace('{count}', String(all.length)) : tn('el.features.showAll', all.length))}</DialogTitle>
            <div className="grid gap-8 pt-2">
              {has.map((g, gi) => (
                <section key={`${g.title}-${gi}`} {...part('facts', 'group', parts, 'grid gap-4')}>
                  {g.title ? <h3 className="text-base font-semibold text-foreground">{g.title}</h3> : null}
                  <ul className="grid divide-y divide-border">
                    {g.items.map((f) => (
                      <li key={f.label} className="flex items-center gap-4 py-3.5 text-[15px] text-foreground">
                        {f.icon ? <f.icon aria-hidden className="size-5 shrink-0 text-foreground/80" /> : null}
                        {f.label}
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}
