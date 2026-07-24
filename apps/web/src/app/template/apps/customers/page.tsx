'use client';

import * as React from 'react';
import { Loader2, MoreHorizontal, Search } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ecommerceService, formatCents, type ApiCustomer } from '@/lib/services';
import { cn } from '@/lib/utils';
import { CustomerDetailSheet } from './customer-detail-sheet';

function initials(name: string) {
  return name.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase();
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function CustomersPage() {
  const [customers, setCustomers] = React.useState<ApiCustomer[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [openId, setOpenId] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    ecommerceService
      .getCustomers()
      .then((data) => !cancelled && setCustomers(data))
      .catch(() => !cancelled && setError(true))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = customers.filter((c) => {
    const q = query.trim().toLowerCase();
    return !q || c.name.toLowerCase().includes(q) || c.email.toLowerCase().includes(q);
  });

  const totalSpent = customers.reduce((sum, c) => sum + c.totalSpentCents, 0);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
      <div className="mb-6">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-faint">ECOMMERCE · CUSTOMERS</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Customers</h1>
        <p className="mt-1 text-sm text-muted-foreground">Storefront shoppers, orders, and lifetime value.</p>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2">
        <div className="flex items-baseline gap-1.5">
          <span className="font-mono text-lg font-semibold tracking-tight">{customers.length}</span>
          <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-faint">Customers</span>
        </div>
        <div className="flex items-baseline gap-1.5">
          <span className="font-mono text-lg font-semibold tracking-tight">{formatCents(totalSpent)}</span>
          <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-faint">Total revenue</span>
        </div>
      </div>

      <div className="mb-4 max-w-sm">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search customers…" className="pl-9" />
        </div>
      </div>

      <Card className="p-5 shadow-[var(--shadow-sm)]">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        ) : error ? (
          <p className="py-12 text-center text-sm text-muted-foreground">Couldn’t load customers. Is the API running?</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Customer</TableHead>
                <TableHead>Phone</TableHead>
                <TableHead className="text-right">Orders</TableHead>
                <TableHead className="text-right">Total spent</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Joined</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="py-12 text-center text-sm text-muted-foreground">
                    No customers match your search.
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((c) => (
                  <TableRow key={c.id} className="cursor-pointer" onClick={() => setOpenId(c.id)}>
                    <TableCell>
                      <div className="flex items-center gap-2.5">
                        <Avatar className="size-7">
                          <AvatarFallback className="text-[10px]">{initials(c.name)}</AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate font-medium">{c.name}</span>
                            {c.linkedUser && (
                              <Badge variant="outline" className="h-4 px-1.5 text-[9px] font-normal uppercase tracking-wide text-muted-foreground">
                                Account
                              </Badge>
                            )}
                          </div>
                          <p className="truncate font-mono text-[11px] text-faint">{c.email}</p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-muted-foreground">{c.phone ?? '—'}</TableCell>
                    <TableCell className="text-right font-mono text-muted-foreground">{c.orderCount}</TableCell>
                    <TableCell className="text-right font-mono">{formatCents(c.totalSpentCents)}</TableCell>
                    <TableCell>
                      <Badge className={cn('border-transparent', c.isActive ? 'bg-success-soft text-success' : 'bg-muted text-muted-foreground')}>
                        {c.isActive ? 'Active' : 'Inactive'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-mono text-muted-foreground">{formatDate(c.createdAt)}</TableCell>
                    <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                      <DropdownMenu>
                        <DropdownMenuTrigger className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
                          <MoreHorizontal className="h-4 w-4" />
                          <span className="sr-only">Row actions</span>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => setOpenId(c.id)}>View profile</DropdownMenuItem>
                          <DropdownMenuItem>Edit</DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem className="text-danger focus:text-danger">Deactivate</DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        )}
      </Card>

      <CustomerDetailSheet customerId={openId} onOpenChange={(o) => !o && setOpenId(null)} />
    </div>
  );
}
