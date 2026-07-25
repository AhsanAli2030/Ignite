'use client';

import { ColumnDef } from '@tanstack/react-table';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { DataTableColumnHeader, DataTableRowActions } from '@/components/data-table';
import { formatCents, type ApiOrder } from '@/components/ecommerce/ecommerce.service';
import { cn } from '@/lib/utils';
import { orderStatusVariant, titleCase } from './order-status';

function initials(name: string) {
  return name.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase();
}
function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function getOrderColumns(onView: (order: ApiOrder) => void): ColumnDef<ApiOrder>[] {
  return [
    {
      accessorKey: 'number',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Order #" />,
      cell: ({ row }) => <span className="font-mono font-medium">#{row.original.number}</span>,
    },
    {
      accessorKey: 'customerName',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Customer" />,
      cell: ({ row }) => (
        <div className="flex items-center gap-2">
          <Avatar className="size-6">
            <AvatarFallback className="text-[10px]">{initials(row.original.customerName)}</AvatarFallback>
          </Avatar>
          <span>{row.original.customerName}</span>
        </div>
      ),
    },
    {
      accessorKey: 'itemCount',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Items" />,
      cell: ({ row }) => <span className="font-mono text-muted-foreground">{row.original.itemCount}</span>,
    },
    {
      accessorKey: 'totalCents',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Total" />,
      cell: ({ row }) => <span className="font-mono">{formatCents(row.original.totalCents)}</span>,
    },
    {
      accessorKey: 'status',
      header: 'Status',
      cell: ({ row }) => (
        <Badge className={cn('border-transparent', orderStatusVariant[row.original.status])}>
          {titleCase(row.original.status)}
        </Badge>
      ),
      // Multi-select faceted filter sets an array of selected statuses.
      filterFn: (row, id, value) => (value as string[]).includes(row.getValue(id)),
    },
    {
      accessorKey: 'placedAt',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Date" />,
      cell: ({ row }) => <span className="font-mono text-muted-foreground">{formatDate(row.original.placedAt)}</span>,
    },
    {
      id: 'actions',
      cell: ({ row }) => (
        // Stop the click bubbling to the row (which also opens the detail sheet).
        <div onClick={(e) => e.stopPropagation()}>
          <DataTableRowActions row={row.original} onView={onView} />
        </div>
      ),
      enableSorting: false,
      enableHiding: false,
    },
  ];
}
