/**
 * Content panels for the /new-dashboard design: revenue chart, KPI tiles
 * (diff-style deltas), sessions chart, activity feed, and plans table.
 */

'use client';

import * as React from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowDownRight, ArrowUpRight, CreditCard, GitMerge, Rocket, ShieldCheck, UserPlus } from 'lucide-react';
import { activity, ActivityItem, Kpi, kpis, plans, revenueByMonth, sessionsByDay } from './data';
import s from '@/components/shell/shell.module.css';

function Panel({
  children,
  delay = 0,
  className = '',
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  return (
    <section
      className={`${s.rise} min-w-0 rounded-xl border border-[var(--border)] bg-[var(--card)] shadow-[var(--shadow-sm)] ${className}`}
      style={{ '--rise-delay': `${delay}ms` } as React.CSSProperties}
    >
      {children}
    </section>
  );
}

function PanelTitle({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="flex items-baseline justify-between px-5 pt-4">
      <h2 className="font-[family-name:var(--font-nd-display)] text-sm font-bold tracking-tight">{title}</h2>
      {hint && <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--faint)]">{hint}</span>}
    </div>
  );
}

/* ---------- tooltip ---------- */

function ChartTooltip({
  active,
  payload,
  label,
  format,
}: {
  active?: boolean;
  payload?: Array<{ value: number }>;
  label?: string;
  format: (v: number) => string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-[var(--border)] bg-[var(--card-raised)] px-3 py-2 shadow-[var(--shadow-lift)]">
      <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--faint)]">{label}</p>
      <p className="font-mono text-sm font-semibold text-[var(--foreground)]">{format(payload[0].value)}</p>
    </div>
  );
}

/* ---------- revenue ---------- */

export function RevenuePanel() {
  return (
    <Panel delay={0} className="flex flex-col">
      <div className="flex flex-wrap items-end justify-between gap-3 px-5 pt-5">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--faint)]">Revenue · trailing 12 months</p>
          <p className="mt-1 font-mono text-3xl font-semibold tracking-tight">$48,210</p>
        </div>
        <span className="mb-1 flex items-center gap-1 rounded-md bg-[var(--success-soft)] px-2 py-0.5 font-mono text-xs font-medium text-[var(--success)]">
          <ArrowUpRight className="h-3.5 w-3.5" />
          +69.8% YoY
        </span>
      </div>
      <div className="h-56 w-full px-2 pb-3 pt-2 sm:h-64">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={revenueByMonth} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id="nd-revenue-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.28} />
                <stop offset="100%" stopColor="var(--primary)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="0" vertical={false} />
            <XAxis
              dataKey="month"
              axisLine={false}
              tickLine={false}
              tick={{ fill: 'var(--faint)', fontSize: 10, fontFamily: 'var(--font-geist-mono)' }}
              dy={6}
            />
            <YAxis
              axisLine={false}
              tickLine={false}
              width={44}
              tick={{ fill: 'var(--faint)', fontSize: 10, fontFamily: 'var(--font-geist-mono)' }}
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
              fill="url(#nd-revenue-fill)"
              activeDot={{ r: 4, fill: 'var(--primary-bright)', stroke: 'var(--card)', strokeWidth: 2 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </Panel>
  );
}

/* ---------- KPI tiles with git-diff deltas ---------- */

function KpiTileInner({ kpi }: { kpi: Kpi }) {
  const good = kpi.positive;
  const Arrow = kpi.direction === 'up' ? ArrowUpRight : ArrowDownRight;
  return (
    <>
      <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--faint)]">{kpi.label}</p>
      <p className="mt-2 font-mono text-2xl font-semibold tracking-tight">{kpi.value}</p>
      <p
        className={`mt-2 inline-flex items-center gap-1 self-start rounded px-1.5 py-0.5 font-mono text-[11px] font-medium ${
          good ? 'bg-[var(--success-soft)] text-[var(--success)]' : 'bg-[var(--danger-soft)] text-[var(--danger)]'
        }`}
      >
        <Arrow className="h-3 w-3" />
        {kpi.delta}
        <span className="font-normal text-[var(--muted-foreground)]">· {kpi.deltaNote}</span>
      </p>
    </>
  );
}

export function KpiGrid() {
  return (
    <div className="grid grid-cols-2 gap-4">
      {kpis.map((kpi, i) => (
        <Panel key={kpi.label} delay={60 + i * 40} className="flex flex-col p-4 transition-shadow hover:shadow-[var(--shadow-lift)]">
          <KpiTileInner kpi={kpi} />
        </Panel>
      ))}
    </div>
  );
}

/* ---------- sessions ---------- */

export function SessionsPanel() {
  const max = Math.max(...sessionsByDay.map((d) => d.sessions));
  return (
    <Panel delay={220} className="flex flex-col pb-3">
      <PanelTitle title="Sessions" hint="this week" />
      <div className="h-44 w-full px-2 pt-3">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={sessionsByDay} margin={{ top: 4, right: 12, bottom: 0, left: -18 }}>
            <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
            <XAxis
              dataKey="day"
              axisLine={false}
              tickLine={false}
              tick={{ fill: 'var(--faint)', fontSize: 10, fontFamily: 'var(--font-geist-mono)' }}
              dy={6}
            />
            <YAxis
              axisLine={false}
              tickLine={false}
              tick={{ fill: 'var(--faint)', fontSize: 10, fontFamily: 'var(--font-geist-mono)' }}
              tickFormatter={(v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v))}
            />
            <Tooltip
              cursor={{ fill: 'var(--primary-soft)' }}
              content={<ChartTooltip format={(v) => `${v.toLocaleString()} sessions`} />}
            />
            <Bar dataKey="sessions" radius={[4, 4, 0, 0]} maxBarSize={28}>
              {sessionsByDay.map((d) => (
                <Cell key={d.day} fill={d.sessions === max ? 'var(--primary)' : 'var(--chart-alt)'} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Panel>
  );
}

/* ---------- activity feed ---------- */

const kindMeta: Record<ActivityItem['kind'], { icon: typeof GitMerge; tone: string }> = {
  merge: { icon: GitMerge, tone: 'text-[var(--primary)] bg-[var(--primary-soft)]' },
  deploy: { icon: Rocket, tone: 'text-[var(--success)] bg-[var(--success-soft)]' },
  signup: { icon: UserPlus, tone: 'text-[var(--primary)] bg-[var(--primary-soft)]' },
  billing: { icon: CreditCard, tone: 'text-[var(--success)] bg-[var(--success-soft)]' },
  alert: { icon: ShieldCheck, tone: 'text-[var(--muted-foreground)] bg-[var(--primary-soft)]' },
};

export function ActivityPanel() {
  return (
    <Panel delay={260} className="pb-2">
      <PanelTitle title="Activity" hint="live" />
      <ul className="mt-2 divide-y divide-[var(--border)]">
        {activity.map((item) => {
          const meta = kindMeta[item.kind];
          return (
            <li key={item.id} className="flex items-center gap-3 px-5 py-2.5">
              <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${meta.tone}`}>
                <meta.icon className="h-3.5 w-3.5" strokeWidth={1.75} />
              </span>
              <p className="min-w-0 flex-1 truncate text-[13px]">
                <span className="font-medium">{item.actor}</span>{' '}
                <span className="text-[var(--muted-foreground)]">{item.action}</span>{' '}
                <span className="font-mono text-xs">{item.detail}</span>
              </p>
              <span className="shrink-0 font-mono text-[10px] text-[var(--faint)]">{item.time}</span>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

/* ---------- plans table ---------- */

export function PlansPanel() {
  return (
    <Panel delay={300} className="pb-2">
      <PanelTitle title="Revenue by plan" hint="July" />
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b border-[var(--border)] font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--faint)]">
              <th className="px-5 py-2 text-left font-medium">Plan</th>
              <th className="px-2 py-2 text-right font-medium">Customers</th>
              <th className="px-2 py-2 text-right font-medium">MRR share</th>
              <th className="px-5 py-2 text-right font-medium">Trend</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {plans.map((row) => (
              <tr key={row.plan} className="transition-colors hover:bg-[var(--primary-soft)]">
                <td className="px-5 py-2.5">
                  <span className="font-medium">{row.plan}</span>{' '}
                  <span className="font-mono text-[11px] text-[var(--faint)]">{row.price}</span>
                </td>
                <td className="px-2 py-2.5 text-right font-mono">{row.customers.toLocaleString()}</td>
                <td className="px-2 py-2.5">
                  <div className="flex items-center justify-end gap-2">
                    <div className="h-1 w-16 overflow-hidden rounded-full bg-[var(--chart-grid)]">
                      <div className="h-full rounded-full bg-[var(--primary)]" style={{ width: `${row.share}%` }} />
                    </div>
                    <span className="w-8 text-right font-mono text-xs">{row.share}%</span>
                  </div>
                </td>
                <td
                  className={`px-5 py-2.5 text-right font-mono text-xs ${row.up ? 'text-[var(--success)]' : 'text-[var(--danger)]'}`}
                >
                  {row.trend}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
