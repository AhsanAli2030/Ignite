'use client';

/**
 * A project's Usage tab: what the AI spent on it, from the interview's first answer to the latest live
 * change — the API-equivalent cost (the Agent SDK's estimate; a Claude plan isn't billed per token), the
 * tokens behind it, where it went by stage and by model, and every call.
 */
import { useState } from 'react';
import { ago, money } from '@/components/studio/primitives';
import type { UsageStage, UsageTotals, UsageView } from '@/lib/studio/api';
import { cn } from '@/lib/utils';

/** The stages in their fixed order and colours (globals.css --usage-*: a validated categorical set). */
export const STAGE: Record<UsageStage, { label: string; color: string; ink: string }> = {
  INTERVIEW: { label: 'Interview', color: 'var(--usage-1)', ink: '#ffffff' },
  // a website is started with one or the other, so they can share a colour
  EXPLORE: { label: 'Explore', color: 'var(--usage-1)', ink: '#ffffff' },
  SPEC: { label: 'Spec', color: 'var(--usage-2)', ink: '#ffffff' },
  BUILD: { label: 'Build', color: 'var(--usage-3)', ink: '#ffffff' },
  CHANGE: { label: 'Changes', color: 'var(--usage-4)', ink: 'var(--usage-4-ink)' },
};

const COMPACT = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
/** Token counts: in full under 10,000, compact above (12.9K, 4.2M). */
export const tokens = (n: number) => (n < 10_000 ? n.toLocaleString('en') : COMPACT.format(n));
export const usd = (n: number) => (n > 0 && n < 0.01 ? '<$0.01' : money(n));
const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
/** A token figure, or a dash where none of the calls reported tokens. */
const toks = (t: UsageTotals, n: number) => (t.known ? tokens(n) : '—');
/** "claude-opus-5-5" → "Opus 5.5". */
export const modelName = (id: string) => {
  const m = /^claude-([a-z]+)-(\d+)-(\d+)/.exec(id);
  return m ? `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}.${m[3]}` : id || 'Not recorded';
};

function Swatch({ stage }: { stage: UsageStage }) {
  return <span className="size-2.5 shrink-0 rounded-[3px]" style={{ background: STAGE[stage].color }} aria-hidden />;
}

/** The whole spend as one bar, a block per stage; hover or focus a block for its figures. */
function StageBar({ stages, total, labelOf }: { stages: UsageView['stages']; total: number; labelOf: (s: UsageStage) => string }) {
  const parts = stages.filter((s) => s.costUsd > 0);
  const name = parts.map((s) => `${labelOf(s.stage)} ${usd(s.costUsd)} (${pct(s.costUsd, total)}%)`).join(', ');
  return (
    <div role="group" aria-label={`Where the spend went: ${name}`} className="flex h-7 w-full gap-[2px]">
      {parts.map((s) => {
        const share = pct(s.costUsd, total);
        return (
          <div
            key={s.stage}
            tabIndex={0}
            aria-label={`${labelOf(s.stage)}: ${usd(s.costUsd)}, ${share}% of the spend`}
            className="group relative h-full min-w-[3px] rounded-[4px] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
            style={{ flexGrow: s.costUsd, flexBasis: 0, background: STAGE[s.stage].color }}
          >
            {share >= 7 && (
              <span className="pointer-events-none absolute inset-y-0 left-2 flex items-center text-[0.75rem] font-medium" style={{ color: STAGE[s.stage].ink }}>{share}%</span>
            )}
            <div role="tooltip" className="pointer-events-none absolute bottom-full left-0 z-10 mb-2 hidden w-max min-w-44 rounded-md border border-border-strong bg-popover px-3 py-2 text-[0.75rem] text-popover-foreground shadow-[var(--shadow-lift)] group-hover:block group-focus-visible:block">
              <div className="flex items-center gap-2 text-[0.8125rem] font-medium"><Swatch stage={s.stage} />{labelOf(s.stage)}</div>
              <div className="mt-1 flex justify-between gap-6"><span className="text-muted-foreground">Cost</span><span>{usd(s.costUsd)} · {share}%</span></div>
              <div className="flex justify-between gap-6"><span className="text-muted-foreground">Tokens in / out</span><span>{toks(s, s.input + s.cacheRead + s.cacheWrite)} / {toks(s, s.output)}</span></div>
              <div className="flex justify-between gap-6"><span className="text-muted-foreground">Model calls</span><span>{s.calls}</span></div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="bg-card px-5 py-4">
      <dt className="text-meta text-muted-foreground">{label}</dt>
      <dd className="mt-1.5 text-[1.75rem] font-semibold leading-none tracking-tight">{value}</dd>
      <p className="mt-2 text-[0.75rem] text-faint">{note}</p>
    </div>
  );
}

const th = 'px-3 py-2.5 text-left text-[0.6875rem] font-medium uppercase tracking-[0.08em] text-muted-foreground';
const num = 'studio-num px-3 py-2.5 text-right text-[0.8125rem]';

function TotalsRow({ name, t, whole, swatch }: { name: string; t: UsageTotals; whole: number; swatch?: UsageStage }) {
  return (
    <tr className="border-t border-border">
      <td className="px-3 py-2.5"><span className="flex items-center gap-2.5 text-[0.875rem]">{swatch && <Swatch stage={swatch} />}{name}</span></td>
      <td className={cn(num, 'text-foreground')}>{usd(t.costUsd)}</td>
      <td className={cn(num, 'text-muted-foreground')}>{pct(t.costUsd, whole)}%</td>
      <td className={num}>{toks(t, t.input)}</td>
      <td className={num}>{toks(t, t.output)}</td>
      <td className={num}>{toks(t, t.cacheRead)}</td>
      <td className={num}>{toks(t, t.cacheWrite)}</td>
      <td className={cn(num, 'text-muted-foreground')}>{t.calls}</td>
    </tr>
  );
}

function TotalsHead({ first }: { first: string }) {
  return (
    <thead>
      <tr>
        <th className={th}>{first}</th>
        <th className={cn(th, 'text-right')}>Cost</th>
        <th className={cn(th, 'text-right')}>Share</th>
        <th className={cn(th, 'text-right')}>Input</th>
        <th className={cn(th, 'text-right')}>Output</th>
        <th className={cn(th, 'text-right')}>Cache read</th>
        <th className={cn(th, 'text-right')}>Cache write</th>
        <th className={cn(th, 'text-right')}>Calls</th>
      </tr>
    </thead>
  );
}

const PAGE = 40;

export function UsageBoard({ u, site = false }: { u: UsageView; site?: boolean }) {
  // a website's Spec stage is its Plan
  const labelOf = (s: UsageStage) => (site && s === 'SPEC' ? 'Plan' : STAGE[s].label);
  const [all, setAll] = useState(false);
  const t = u.total;
  const rows = all ? u.entries : u.entries.slice(0, PAGE);
  const costOnly = u.entries.some((e) => !e.tokensKnown);
  const first = u.entries[u.entries.length - 1]?.at;
  return (
    <div className="space-y-10">
      <section aria-labelledby="spend-h" className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <h2 id="spend-h" className="studio-eyebrow">API-equivalent spend</h2>
          <p className="mt-2 text-[3.5rem] font-semibold leading-none tracking-tight">{usd(t.costUsd)}</p>
          <p className="mt-2.5 text-[0.9375rem] text-muted-foreground">
            {t.calls} model call{t.calls === 1 ? '' : 's'}{first ? <> since {new Date(first).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' })}</> : null}
          </p>
          {u.live && (
            <p className="mt-2 flex items-center gap-2 text-[0.875rem] text-foreground" role="status">
              <span className="relative flex size-2" aria-hidden>
                <span className="absolute inset-0 rounded-full bg-primary opacity-60 motion-safe:animate-ping" />
                <span className="relative size-2 rounded-full bg-primary" />
              </span>
              <span className="studio-num">+{usd(u.live.costUsd)}</span>
              <span className="text-muted-foreground">running now — {u.live.label}; it joins the ledger as each call finishes</span>
            </p>
          )}
        </div>
        <p className="max-w-sm text-[0.8125rem] leading-relaxed text-muted-foreground">
          What these calls would cost on the Anthropic API, as Claude’s own tools estimate it. On a Claude plan nothing is billed per token: this is how much of the work each stage took.
        </p>
      </section>

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border lg:grid-cols-4">
        <Tile label="Input tokens" value={toks(t, t.input)} note="New text sent to the model" />
        <Tile label="Output tokens" value={toks(t, t.output)} note="What the model wrote, thinking included" />
        <Tile label="Cache reads" value={toks(t, t.cacheRead)} note="Context re-read from cache, at a tenth of the price" />
        <Tile label="Cache writes" value={toks(t, t.cacheWrite)} note="Context stored in cache for the next turn" />
      </dl>

      <section aria-labelledby="stages-h" className="space-y-5">
        <div className="flex items-baseline justify-between gap-4">
          <h3 id="stages-h" className="studio-display text-[1.375rem]">Where it went</h3>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[0.75rem] text-muted-foreground" aria-label="Stages">
            {u.stages.map((s) => <li key={s.stage} className="flex items-center gap-1.5"><Swatch stage={s.stage} />{labelOf(s.stage)}</li>)}
          </ul>
        </div>
        {t.costUsd > 0 ? <StageBar stages={u.stages} total={t.costUsd} labelOf={labelOf} /> : <div className="h-7 rounded-[4px] bg-muted" />}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[44rem] border-b border-border">
            <TotalsHead first="Stage" />
            <tbody>{u.stages.map((s) => <TotalsRow key={s.stage} name={labelOf(s.stage)} t={s} whole={t.costUsd} swatch={s.stage} />)}</tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="models-h" className="space-y-4">
        <h3 id="models-h" className="studio-display text-[1.375rem]">By model</h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[44rem] border-b border-border">
            <TotalsHead first="Model" />
            <tbody>{u.models.map((m) => <TotalsRow key={m.model} name={modelName(m.model)} t={m} whole={t.costUsd} />)}</tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="calls-h" className="space-y-4">
        <div className="flex items-baseline justify-between gap-4">
          <h3 id="calls-h" className="studio-display text-[1.375rem]">Every call</h3>
          <span className="text-meta text-muted-foreground">Newest first</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[56rem] border-b border-border">
            <thead>
              <tr>
                <th className={th}>When</th>
                <th className={th}>What</th>
                <th className={th}>Model</th>
                <th className={cn(th, 'text-right')}>Input</th>
                <th className={cn(th, 'text-right')}>Output</th>
                <th className={cn(th, 'text-right')}>Cache read</th>
                <th className={cn(th, 'text-right')}>Cache write</th>
                <th className={cn(th, 'text-right')}>Cost</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id} className="border-t border-border align-top">
                  <td className="px-3 py-2.5 text-[0.8125rem] whitespace-nowrap text-muted-foreground" title={new Date(e.at).toLocaleString()}>{ago(e.at)}</td>
                  <td className="px-3 py-2.5">
                    <span className="flex items-center gap-2.5 text-[0.875rem]"><Swatch stage={e.stage} /><span className="min-w-0">{e.label}{!e.tokensKnown && <span className="text-faint"> *</span>}</span></span>
                  </td>
                  <td className="px-3 py-2.5 text-[0.8125rem] whitespace-nowrap text-muted-foreground">{e.tokensKnown ? modelName(e.model) : '—'}</td>
                  <td className={num}>{e.tokensKnown ? tokens(e.input) : '—'}</td>
                  <td className={num}>{e.tokensKnown ? tokens(e.output) : '—'}</td>
                  <td className={num}>{e.tokensKnown ? tokens(e.cacheRead) : '—'}</td>
                  <td className={num}>{e.tokensKnown ? tokens(e.cacheWrite) : '—'}</td>
                  <td className={cn(num, 'text-foreground')}>{usd(e.costUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          {costOnly ? <p className="text-[0.75rem] text-faint">* Recorded its cost only: it ran before Studio counted tokens, or stopped before it could report them. Tokens are counted for every call from now on.</p> : <span />}
          {u.entries.length > PAGE && (
            <button type="button" onClick={() => setAll((v) => !v)} className="text-sm text-foreground underline underline-offset-4">
              {all ? 'Show the latest only' : `Show all ${u.entries.length} calls`}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
