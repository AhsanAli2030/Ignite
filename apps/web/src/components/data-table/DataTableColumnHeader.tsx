/**
 * Data Table Column Header
 * A title plus a single control that opens the column's menu — sort direction,
 * and the value filter when the column declares `meta.filterOptions`.
 *
 * One icon rather than two: a separate sort toggle beside a filter icon puts
 * two controls on every column. The icon doubles as the state readout — it
 * becomes an arrow when the column is sorted, and turns primary when the
 * column is sorted or filtered. `DataTableToolbar` carries the table-wide
 * "is anything filtered" indicator.
 */

'use client';

import { Column } from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ListFilter } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ColumnMenu, selectedFilterValues } from './ColumnMenu';
import { cn } from '@/lib/utils';

interface DataTableColumnHeaderProps<TData, TValue> {
    column: Column<TData, TValue>;
    title: string;
    className?: string;
}

export function DataTableColumnHeader<TData, TValue>({
    column,
    title,
    className,
}: DataTableColumnHeaderProps<TData, TValue>) {
    const options = column.columnDef.meta?.filterOptions;
    const canFilter = !!options?.length && column.getCanFilter();
    const canSort = column.getCanSort();
    const sorted = column.getIsSorted();
    const activeFilters = selectedFilterValues(column).size;

    // Nothing to offer — plain label.
    if (!canSort && !canFilter) {
        return <div className={cn(className)}>{title}</div>;
    }

    const Icon = sorted === 'asc' ? ArrowUp : sorted === 'desc' ? ArrowDown : ListFilter;
    const isActive = !!sorted || activeFilters > 0;

    return (
        <div className={cn('flex items-center gap-1', className)}>
            <span>{title}</span>
            <Popover>
                <PopoverTrigger asChild>
                    <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`${title} column options`}
                        className={cn('h-8 w-8 p-0', isActive && 'text-primary')}
                    >
                        <Icon className="h-4 w-4" />
                        {activeFilters > 0 && (
                            <span className="ml-1 font-mono text-[10px] leading-none">{activeFilters}</span>
                        )}
                    </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[220px] p-0" align="start">
                    <ColumnMenu column={column} title={title} options={options} showSort={canSort} />
                </PopoverContent>
            </Popover>
        </div>
    );
}
