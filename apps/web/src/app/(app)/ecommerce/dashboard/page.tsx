'use client';

import * as React from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';

const kpis = [
  { label: 'Revenue', value: '$128.4k', delta: '+14.2%', up: true, positive: true, note: 'vs last month' },
  { label: 'Orders', value: '3,842', delta: '+6.8%', up: true, positive: true, note: 'vs last month' },
  { label: 'Avg order value', value: '$33.42', delta: '+2.1%', up: true, positive: true, note: 'vs last month' },
  { label: 'Refunds', value: '$4.2k', delta: '+3.6%', up: true, positive: false, note: 'vs last month' },
] as const;

const revenueByMonth = [
  { month: 'Feb', revenue: 82000 },
  { month: 'Mar', revenue: 91500 },
  { month: 'Apr', revenue: 88400 },
  { month: 'May', revenue: 104200 },
  { month: 'Jun', revenue: 112800 },
  { month: 'Jul', revenue: 128400 },
];

const topProducts = [
  { name: 'Aero Running Shoe', units: 1284, revenue: '$38.5k', share: 30 },
  { name: 'Terra Backpack', units: 942, revenue: '$28.3k', share: 22 },
  { name: 'Nimbus Hoodie', units: 731, revenue: '$21.9k', share: 17 },
  { name: 'Pulse Earbuds', units: 604, revenue: '$18.1k', share: 14 },
  { name: 'Drift Water Bottle', units: 512, revenue: '$9.2k', share: 9 },
];

type Status = 'Paid' | 'Pending' | 'Shipped' | 'Refunded';
const statusVariant: Record<Status, string> = {
  Paid: 'bg-success-soft text-success',
  Pending: 'bg-warning-soft text-warning',
  Shipped: 'bg-info-soft text-info',
  Refunded: 'bg-danger-soft text-danger',
};

const orders: { id: string; customer: string; total: string; status: Status; date: string }[] = [
  { id: '#10428', customer: 'Sophia Reyes', total: '$142.00', status: 'Paid', date: 'Jul 22' },
  { id: '#10427', customer: 'Marcus Lee', total: '$58.40', status: 'Shipped', date: 'Jul 22' },
  { id: '#10426', customer: 'Priya Nair', total: '$219.90', status: 'Pending', date: 'Jul 21' },
  { id: '#10425', customer: 'Diego Alvarez', total: '$33.25', status: 'Refunded', date: 'Jul 21' },
  { id: '#10424', customer: 'Hannah Kim', total: '$87.60', status: 'Paid', date: 'Jul 20' },
  { id: '#10423', customer: 'Owen Wright', total: '$164.10', status: 'Shipped', date: 'Jul 20' },
];

function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: Array<{ value: number }>; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-border bg-card-raised px-3 py-2 shadow-[var(--shadow-lift)]">
      <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-faint">{label}</p>
      <p className="font-mono text-sm font-semibold text-foreground">${payload[0].value.toLocaleString()}</p>
    </div>
  );
}

export default function EcommerceDashboardPage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
      <div className="mb-6">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-faint">DASHBOARDS · ECOMMERCE</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Ecommerce</h1>
        <p className="mt-1 text-sm text-muted-foreground">Orders, revenue, and top products.</p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {kpis.map((kpi) => {
          const Arrow = kpi.up ? ArrowUpRight : ArrowDownRight;
          return (
            <Card key={kpi.label} className="gap-0 p-4 shadow-[var(--shadow-sm)] transition-shadow hover:shadow-[var(--shadow-lift)]">
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-faint">{kpi.label}</p>
              <p className="mt-2 text-2xl font-semibold tracking-tight">{kpi.value}</p>
              <p className={cn('mt-2 inline-flex items-center gap-1 self-start rounded px-1.5 py-0.5 font-mono text-[11px] font-medium',
                kpi.positive ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger')}>
                <Arrow className="h-3 w-3" />
                {kpi.delta}
                <span className="font-normal text-muted-foreground">· {kpi.note}</span>
              </p>
            </Card>
          );
        })}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="p-5 shadow-[var(--shadow-sm)] lg:col-span-2">
          <div className="mb-2 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-faint">Revenue · trailing 6 months</p>
              <p className="mt-1 font-mono text-3xl font-semibold tracking-tight">$128,400</p>
            </div>
            <span className="mb-1 flex items-center gap-1 rounded-md bg-success-soft px-2 py-0.5 font-mono text-xs font-medium text-success">
              <ArrowUpRight className="h-3.5 w-3.5" />
              +14.2% MoM
            </span>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={revenueByMonth} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
                <defs>
                  <linearGradient id="ecom-revenue-fill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.28} />
                    <stop offset="100%" stopColor="var(--primary)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
                <XAxis dataKey="month" axisLine={false} tickLine={false}
                  tick={{ fill: 'var(--faint)', fontSize: 10, fontFamily: 'var(--font-geist-mono)' }} dy={6} />
                <YAxis axisLine={false} tickLine={false} width={44}
                  tick={{ fill: 'var(--faint)', fontSize: 10, fontFamily: 'var(--font-geist-mono)' }}
                  tickFormatter={(v: number) => `${Math.round(v / 1000)}k`} />
                <Tooltip cursor={{ stroke: 'var(--border-strong)' }} content={<ChartTooltip />} />
                <Area type="monotone" dataKey="revenue" stroke="var(--primary)" strokeWidth={2}
                  fill="url(#ecom-revenue-fill)"
                  activeDot={{ r: 4, fill: 'var(--primary)', stroke: 'var(--card)', strokeWidth: 2 }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5 shadow-[var(--shadow-sm)]">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-sm font-bold tracking-tight">Top products</h2>
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-faint">by revenue</span>
          </div>
          <ul className="space-y-4">
            {topProducts.map((p) => (
              <li key={p.name}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-sm font-medium">{p.name}</span>
                  <span className="shrink-0 font-mono text-sm font-semibold">{p.revenue}</span>
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <Progress value={p.share} className="h-1.5" />
                  <span className="w-16 shrink-0 text-right font-mono text-[11px] text-faint">{p.units} u</span>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card className="mt-4 p-5 shadow-[var(--shadow-sm)]">
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="text-sm font-bold tracking-tight">Recent orders</h2>
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-faint">latest</span>
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Order #</TableHead>
              <TableHead>Customer</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Date</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {orders.map((o) => (
              <TableRow key={o.id}>
                <TableCell className="font-mono font-medium">{o.id}</TableCell>
                <TableCell>{o.customer}</TableCell>
                <TableCell className="text-right font-mono">{o.total}</TableCell>
                <TableCell>
                  <Badge className={cn('border-transparent', statusVariant[o.status])}>{o.status}</Badge>
                </TableCell>
                <TableCell className="text-right font-mono text-muted-foreground">{o.date}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
