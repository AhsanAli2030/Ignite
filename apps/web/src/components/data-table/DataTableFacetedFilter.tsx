/**
 * DataTable Faceted Filter
 * Standalone chip trigger for a column's multi-select filter, for tables that
 * want the filter in the toolbar rather than on the column header.
 *
 * Generated modules put the control on the column header instead
 * (`DataTableColumnHeader` + `meta.filterOptions`); this remains for
 * hand-written tables and is wired through `DataTable`'s `renderFilters`.
 * Both share `ColumnMenu`, so only the trigger differs.
 */

'use client';

import { Column } from '@tanstack/react-table';
import { PlusCircle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Separator } from '@/components/ui/separator';
import { ColumnMenu, selectedFilterValues, type FilterOption } from './ColumnMenu';

export type { FilterOption } from './ColumnMenu';

interface DataTableFacetedFilterProps<TData, TValue> {
  column?: Column<TData, TValue>;
  title: string;
  options: FilterOption[];
}

export function DataTableFacetedFilter<TData, TValue>({
  column,
  title,
  options,
}: DataTableFacetedFilterProps<TData, TValue>) {
  const selectedValues = selectedFilterValues(column);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="h-8 border-dashed">
          <PlusCircle className="mr-2 h-4 w-4" />
          {title}
          {selectedValues.size > 0 && (
            <>
              <Separator orientation="vertical" className="mx-2 h-4" />
              <Badge variant="secondary" className="rounded-sm px-1 font-normal lg:hidden">
                {selectedValues.size}
              </Badge>
              <div className="hidden space-x-1 lg:flex">
                {selectedValues.size > 2 ? (
                  <Badge variant="secondary" className="rounded-sm px-1 font-normal">
                    {selectedValues.size} selected
                  </Badge>
                ) : (
                  options
                    .filter((option) => selectedValues.has(option.value))
                    .map((option) => (
                      <Badge variant="secondary" key={option.value} className="rounded-sm px-1 font-normal">
                        {option.label}
                      </Badge>
                    ))
                )}
              </div>
            </>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[200px] p-0" align="start">
        <ColumnMenu column={column} title={title} options={options} />
      </PopoverContent>
    </Popover>
  );
}
