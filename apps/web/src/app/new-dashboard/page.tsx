/**
 * /new-dashboard — "CodeCraft UI" flagship Analytics dashboard.
 * From-scratch design preview with its own shell (side rail, top bar,
 * IDE status bar) and the same menu options as the main app shell.
 */

'use client';

import { Space_Grotesk } from 'next/font/google';
import { Download, Plus } from 'lucide-react';
import { SideRail, StatusBar, TopBar } from './chrome';
import { ActivityPanel, KpiGrid, PlansPanel, RevenuePanel, SessionsPanel } from './panels';
import s from './theme.module.css';

const display = Space_Grotesk({
  subsets: ['latin'],
  weight: ['500', '700'],
  variable: '--font-nd-display',
});

export default function NewDashboardPage() {
  const today = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  return (
    <div className={`${s.root} ${display.variable} flex h-screen overflow-hidden font-sans antialiased`}>
      <SideRail />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />

        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8">
            {/* greeting row */}
            <div
              className={`${s.rise} mb-6 flex flex-wrap items-end justify-between gap-4`}
              style={{ '--nd-delay': '0ms' } as React.CSSProperties}
            >
              <div>
                {/* Date depends on the runtime's locale/timezone, so server and
                    client strings can differ — let the client value win. */}
                <p
                  suppressHydrationWarning
                  className="font-mono text-[11px] uppercase tracking-[0.18em] text-[var(--nd-faint)]"
                >
                  {today}
                </p>
                <h1 className="mt-1 font-[family-name:var(--font-nd-display)] text-2xl font-bold tracking-tight sm:text-3xl">
                  Good evening, Alex
                </h1>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="flex h-9 items-center gap-2 rounded-lg border border-[var(--nd-border)] bg-[var(--nd-surface)] px-3.5 text-sm font-medium text-[var(--nd-muted)] outline-none transition-colors hover:border-[var(--nd-border-strong)] hover:text-[var(--nd-text)] focus-visible:ring-2 focus-visible:ring-[var(--nd-copper)]"
                >
                  <Download className="h-4 w-4" />
                  Export
                </button>
                <button
                  type="button"
                  className="flex h-9 items-center gap-2 rounded-lg bg-[var(--nd-copper)] px-3.5 text-sm font-medium text-white shadow-[0_2px_12px_-4px_var(--nd-copper)] outline-none transition-colors hover:bg-[var(--nd-copper-bright)] focus-visible:ring-2 focus-visible:ring-[var(--nd-copper)] focus-visible:ring-offset-2"
                >
                  <Plus className="h-4 w-4" />
                  New report
                </button>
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
        </main>

        <StatusBar />
      </div>
    </div>
  );
}
