'use client';

import * as React from 'react';
import { Loader2, MoreHorizontal } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ecommerceService, formatCents, type ApiOrder } from '@/lib/services';
import { cn } from '@/lib/utils';
import { orderStatusVariant, titleCase } from './order-status';
import { OrderDetailSheet } from './order-detail-sheet';

const filters = ['All', 'PENDING', 'PAID', 'SHIPPED', 'DELIVERED', 'CANCELLED'] as const;
type Filter = (typeof filters)[number];

function initials(name: string) {
  return name.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase();
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export default function OrdersPage() {
  const [orders, setOrders] = React.useState<ApiOrder[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState(false);
  const [filter, setFilter] = React.useState<Filter>('All');
  const [openId, setOpenId] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    ecommerceService
      .getOrders()
      .then((data) => !cancelled && setOrders(data))
      .catch(() => !cancelled && setError(true))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = filter === 'All' ? orders : orders.filter((o) => o.status === filter);

  const counts = React.useMemo(() => {
    const c: Record<Filter, number> = { All: orders.length, PENDING: 0, PAID: 0, SHIPPED: 0, DELIVERED: 0, CANCELLED: 0 };
    for (const o of orders) c[o.status] += 1;
    return c;
  }, [orders]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
      <div className="mb-6">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-faint">APPS · ORDERS</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Orders</h1>
        <p className="mt-1 text-sm text-muted-foreground">Track and manage customer orders.</p>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2">
        {filters.map((f) => (
          <div key={f} className="flex items-baseline gap-1.5">
            <span className="font-mono text-lg font-semibold tracking-tight">{counts[f]}</span>
            <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-faint">{f === 'All' ? 'All' : titleCase(f)}</span>
          </div>
        ))}
      </div>

      <Tabs value={filter} onValueChange={(v) => setFilter(v as Filter)} className="mb-4">
        <TabsList>
          {filters.map((f) => (
            <TabsTrigger key={f} value={f}>{f === 'All' ? 'All' : titleCase(f)}</TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <Card className="p-5 shadow-[var(--shadow-sm)]">
        {loading ? (
          <div className="flex items-center justify-center py-16 text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        ) : error ? (
          <p className="py-12 text-center text-sm text-muted-foreground">Couldn’t load orders. Is the API running?</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Order #</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead className="text-right">Items</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Date</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="py-12 text-center text-sm text-muted-foreground">
                    No orders in this view.
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((o) => (
                  <TableRow key={o.id} className="cursor-pointer" onClick={() => setOpenId(o.id)}>
                    <TableCell className="font-mono font-medium">#{o.number}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Avatar className="size-6">
                          <AvatarFallback className="text-[10px]">{initials(o.customerName)}</AvatarFallback>
                        </Avatar>
                        <span>{o.customerName}</span>
                      </div>
                    </TableCell>
                    <TableCell className="text-right font-mono text-muted-foreground">{o.itemCount}</TableCell>
                    <TableCell className="text-right font-mono">{formatCents(o.totalCents)}</TableCell>
                    <TableCell>
                      <Badge className={cn('border-transparent', orderStatusVariant[o.status])}>{titleCase(o.status)}</Badge>
                    </TableCell>
                    <TableCell className="text-right font-mono text-muted-foreground">{formatDate(o.placedAt)}</TableCell>
                    <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                      <DropdownMenu>
                        <DropdownMenuTrigger className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
                          <MoreHorizontal className="h-4 w-4" />
                          <span className="sr-only">Row actions</span>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => setOpenId(o.id)}>View order</DropdownMenuItem>
                          <DropdownMenuItem>Edit</DropdownMenuItem>
                          <DropdownMenuItem>Mark as shipped</DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem className="text-danger focus:text-danger">Cancel order</DropdownMenuItem>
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

      <OrderDetailSheet orderId={openId} onOpenChange={(o) => !o && setOpenId(null)} />
    </div>
  );
}
