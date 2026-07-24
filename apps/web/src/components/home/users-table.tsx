/**
 * Admin Users table — fetches the real user list from the NestJS API
 * (GET /users, @Roles('ADMIN')). Non-admins never render this, and the endpoint
 * would 403 them anyway.
 */

'use client';

import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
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

export function UsersTable() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['home', 'users'],
    queryFn: () => apiClient.get<ApiUser[]>('/users'),
  });

  return (
    <div className="rounded-xl border border-border bg-card shadow-[var(--shadow-sm)]">
      <div className="flex items-center justify-between border-b border-border px-5 py-3">
        <h2 className="text-sm font-semibold">All users</h2>
        {data && <span className="font-mono text-[11px] text-faint">{data.length} total</span>}
      </div>

      {isLoading ? (
        <div className="flex h-40 items-center justify-center text-muted-foreground">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      ) : isError ? (
        <p className="px-5 py-10 text-center text-sm text-danger">Couldn&apos;t load users.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>User</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Joined</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data?.map((u) => (
              <TableRow key={u.id}>
                <TableCell>
                  <span className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-card-raised text-[11px] font-semibold text-muted-foreground">
                      {initials(u.firstName, u.lastName)}
                    </span>
                    <span className="font-medium">
                      {u.firstName} {u.lastName}
                    </span>
                  </span>
                </TableCell>
                <TableCell className="text-muted-foreground">{u.email}</TableCell>
                <TableCell>
                  <Badge className={cn('rounded px-1.5 py-0 text-[11px]', u.role === 'ADMIN' ? 'bg-primary-soft text-primary' : 'bg-muted text-muted-foreground')}>
                    {u.role}
                  </Badge>
                </TableCell>
                <TableCell>
                  <Badge className={cn('rounded px-1.5 py-0 text-[11px]', u.isActive ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger')}>
                    {u.isActive ? 'Active' : 'Inactive'}
                  </Badge>
                </TableCell>
                <TableCell className="text-right font-mono text-[11px] text-faint">
                  {new Date(u.createdAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
