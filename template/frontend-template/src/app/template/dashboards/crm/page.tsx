'use client';

import * as React from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowDownRight, ArrowUpRight, Trophy } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';

const kpis = [
  { label: 'New Leads', value: '1,284', delta: '+12.4%', up: true, positive: true, note: 'vs last month' },
  { label: 'Deals Won', value: '312', delta: '+8.1%', up: true, positive: true, note: 'vs last month' },
  { label: 'Win Rate', value: '42.6%', delta: '-1.9%', up: false, positive: false, note: 'vs last month' },
  { label: 'Revenue', value: '$482k', delta: '+18.2%', up: true, positive: true, note: 'vs last month' },
] as const;

const pipeline = [
  { stage: 'Lead', count: 1284 },
  { stage: 'Qualified', count: 742 },
  { stage: 'Proposal', count: 418 },
  { stage: 'Won', count: 312 },
];

type Stage = 'Lead' | 'Qualified' | 'Proposal' | 'Won';
const stageVariant: Record<Stage, string> = {
  Lead: 'bg-muted text-muted-foreground',
  Qualified: 'bg-info-soft text-info',
  Proposal: 'bg-warning-soft text-warning',
  Won: 'bg-success-soft text-success',
};

const deals: { company: string; owner: string; value: string; stage: Stage }[] = [
  { company: 'Northwind Traders', owner: 'Ava Chen', value: '$48,200', stage: 'Won' },
  { company: 'Acme Robotics', owner: 'Liam Ortiz', value: '$31,900', stage: 'Proposal' },
  { company: 'Contoso Cloud', owner: 'Maya Singh', value: '$27,400', stage: 'Qualified' },
  { company: 'Globex Media', owner: 'Noah Park', value: '$19,750', stage: 'Proposal' },
  { company: 'Initech Labs', owner: 'Ella Ross', value: '$14,300', stage: 'Lead' },
  { company: 'Umbrella Foods', owner: 'Ava Chen', value: '$52,600', stage: 'Won' },
];

const performers = [
  { name: 'Ava Chen', deals: 42, revenue: '$186k' },
  { name: 'Maya Singh', deals: 37, revenue: '$142k' },
  { name: 'Liam Ortiz', deals: 31, revenue: '$118k' },
  { name: 'Noah Park', deals: 24, revenue: '$94k' },
];

function initials(name: string) {
  return name.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase();
}

function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: Array<{ value: number }>; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-border bg-card-raised px-3 py-2 shadow-[var(--shadow-lift)]">
      <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-faint">{label}</p>
      <p className="font-mono text-sm font-semibold text-foreground">{payload[0].value.toLocaleString()} deals</p>
    </div>
  );
}

export default function CrmDashboardPage() {
  const maxCount = Math.max(...pipeline.map((p) => p.count));
  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
      <div className="mb-6">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-faint">DASHBOARDS · CRM</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">CRM</h1>
        <p className="mt-1 text-sm text-muted-foreground">Pipeline, leads, and deal activity at a glance.</p>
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

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="p-5 shadow-[var(--shadow-sm)]">
          <div className="mb-2 flex items-baseline justify-between">
            <h2 className="text-sm font-bold tracking-tight">Sales pipeline</h2>
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-faint">by stage</span>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={pipeline} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
                <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
                <XAxis dataKey="stage" axisLine={false} tickLine={false}
                  tick={{ fill: 'var(--faint)', fontSize: 11, fontFamily: 'var(--font-geist-mono)' }} dy={6} />
                <YAxis axisLine={false} tickLine={false} width={44}
                  tick={{ fill: 'var(--faint)', fontSize: 10, fontFamily: 'var(--font-geist-mono)' }}
                  tickFormatter={(v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v))} />
                <Tooltip cursor={{ fill: 'var(--primary-soft)' }} content={<ChartTooltip />} />
                <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={64}>
                  {pipeline.map((d) => (
                    <Cell key={d.stage} fill={d.count === maxCount ? 'var(--chart-alt)' : 'var(--primary)'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-5 shadow-[var(--shadow-sm)]">
          <div className="mb-2 flex items-baseline justify-between">
            <h2 className="text-sm font-bold tracking-tight">Recent deals</h2>
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-faint">latest</span>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Company</TableHead>
                <TableHead>Owner</TableHead>
                <TableHead className="text-right">Value</TableHead>
                <TableHead>Stage</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {deals.map((d) => (
                <TableRow key={d.company}>
                  <TableCell className="font-medium">{d.company}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Avatar className="size-6">
                        <AvatarFallback className="text-[10px]">{initials(d.owner)}</AvatarFallback>
                      </Avatar>
                      <span className="text-muted-foreground">{d.owner}</span>
                    </div>
                  </TableCell>
                  <TableCell className="text-right font-mono">{d.value}</TableCell>
                  <TableCell>
                    <Badge className={cn('border-transparent', stageVariant[d.stage])}>{d.stage}</Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      </div>

      <Card className="mt-4 p-5 shadow-[var(--shadow-sm)]">
        <div className="mb-3 flex items-center gap-2">
          <Trophy className="h-4 w-4 text-primary" />
          <h2 className="text-sm font-bold tracking-tight">Top performers</h2>
        </div>
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {performers.map((p, i) => (
            <li key={p.name} className="flex items-center gap-3 rounded-lg border border-border bg-card-raised p-3">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary-soft font-mono text-xs font-semibold text-primary">
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{p.name}</p>
                <p className="font-mono text-[11px] text-faint">{p.deals} deals</p>
              </div>
              <span className="font-mono text-sm font-semibold">{p.revenue}</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
