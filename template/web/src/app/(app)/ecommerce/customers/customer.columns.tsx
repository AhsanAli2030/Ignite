'use client';

import { ColumnDef } from '@tanstack/react-table';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { DataTableColumnHeader, DataTableRowActions } from '@/components/data-table';
import { formatCents, type ApiCustomer } from '@/components/ecommerce/ecommerce.service';
import { cn } from '@/lib/utils';

function initials(name: string) {
  return name.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase();
}
function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function getCustomerColumns(onView: (customer: ApiCustomer) => void): ColumnDef<ApiCustomer>[] {
  return [
    {
      accessorKey: 'name',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Customer" />,
      cell: ({ row }) => {
        const c = row.original;
        return (
          <div className="flex items-center gap-2.5">
            <Avatar className="size-7">
              <AvatarFallback className="text-[10px]">{initials(c.name)}</AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <span className="truncate font-medium">{c.name}</span>
              <p className="truncate font-mono text-[11px] text-faint">{c.email}</p>
            </div>
          </div>
        );
      },
    },
    {
      accessorKey: 'phone',
      header: 'Phone',
      cell: ({ row }) => <span className="font-mono text-muted-foreground">{row.original.phone ?? '—'}</span>,
      enableSorting: false,
    },
    {
      accessorKey: 'orderCount',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Orders" />,
      cell: ({ row }) => <span className="font-mono text-muted-foreground">{row.original.orderCount}</span>,
    },
    {
      accessorKey: 'totalSpentCents',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Total spent" />,
      cell: ({ row }) => <span className="font-mono">{formatCents(row.original.totalSpentCents)}</span>,
    },
    {
      accessorKey: 'isActive',
      header: 'Status',
      cell: ({ row }) => (
        <Badge
          className={cn(
            'border-transparent',
            row.original.isActive ? 'bg-success-soft text-success' : 'bg-muted text-muted-foreground',
          )}
        >
          {row.original.isActive ? 'Active' : 'Inactive'}
        </Badge>
      ),
    },
    {
      accessorKey: 'createdAt',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Joined" />,
      cell: ({ row }) => <span className="font-mono text-muted-foreground">{formatDate(row.original.createdAt)}</span>,
    },
    {
      id: 'actions',
      cell: ({ row }) => (
        <div onClick={(e) => e.stopPropagation()}>
          <DataTableRowActions row={row.original} onView={onView} />
        </div>
      ),
      enableSorting: false,
      enableHiding: false,
    },
  ];
}
