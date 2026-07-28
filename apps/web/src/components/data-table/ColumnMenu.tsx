/**
 * Column Menu
 * Everything you can do to one column, in one popover: sort direction first,
 * then the value filter when the column declares `meta.filterOptions`.
 *
 * Sorting lives here rather than as its own header affordance — a header with
 * both a sort toggle and a filter icon puts two controls on every column and
 * makes the header row noisy. The header shows one icon; this is what it opens.
 *
 * Shared by `DataTableColumnHeader` and the standalone `DataTableFacetedFilter`
 * chip (which passes `showSort={false}`), so the two can't drift.
 */

'use client';

import { Column } from '@tanstack/react-table';
import { ArrowDown, ArrowUp, Check, X } from 'lucide-react';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command';
import { cn } from '@/lib/utils';

export interface FilterOption {
  label: string;
  value: string;
  icon?: React.ComponentType<{ className?: string }>;
}

interface ColumnMenuProps<TData, TValue> {
  column?: Column<TData, TValue>;
  title: string;
  options?: FilterOption[];
  /** Show the sort section. Off for the toolbar chip, which filters only. */
  showSort?: boolean;
}

/** The set of values currently selected on a column, as strings. */
export function selectedFilterValues<TData, TValue>(column?: Column<TData, TValue>): Set<string> {
  return new Set((column?.getFilterValue() as string[]) ?? []);
}

export function ColumnMenu<TData, TValue>({ column, title, options, showSort }: ColumnMenuProps<TData, TValue>) {
  const facets = column?.getFacetedUniqueValues();
  const selectedValues = selectedFilterValues(column);
  const sorted = column?.getIsSorted();
  const canSort = !!showSort && !!column?.getCanSort();
  const hasOptions = !!options?.length;

  return (
    <Command>
      {/* The search box only earns its space when there are options to search. */}
      {hasOptions && <CommandInput placeholder={title} />}
      <CommandList>
        {hasOptions && <CommandEmpty>No results found.</CommandEmpty>}

        {canSort && (
          <CommandGroup heading="Sort">
            <CommandItem onSelect={() => column?.toggleSorting(false)}>
              <ArrowUp className="mr-2 h-4 w-4 text-muted-foreground" />
              <span>Ascending</span>
              {sorted === 'asc' && <Check className="ml-auto h-4 w-4" />}
            </CommandItem>
            <CommandItem onSelect={() => column?.toggleSorting(true)}>
              <ArrowDown className="mr-2 h-4 w-4 text-muted-foreground" />
              <span>Descending</span>
              {sorted === 'desc' && <Check className="ml-auto h-4 w-4" />}
            </CommandItem>
            {sorted && (
              <CommandItem onSelect={() => column?.clearSorting()}>
                <X className="mr-2 h-4 w-4 text-muted-foreground" />
                <span>Clear sort</span>
              </CommandItem>
            )}
          </CommandGroup>
        )}

        {canSort && hasOptions && <CommandSeparator />}

        {hasOptions && (
          <CommandGroup heading="Filter">
            {options.map((option) => {
              const isSelected = selectedValues.has(option.value);
              return (
                <CommandItem
                  key={option.value}
                  onSelect={() => {
                    const next = new Set(selectedValues);
                    if (isSelected) next.delete(option.value);
                    else next.add(option.value);
                    const filterValues = Array.from(next);
                    column?.setFilterValue(filterValues.length ? filterValues : undefined);
                  }}
                >
                  <div
                    className={cn(
                      'mr-2 flex h-4 w-4 items-center justify-center rounded-sm border border-primary',
                      isSelected ? 'bg-primary text-primary-foreground' : 'opacity-50 [&_svg]:invisible',
                    )}
                  >
                    <Check className="h-4 w-4" />
                  </div>
                  {option.icon && <option.icon className="mr-2 h-4 w-4 text-muted-foreground" />}
                  <span>{option.label}</span>
                  {/* Faceted counts are computed from the loaded rows. */}
                  {facets?.get(option.value) && (
                    <span className="ml-auto flex h-4 w-4 items-center justify-center font-mono text-xs">
                      {facets.get(option.value)}
                    </span>
                  )}
                </CommandItem>
              );
            })}
          </CommandGroup>
        )}

        {selectedValues.size > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup>
              <CommandItem onSelect={() => column?.setFilterValue(undefined)} className="justify-center text-center">
                Clear filter
              </CommandItem>
            </CommandGroup>
          </>
        )}
      </CommandList>
    </Command>
  );
}
