'use client';

import type { ReactNode } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useFieldArray, useWatch } from 'react-hook-form';
import type { Control, FieldValues, ArrayPath } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { FormLabel } from '@/components/ui/form';

/**
 * A repeating sub-form for a parent's child rows — an order's lines.
 *
 * The repeater mechanics live here (add, remove, empty state, the row-value
 * display); the per-row FIELDS are supplied by the caller through `renderRow`,
 * because only the generator knows what a given child's fields are and how to
 * wire each type. That split is the same one the view blocks use: reviewed
 * .tsx owns the shape, generated code owns the field wiring.
 *
 * ## On money
 *
 * The row figure this renders is arithmetic on values the user just typed —
 * `rowTotal` names the numeric fields to multiply. It is display only, and it
 * is deliberately NOT the record's computed column: `lineTotalCents` and the
 * parent's `totalCents` are filled by server seams that may apply tax, tiers
 * or discounts this component cannot see. There is no order-level total here
 * for exactly that reason — a form that showed one would be guessing at what
 * the customer will be charged.
 */
export function LineItemsField<T extends FieldValues>({
  control,
  name,
  label,
  addLabel = 'Add line',
  emptyMessage = 'No lines yet.',
  newRow,
  rowTotal,
  formatTotal = (n) => `$${(n / 100).toFixed(2)}`,
  renderRow,
}: {
  control: Control<T>;
  name: ArrayPath<T>;
  label: string;
  addLabel?: string;
  emptyMessage?: string;
  /** The blank row appended by "add" — the generator builds it from the
   *  child's own defaults, so a new line starts valid. Typed loosely because
   *  react-hook-form's `FieldArray<T, N>` cannot be satisfied by a plain
   *  object literal at this call site; the shape is generated, not authored. */
  newRow: Record<string, unknown>;
  /** Numeric field names multiplied for the display-only row figure. Omit and
   *  no figure is shown — better than inventing one. */
  rowTotal?: string[];
  formatTotal?: (n: number) => string;
  renderRow: (index: number) => ReactNode;
}) {
  const { fields, append, remove } = useFieldArray({ control, name });

  // Subscribed to THIS array only, not the whole form: the row figure has to
  // follow what is being typed, and `control._formValues` is a plain read that
  // never triggers a re-render (the figure sat at $0.00 until this was a
  // watch). Scoping it to `name` keeps the parent's other fields out of it.
  const watched = useWatch({ control, name: name as never }) as unknown;

  const rowValue = (index: number): number | null => {
    if (!rowTotal || rowTotal.length === 0) return null;
    const row = Array.isArray(watched) ? (watched[index] as Record<string, unknown> | undefined) : undefined;
    if (!row) return null;
    let product = 1;
    for (const key of rowTotal) {
      const raw = Number(row[key]);
      if (!Number.isFinite(raw)) return null;
      product *= raw;
    }
    return product;
  };

  return (
    <div className="col-span-2 space-y-2">
      <div className="flex items-center justify-between">
        <FormLabel>{label}</FormLabel>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => append(newRow as Parameters<typeof append>[0])}
          className="h-7 gap-1 px-2 text-xs"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden />
          {addLabel}
        </Button>
      </div>

      {fields.length === 0 ? (
        <p className="rounded-md border border-dashed border-border py-6 text-center text-sm text-muted-foreground">
          {emptyMessage}
        </p>
      ) : (
        <ul className="space-y-2">
          {fields.map((field, index) => {
            const value = rowValue(index);
            return (
              <li key={field.id} className="rounded-md border border-border bg-muted/30 p-3">
                <div className="flex items-start gap-2">
                  <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-2">{renderRow(index)}</div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => remove(index)}
                    aria-label={`Remove line ${index + 1}`}
                    className="mt-6 h-8 w-8 shrink-0 text-muted-foreground hover:text-danger"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </Button>
                </div>
                {value !== null && (
                  <p className="mt-2 text-right text-xs tabular-nums text-muted-foreground">
                    {formatTotal(value)}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <p className="text-xs text-muted-foreground">Totals are calculated on save.</p>
    </div>
  );
}
