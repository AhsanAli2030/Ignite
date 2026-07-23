'use client';

import * as React from 'react';
import { MoreHorizontal } from 'lucide-react';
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
import { cn } from '@/lib/utils';

type Status = 'Pending' | 'Shipped' | 'Delivered' | 'Cancelled';
const statusVariant: Record<Status, string> = {
  Pending: 'bg-warning-soft text-warning',
  Shipped: 'bg-info-soft text-info',
  Delivered: 'bg-success-soft text-success',
  Cancelled: 'bg-danger-soft text-danger',
};

const filters = ['All', 'Pending', 'Shipped', 'Delivered', 'Cancelled'] as const;
type Filter = (typeof filters)[number];

const orders: { id: string; customer: string; items: number; total: string; status: Status; date: string }[] = [
  { id: '#10428', customer: 'Sophia Reyes', items: 3, total: '$142.00', status: 'Delivered', date: 'Jul 22' },
  { id: '#10427', customer: 'Marcus Lee', items: 1, total: '$58.40', status: 'Shipped', date: 'Jul 22' },
  { id: '#10426', customer: 'Priya Nair', items: 5, total: '$219.90', status: 'Pending', date: 'Jul 21' },
  { id: '#10425', customer: 'Diego Alvarez', items: 2, total: '$33.25', status: 'Cancelled', date: 'Jul 21' },
  { id: '#10424', customer: 'Hannah Kim', items: 4, total: '$87.60', status: 'Delivered', date: 'Jul 20' },
  { id: '#10423', customer: 'Owen Wright', items: 2, total: '$164.10', status: 'Shipped', date: 'Jul 20' },
  { id: '#10422', customer: 'Isla Fernandez', items: 1, total: '$29.00', status: 'Pending', date: 'Jul 19' },
  { id: '#10421', customer: 'Ethan Brooks', items: 6, total: '$312.75', status: 'Delivered', date: 'Jul 19' },
  { id: '#10420', customer: 'Chloe Watson', items: 2, total: '$74.20', status: 'Cancelled', date: 'Jul 18' },
  { id: '#10419', customer: 'Nathan Price', items: 3, total: '$118.90', status: 'Shipped', date: 'Jul 18' },
];

function initials(name: string) {
  return name.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase();
}

export default function OrdersPage() {
  const [filter, setFilter] = React.useState<Filter>('All');
  const filtered = filter === 'All' ? orders : orders.filter((o) => o.status === filter);

  const counts = {
    All: orders.length,
    Pending: orders.filter((o) => o.status === 'Pending').length,
    Shipped: orders.filter((o) => o.status === 'Shipped').length,
    Delivered: orders.filter((o) => o.status === 'Delivered').length,
    Cancelled: orders.filter((o) => o.status === 'Cancelled').length,
  };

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
            <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-faint">{f}</span>
          </div>
        ))}
      </div>

      <Tabs value={filter} onValueChange={(v) => setFilter(v as Filter)} className="mb-4">
        <TabsList>
          {filters.map((f) => (
            <TabsTrigger key={f} value={f}>{f}</TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <Card className="p-5 shadow-[var(--shadow-sm)]">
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
            {filtered.map((o) => (
              <TableRow key={o.id}>
                <TableCell className="font-mono font-medium">{o.id}</TableCell>
                <TableCell>
                  <div className="flex items-center gap-2">
                    <Avatar className="size-6">
                      <AvatarFallback className="text-[10px]">{initials(o.customer)}</AvatarFallback>
                    </Avatar>
                    <span>{o.customer}</span>
                  </div>
                </TableCell>
                <TableCell className="text-right font-mono text-muted-foreground">{o.items}</TableCell>
                <TableCell className="text-right font-mono">{o.total}</TableCell>
                <TableCell>
                  <Badge className={cn('border-transparent', statusVariant[o.status])}>{o.status}</Badge>
                </TableCell>
                <TableCell className="text-right font-mono text-muted-foreground">{o.date}</TableCell>
                <TableCell className="text-right">
                  <DropdownMenu>
                    <DropdownMenuTrigger className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
                      <MoreHorizontal className="h-4 w-4" />
                      <span className="sr-only">Row actions</span>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem>View order</DropdownMenuItem>
                      <DropdownMenuItem>Edit</DropdownMenuItem>
                      <DropdownMenuItem>Mark as shipped</DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem className="text-danger focus:text-danger">Cancel order</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
