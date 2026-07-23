/**
 * Dashboard — "CodeCraft UI" flagship Analytics dashboard.
 * Rendered inside the shared premium app shell (see components/shell).
 */

'use client';

import { Download, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ActivityPanel, KpiGrid, PlansPanel, RevenuePanel, SessionsPanel } from './panels';
import s from '@/components/shell/shell.module.css';

export default function DashboardPage() {
  const today = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
      {/* greeting row */}
      <div
        className={`${s.rise} mb-6 flex flex-wrap items-end justify-between gap-4`}
        style={{ '--rise-delay': '0ms' } as React.CSSProperties}
      >
        <div>
          {/* Date depends on the runtime's locale/timezone, so server and
              client strings can differ — let the client value win. */}
          <p
            suppressHydrationWarning
            className="font-mono text-[11px] uppercase tracking-[0.18em] text-[var(--faint)]"
          >
            {today}
          </p>
          <h1 className="mt-1 font-[family-name:var(--font-nd-display)] text-2xl font-bold tracking-tight sm:text-3xl">
            Good evening, Alex
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            className="h-9 gap-2 rounded-lg border-border bg-card px-3.5 text-muted-foreground hover:border-border-strong hover:bg-card hover:text-foreground"
          >
            <Download className="h-4 w-4" />
            Export
          </Button>
          <Button className="h-9 gap-2 rounded-lg px-3.5 text-primary-foreground shadow-[0_2px_12px_-4px_var(--primary)] hover:bg-primary-bright">
            <Plus className="h-4 w-4" />
            New report
          </Button>
        </div>
      </div>

      {/* bento: dominant revenue panel + KPI grid */}
      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <RevenuePanel />
        <KpiGrid />
      </div>

      {/* second row: sessions · activity · plans */}
      <div className="mt-4 grid gap-4 xl:grid-cols-[1fr_1.2fr]">
        <SessionsPanel />
        <ActivityPanel />
      </div>

      <div className="mt-4">
        <PlansPanel />
      </div>
    </div>
  );
}
