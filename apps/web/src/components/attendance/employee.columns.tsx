'use client';

import { ColumnDef } from '@tanstack/react-table';
import { Badge } from '@/components/ui/badge';
import { DataTableColumnHeader, DataTableRowActions } from '@/components/data-table';
import { formatMinutes } from '@/lib/time';
import type { Employee } from '@/lib/attendance/schemas';

function initials(name: string): string {
  return name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
}

function isProbation(e: Employee): boolean {
  return !e.confirmedOn || e.confirmedOn > '2026-07-19';
}

interface Actions {
  onEdit: (e: Employee) => void;
  onDelete: (e: Employee) => void;
}

export function getEmployeeColumns({ onEdit, onDelete }: Actions): ColumnDef<Employee>[] {
  return [
    {
      accessorKey: 'name',
      header: ({ column }) => <DataTableColumnHeader column={column} title="Employee" />,
      cell: ({ row }) => {
        const e = row.original;
        return (
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-sm bg-secondary text-[11px] font-bold text-foreground">
              {initials(e.name)}
            </div>
            <div className="min-w-0">
              <div className="truncate font-medium">{e.name}</div>
              <div className="truncate text-[12px] text-muted-foreground">{e.email}</div>
            </div>
          </div>
        );
      },
    },
    {
      accessorKey: 'role',
      header: 'Role',
      cell: ({ row }) => (
        <Badge variant={row.original.role === 'ADMIN' ? 'default' : 'secondary'}>{row.original.role}</Badge>
      ),
    },
    {
      accessorKey: 'committedDailyMinutes',
      header: 'Committed / day',
      cell: ({ row }) => {
        const m = row.original.committedDailyMinutes;
        return m == null ? (
          <span className="text-muted-foreground">{formatMinutes(480)} <span className="text-[11px]">(default)</span></span>
        ) : (
          <span className="tabular-nums">{formatMinutes(m)}</span>
        );
      },
    },
    {
      accessorKey: 'timezone',
      header: 'Timezone',
      cell: ({ row }) => <span className="text-[13px]">{row.original.timezone}</span>,
    },
    {
      accessorKey: 'confirmedOn',
      header: 'Standing',
      cell: ({ row }) => {
        const e = row.original;
        return isProbation(e) ? (
          <Badge className="bg-warning-soft text-warning">Probation</Badge>
        ) : (
          <span className="text-[13px] text-muted-foreground">Confirmed {e.confirmedOn}</span>
        );
      },
    },
    {
      accessorKey: 'active',
      header: 'Status',
      cell: ({ row }) => (
        <Badge variant={row.original.active ? 'default' : 'secondary'}>
          {row.original.active ? 'Active' : 'Inactive'}
        </Badge>
      ),
    },
    {
      id: 'actions',
      cell: ({ row }) => <DataTableRowActions row={row.original} onEdit={onEdit} onDelete={onDelete} />,
      enableSorting: false,
      enableHiding: false,
    },
  ];
}
