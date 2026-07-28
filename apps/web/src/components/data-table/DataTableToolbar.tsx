/**
 * Data Table Toolbar
 * Search input, filter slots, and column visibility toggle
 */

'use client';

import { ReactNode } from 'react';
import { Table } from '@tanstack/react-table';
import { X, Search, SlidersHorizontal, ListFilter } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

interface DataTableToolbarProps<TData> {
  table: Table<TData>;
  globalFilter: string;
  onGlobalFilterChange: (value: string) => void;
  searchPlaceholder?: string;
  /** Filter components to render (e.g., DataTableFacetedFilter) */
  filters?: ReactNode;
}

export function DataTableToolbar<TData>({
  table,
  globalFilter,
  onGlobalFilterChange,
  searchPlaceholder = 'Search...',
  filters,
}: DataTableToolbarProps<TData>) {
  const activeFilterCount = table.getState().columnFilters.length;
  const isFiltered = activeFilterCount > 0;

  return (
    <div className="flex items-center justify-between gap-2">
      <div className="flex flex-1 items-center gap-2">
        {/* Search */}
        <div className="relative max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder={searchPlaceholder}
            value={globalFilter}
            onChange={(e) => onGlobalFilterChange(e.target.value)}
            className="h-8 w-[150px] pl-8 lg:w-[250px]"
          />
        </div>

        {/* Filter Slot */}
        {filters}

        {/* Filter state. The filters themselves live on their column headers;
            this is the at-a-glance answer to "am I looking at everything?" —
            muted when nothing is filtered, highlighted with a count when
            something is, and the way to clear all of them at once. */}
        <div
          className={cn(
            'flex items-center gap-1 text-xs',
            isFiltered ? 'text-primary' : 'text-muted-foreground',
          )}
          aria-live="polite"
        >
          <ListFilter className="h-4 w-4" />
          {isFiltered ? (
            <>
              <span>
                {activeFilterCount} filter{activeFilterCount === 1 ? '' : 's'}
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => table.resetColumnFilters()}
                className="h-8 px-2"
                aria-label="Clear all filters"
              >
                Reset
                <X className="ml-1 h-4 w-4" />
              </Button>
            </>
          ) : (
            <span className="hidden sm:inline">No filters</span>
          )}
        </div>
      </div>

      {/* Column Visibility */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="ml-auto h-8">
            <SlidersHorizontal className="mr-2 h-4 w-4" />
            Columns
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {table
            .getAllColumns()
            .filter((column) => column.getCanHide())
            .map((column) => (
              <DropdownMenuCheckboxItem
                key={column.id}
                className="capitalize"
                checked={column.getIsVisible()}
                onCheckedChange={(value) => column.toggleVisibility(!!value)}
              >
                {column.id}
              </DropdownMenuCheckboxItem>
            ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
