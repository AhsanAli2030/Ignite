/**
 * Admin Users table — fetches the real user list from the NestJS API
 * (GET /users, @Roles('ADMIN')). Non-admins never render this, and the endpoint
 * would 403 them anyway. Built on the generic DataTable (sort/search/paginate).
 */

'use client';

import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { ColumnDef } from '@tanstack/react-table';
import { Badge } from '@/components/ui/badge';
import { DataTable, DataTableColumnHeader } from '@/components/data-table';
import { apiClient } from '@/lib/services/api-client';
import { cn } from '@/lib/utils';

interface ApiUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: 'ADMIN' | 'USER';
  isActive: boolean;
  createdAt: string;
}

function initials(f: string, l: string) {
  return `${f?.[0] ?? ''}${l?.[0] ?? ''}`.toUpperCase();
}
function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

const columns: ColumnDef<ApiUser>[] = [
  {
    accessorKey: 'firstName',
    header: ({ column }) => <DataTableColumnHeader column={column} title="User" />,
    cell: ({ row }) => {
      const u = row.original;
      return (
        <span className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-card-raised text-[11px] font-semibold text-muted-foreground">
            {initials(u.firstName, u.lastName)}
          </span>
          <span className="font-medium">
            {u.firstName} {u.lastName}
          </span>
        </span>
      );
    },
  },
  {
    accessorKey: 'email',
    header: ({ column }) => <DataTableColumnHeader column={column} title="Email" />,
    cell: ({ row }) => <span className="text-muted-foreground">{row.original.email}</span>,
  },
  {
    accessorKey: 'role',
    header: 'Role',
    cell: ({ row }) => (
      <Badge className={cn('rounded px-1.5 py-0 text-[11px]', row.original.role === 'ADMIN' ? 'bg-primary-soft text-primary' : 'bg-muted text-muted-foreground')}>
        {row.original.role}
      </Badge>
    ),
    filterFn: (row, id, value) => (value as string[]).includes(row.getValue(id)),
  },
  {
    accessorKey: 'isActive',
    header: 'Status',
    cell: ({ row }) => (
      <Badge className={cn('rounded px-1.5 py-0 text-[11px]', row.original.isActive ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger')}>
        {row.original.isActive ? 'Active' : 'Inactive'}
      </Badge>
    ),
  },
  {
    accessorKey: 'createdAt',
    header: ({ column }) => <DataTableColumnHeader column={column} title="Joined" />,
    cell: ({ row }) => <span className="font-mono text-[11px] text-faint">{formatDate(row.original.createdAt)}</span>,
  },
];

export function UsersTable() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['home', 'users'],
    queryFn: () => apiClient.get<ApiUser[]>('/users'),
  });

  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-[var(--shadow-sm)]">
      <div className="mb-3 flex items-center justify-between px-1">
        <h2 className="text-sm font-semibold">All users</h2>
        {data && <span className="font-mono text-[11px] text-faint">{data.length} total</span>}
      </div>

      {isError ? (
        <p className="px-5 py-10 text-center text-sm text-danger">Couldn&apos;t load users.</p>
      ) : (
        <DataTable columns={columns} data={data ?? []} loading={isLoading} searchPlaceholder="Search users…" />
      )}
    </div>
  );
}
