'use client';

import * as React from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';

const revenueByMonth = [
  { month: 'Jan', revenue: 24000 },
  { month: 'Feb', revenue: 28500 },
  { month: 'Mar', revenue: 26800 },
  { month: 'Apr', revenue: 33200 },
  { month: 'May', revenue: 38900 },
  { month: 'Jun', revenue: 41200 },
  { month: 'Jul', revenue: 48210 },
];

const categories = [
  { name: 'Enterprise', value: 92 },
  { name: 'Business', value: 74 },
  { name: 'Team', value: 61 },
  { name: 'Starter', value: 45 },
  { name: 'Free', value: 28 },
];

const traffic = [
  { day: 'Mon', visits: 4200, signups: 320 },
  { day: 'Tue', visits: 4800, signups: 410 },
  { day: 'Wed', visits: 5200, signups: 380 },
  { day: 'Thu', visits: 6100, signups: 520 },
  { day: 'Fri', visits: 5800, signups: 610 },
  { day: 'Sat', visits: 3900, signups: 290 },
  { day: 'Sun', visits: 3400, signups: 250 },
];

const channels = [
  { name: 'Organic', value: 42, color: 'var(--chart-1)' },
  { name: 'Referral', value: 26, color: 'var(--chart-2)' },
  { name: 'Social', value: 20, color: 'var(--chart-3)' },
  { name: 'Direct', value: 12, color: 'var(--chart-4)' },
];

const axisTick = { fill: 'var(--faint)', fontSize: 10, fontFamily: 'var(--font-geist-mono)' } as const;

function ChartTooltip({
  active,
  payload,
  label,
  format,
}: {
  active?: boolean;
  payload?: Array<{ value: number; name?: string; color?: string }>;
  label?: string;
  format?: (v: number) => string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-border bg-card-raised px-3 py-2 shadow-[var(--shadow-lift)]">
      {label && (
        <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-faint">{label}</p>
      )}
      <div className="mt-0.5 space-y-0.5">
        {payload.map((p, i) => (
          <p key={i} className="flex items-center gap-2 font-mono text-sm font-semibold text-foreground">
            {p.color && (
              <span className="inline-block h-2 w-2 rounded-full" style={{ background: p.color }} />
            )}
            {format ? format(p.value) : p.value.toLocaleString()}
          </p>
        ))}
      </div>
    </div>
  );
}

export default function ChartsGalleryPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
      <div className="mb-6">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-faint">TABLES &amp; DATA · CHARTS</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Charts gallery</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Recharts visualizations wired to the design-system color tokens.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Area */}
        <Card>
          <CardHeader>
            <CardTitle>Revenue</CardTitle>
            <CardDescription>Trailing 7 months</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={revenueByMonth} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                  <defs>
                    <linearGradient id="charts-revenue" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.28} />
                      <stop offset="100%" stopColor="var(--primary)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
                  <XAxis dataKey="month" axisLine={false} tickLine={false} tick={axisTick} dy={6} />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    width={40}
                    tick={axisTick}
                    tickFormatter={(v: number) => `${Math.round(v / 1000)}k`}
                  />
                  <Tooltip
                    cursor={{ stroke: 'var(--border-strong)' }}
                    content={<ChartTooltip format={(v) => `$${v.toLocaleString()}`} />}
                  />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke="var(--primary)"
                    strokeWidth={2}
                    fill="url(#charts-revenue)"
                    activeDot={{ r: 4, fill: 'var(--primary)', stroke: 'var(--card)', strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* Bar */}
        <Card>
          <CardHeader>
            <CardTitle>Plan adoption</CardTitle>
            <CardDescription>Accounts by tier</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categories} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
                  <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
                  <XAxis dataKey="name" axisLine={false} tickLine={false} tick={axisTick} dy={6} />
                  <YAxis axisLine={false} tickLine={false} tick={axisTick} />
                  <Tooltip cursor={{ fill: 'var(--primary-soft)' }} content={<ChartTooltip />} />
                  <Bar dataKey="value" radius={[4, 4, 0, 0]} maxBarSize={44}>
                    {categories.map((c, i) => (
                      <Cell key={c.name} fill={i < 2 ? 'var(--primary)' : 'var(--chart-alt)'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* Line */}
        <Card>
          <CardHeader>
            <CardTitle>Traffic</CardTitle>
            <CardDescription>Visits vs. signups this week</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={traffic} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
                  <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
                  <XAxis dataKey="day" axisLine={false} tickLine={false} tick={axisTick} dy={6} />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={axisTick}
                    tickFormatter={(v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v))}
                  />
                  <Tooltip cursor={{ stroke: 'var(--border-strong)' }} content={<ChartTooltip />} />
                  <Legend
                    iconType="plainline"
                    wrapperStyle={{ fontSize: 11, fontFamily: 'var(--font-geist-mono)' }}
                  />
                  <Line
                    type="monotone"
                    dataKey="visits"
                    stroke="var(--primary)"
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 4 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="signups"
                    stroke="var(--info)"
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 4 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* Donut */}
        <Card>
          <CardHeader>
            <CardTitle>Acquisition channels</CardTitle>
            <CardDescription>Share of new signups</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Tooltip content={<ChartTooltip format={(v) => `${v}%`} />} />
                  <Legend
                    verticalAlign="middle"
                    align="right"
                    layout="vertical"
                    iconType="circle"
                    wrapperStyle={{ fontSize: 12, fontFamily: 'var(--font-geist-mono)' }}
                  />
                  <Pie
                    data={channels}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={52}
                    outerRadius={82}
                    paddingAngle={2}
                    stroke="var(--card)"
                    strokeWidth={2}
                  >
                    {channels.map((c) => (
                      <Cell key={c.name} fill={c.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
