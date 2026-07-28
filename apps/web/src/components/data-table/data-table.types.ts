/**
 * Data Table Types
 * Type definitions for generic DataTable and CardGrid components
 */

import { ReactNode } from 'react';
import { ColumnDef, SortingState, PaginationState, RowSelectionState, ColumnFiltersState, OnChangeFn, Table, RowData } from '@tanstack/react-table';
import type { FilterOption } from './ColumnMenu';

/**
 * Column-level options the table's own components read. `filterOptions` turns
 * on the header's filter control for that column — see `DataTableColumnHeader`.
 * Declared via TanStack's `ColumnMeta` augmentation so `columnDef.meta` stays
 * typed at every use site rather than being cast.
 */
declare module '@tanstack/react-table' {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    filterOptions?: FilterOption[];
  }
}

/** Props for the generic DataTable component */
export interface DataTableProps<TData> {
  columns: ColumnDef<TData, unknown>[];
  data: TData[];
  /** Loading state */
  loading?: boolean;
  /** Sorting state (controlled) */
  sorting?: SortingState;
  onSortingChange?: OnChangeFn<SortingState>;
  /** Pagination state (controlled) */
  pagination?: PaginationState;
  onPaginationChange?: OnChangeFn<PaginationState>;
  /** Server-side total page count */
  pageCount?: number;
  /** Row selection state */
  rowSelection?: RowSelectionState;
  onRowSelectionChange?: OnChangeFn<RowSelectionState>;
  /** Global filter value */
  globalFilter?: string;
  onGlobalFilterChange?: (value: string) => void;
  /** Column filters state (controlled) */
  columnFilters?: ColumnFiltersState;
  onColumnFiltersChange?: OnChangeFn<ColumnFiltersState>;
  /** Filter render function - receives table instance for column access */
  renderFilters?: (table: Table<TData>) => ReactNode;
  /** UI options */
  showToolbar?: boolean;
  showPagination?: boolean;
  searchPlaceholder?: string;
  /** Optional: called when a body row is clicked (makes rows clickable). */
  onRowClick?: (row: TData) => void;
}



/** Configuration for CardGrid item rendering */
export interface CardConfig<TData> {
    /** Extract title from row data */
    title: (row: TData) => string;
    /** Extract description from row data */
    description?: (row: TData) => string;
    /** Extract avatar URL from row data */
    avatar?: (row: TData) => string | undefined;
    /** Extract badge labels from row data */
    badges?: (row: TData) => string[];
    /** Custom content renderer */
    content?: (row: TData) => ReactNode;
    /** Action handlers */
    onView?: (row: TData) => void;
    onEdit?: (row: TData) => void;
    onDelete?: (row: TData) => void;
}

/** Props for the generic CardGrid component */
export interface CardGridProps<TData> {
    data: TData[];
    config: CardConfig<TData>;
    loading?: boolean;
    /** Grid columns (1-4) */
    columns?: 1 | 2 | 3 | 4;
}

/** View mode toggle state */
export type ViewMode = 'table' | 'grid';
