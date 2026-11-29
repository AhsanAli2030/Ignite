'use client';

/**
 * Kit element `priceSummary`: a stay's price, itemised — nights × rate, the weekly or monthly discount, cleaning,
 * extra guests, the service fee and taxes, then the total — quoted live by the server as the dates and the party
 * change, or read from a booking that stored its breakdown (a receipt). The host's view shows their fee and payout.
 */
import * as React from 'react';
import { ChevronDownIcon, InfoIcon } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { cn } from '@/lib/utils';
import { money, numOf, part, toDay, type ElBase } from './el-kit';
import { api, type StayQuote } from './api';
import { t, tn } from './text';
import { SPEC } from './spec';
import type { ViewRow } from './view-hooks';

interface Line {
  key: string;
  label: string;
  amount: number;
  tip?: string;
  discount?: boolean;
}

/**
 * Any record with a money `total` (an order, a booking with a pre-order): its money parts in order, then the total.
 * The receipt only knew a stay's quote (`totalCents`, `nightlyCents` …), so a booking's slip read "Total £0.00" under a
 * £198.20 pre-order (QA 2026-11-29).
 */
const PARTS: [RegExp, boolean][] = [
  [/^(subtotal|itemsTotal|lineTotal|goods|amount)$/i, false],
  [/discount|voucher|coupon|credit/i, true],
  [/service(Charge|Fee)?$|fee$|surcharge/i, false],
  [/delivery|shipping|postage/i, false],
  [/tip|gratuity/i, false],
  [/tax|vat|gst/i, false],
  [/deposit(Paid)?$|paid$/i, true],
];
function recordLines(q: Record<string, unknown>): { lines: Line[]; total: number; totalLabel: string } | null {
  if (q.totalCents !== undefined || q.nights !== undefined || q.total === undefined || q.total === null || Number.isNaN(Number(q.total))) return null;
  const lines: Line[] = [];
  const label = (k: string) => Object.values(SPEC.entities).map((e) => e.fields[k]?.label).find(Boolean) ?? k.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());
  for (const [re, minus] of PARTS) {
    for (const k of Object.keys(q)) {
      if (k === 'total' || !re.test(k) || lines.some((l) => l.key === k)) continue;
      const v = Number(q[k]);
      if (!v || Number.isNaN(v)) continue;
      lines.push({ key: k, label: label(k), amount: minus ? -Math.abs(v) : v, discount: minus });
    }
  }
  return { lines, total: Number(q.total), totalLabel: t('el.price.total') };
}

function linesOf(q: Partial<StayQuote> & Record<string, unknown>, payout: boolean): { lines: Line[]; total: number; totalLabel: string } {
  const own = recordLines(q);
  if (own) return own;
  const nights = numOf(q.nights);
  const nightly = numOf(q.nightlyCents) || (nights ? Math.round(numOf(q.subtotalCents) / nights) : 0);
  const lines: Line[] = [];
  if (nights) lines.push({ key: 'nights', label: tn('el.price.nights', nights, { rate: money(nightly) }), amount: numOf(q.subtotalCents) });
  if (numOf(q.discountCents)) {
    lines.push({
      key: 'discount',
      label: q.discountKind === 'monthly' ? t('el.price.monthly', { pct: String(q.discountPct ?? '') }) : t('el.price.weekly', { pct: String(q.discountPct ?? '') }),
      amount: -numOf(q.discountCents),
      discount: true,
    });
  }
  if (numOf(q.cleaningCents)) lines.push({ key: 'cleaning', label: t('el.price.cleaning'), amount: numOf(q.cleaningCents), tip: t('el.price.cleaningTip') });
  if (numOf(q.extraGuestCents)) lines.push({ key: 'extra', label: t('el.price.extraGuests'), amount: numOf(q.extraGuestCents) });
  if (payout) {
    if (numOf(q.hostFeeCents)) lines.push({ key: 'hostFee', label: t('el.price.hostFee'), amount: -numOf(q.hostFeeCents), tip: t('el.price.hostFeeTip') });
    return { lines, total: numOf(q.payoutCents), totalLabel: t('el.price.payout') };
  }
  if (numOf(q.guestFeeCents)) lines.push({ key: 'fee', label: t('el.price.serviceFee'), amount: numOf(q.guestFeeCents), tip: t('el.price.serviceFeeTip') });
  if (numOf(q.taxCents)) lines.push({ key: 'tax', label: t('el.price.taxes'), amount: numOf(q.taxCents) });
  return { lines, total: numOf(q.totalCents), totalLabel: t('el.price.total') };
}

function Tip({ text }: { text: string }) {
  const [open, setOpen] = React.useState(false);
  return (
    <span className="relative inline-flex">
      <button
        type="button"
        aria-label={text}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        onBlur={() => setOpen(false)}
        className="inline-flex size-5 items-center justify-center rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <InfoIcon aria-hidden className="size-3.5" />
      </button>
      {open ? (
        <span role="tooltip" className="absolute bottom-full start-1/2 z-20 mb-2 w-56 -translate-x-1/2 rounded-xl bg-[var(--sel,var(--foreground))] px-3 py-2 text-xs text-[var(--sel-fg,var(--background))] shadow-lg rtl:translate-x-1/2">
          {text}
        </span>
      ) : null}
    </span>
  );
}

export function ElPriceSummary({
  listing,
  checkIn,
  checkOut,
  guests,
  record,
  note,
  payout = false,
  variant = 'full',
  studio,
  parts,
  className,
}: ElBase & { listing?: unknown; checkIn?: unknown; checkOut?: unknown; guests?: unknown; record?: unknown; note?: string; payout?: boolean }) {
  const id = listing && typeof listing === 'object' ? String((listing as ViewRow).id ?? '') : listing ? String(listing) : '';
  const a = toDay(checkIn);
  const b = toDay(checkOut);
  const party = guests === undefined || guests === null || guests === '' ? undefined : Math.max(1, numOf(guests, 1));
  const live = !record && !!id;
  const q = useQuery({
    queryKey: ['stay-quote', id, a, b, party],
    queryFn: () => api.stayQuote({ listing: id, checkIn: a, checkOut: b, guests: party }),
    enabled: live && !!a && !!b,
    placeholderData: (prev) => prev,
    staleTime: 15_000,
  });
  const [open, setOpen] = React.useState(variant !== 'compact' && variant !== 'inline');
  const data = (record ?? q.data) as (Partial<StayQuote> & Record<string, unknown>) | undefined;
  if (live && (!a || !b)) {
    return (
      <p {...part('price', 'note', parts, cn('text-sm text-muted-foreground', className), 'empty')} data-studio={studio}>
        {t('el.price.addDates')}
      </p>
    );
  }
  if (live && q.isLoading) {
    return (
      <div aria-busy data-variant={variant} {...part('price', 'root', parts, cn('grid gap-3', className), 'loading')} data-studio={studio}>
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex justify-between gap-4">
            <span className="h-4 w-2/5 animate-pulse rounded bg-muted" />
            <span className="h-4 w-16 animate-pulse rounded bg-muted" />
          </div>
        ))}
      </div>
    );
  }
  if (live && q.data && !q.data.ok) {
    return (
      <p role="status" {...part('price', 'problem', parts, cn('rounded-xl bg-warning-soft px-4 py-3 text-sm text-warning', className), 'problem')} data-studio={studio}>
        {q.data.problem}
      </p>
    );
  }
  if (!data) return null;
  const { lines, total, totalLabel } = linesOf(data, payout);
  const receipt = variant === 'receipt';
  const rows = (
    <dl className={cn('grid', receipt ? 'gap-2 font-mono text-[13px]' : 'gap-3')}>
      {lines.map((l) => (
        <div key={l.key} {...part('price', l.discount ? 'discount' : 'row', parts, cn('flex items-start justify-between text-sm', receipt ? 'items-baseline gap-0' : 'gap-4'))}>
          <dt {...part('price', 'label', parts, cn('flex items-center gap-1', l.discount ? 'text-success' : 'text-foreground', !receipt && 'underline decoration-border underline-offset-4'))}>
            {l.label}
            {l.tip ? <Tip text={l.tip} /> : null}
          </dt>
          {receipt ? <span aria-hidden className="mx-2 min-w-6 flex-1 border-b border-dotted border-border-strong" /> : null}
          <dd {...part('price', 'amount', parts, cn('shrink-0 tabular-nums', l.discount ? 'text-success' : 'text-foreground'))}>
            {l.amount < 0 ? `−${money(-l.amount)}` : money(l.amount)}
          </dd>
        </div>
      ))}
    </dl>
  );
  if (variant === 'inline') {
    // one line: the total, and the breakdown behind a button
    return (
      <div data-variant={variant} {...part('price', 'root', parts, cn('relative flex flex-wrap items-baseline gap-x-3 gap-y-1', className), q.isFetching ? 'updating' : 'ready')}>
        <span aria-live="polite" {...part('price', 'total', parts, 'inline-flex items-baseline gap-2 text-foreground')}>
          <span className="text-sm text-muted-foreground">{totalLabel}</span>
          <span className="text-xl font-semibold tabular-nums ds-display">{money(total)}</span>
        </span>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          {...part('price', 'details', parts, 'inline-flex items-center gap-1 text-sm font-medium text-foreground underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring')}
        >
          {open ? t('el.price.hideDetails') : t('el.price.showDetails')}
          <ChevronDownIcon aria-hidden className={cn('size-4 transition-transform', open && 'rotate-180')} />
        </button>
        {open ? <div className="absolute start-0 top-full z-20 mt-2 w-[min(22rem,90vw)] rounded-2xl border border-border bg-popover p-4 shadow-lg">{rows}</div> : null}
      </div>
    );
  }
  if (receipt) {
    // a till receipt: dotted leaders to each amount, the total on its own band at the foot
    return (
      <div data-variant={variant} {...part('price', 'root', parts, cn('grid gap-4 overflow-hidden rounded-xl border border-dashed border-border-strong bg-card px-5 pt-5', className), q.isFetching ? 'updating' : 'ready')}>
        {rows}
        <div aria-live="polite" {...part('price', 'total', parts, '-mx-5 flex items-center justify-between gap-4 bg-[var(--sel,var(--foreground))] px-5 py-3 font-mono text-base font-semibold text-[var(--sel-fg,var(--background))]')}>
          <span>{totalLabel}</span>
          <span className="tabular-nums">{money(total)}</span>
        </div>
        {note ? <p {...part('price', 'note', parts, 'pb-4 text-center text-sm text-muted-foreground')}>{note}</p> : null}
      </div>
    );
  }
  return (
    <div data-variant={variant} {...part('price', 'root', parts, cn('grid gap-4', className), q.isFetching ? 'updating' : 'ready')} data-studio={studio}>
      {variant === 'compact' ? (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          {...part('price', 'details', parts, 'inline-flex items-center gap-1.5 justify-self-start text-sm font-semibold text-foreground underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring')}
        >
          {open ? t('el.price.hideDetails') : t('el.price.showDetails')}
          <ChevronDownIcon aria-hidden className={cn('size-4 transition-transform', open && 'rotate-180')} />
        </button>
      ) : null}
      {open ? rows : null}
      <div aria-live="polite" {...part('price', 'total', parts, cn('flex items-center justify-between gap-4 text-base font-semibold text-foreground', open && 'border-t border-border pt-4'))}>
        <span>{totalLabel}</span>
        <span className="tabular-nums">{money(total)}</span>
      </div>
      {numOf((data as Record<string, unknown>).refundCents) ? (
        <div className="flex items-center justify-between gap-4 text-sm text-success">
          <span>{t('el.price.refund')}</span>
          <span className="tabular-nums">{money(numOf((data as Record<string, unknown>).refundCents))}</span>
        </div>
      ) : null}
      {note ? <p {...part('price', 'note', parts, 'text-center text-sm text-muted-foreground')}>{note}</p> : null}
    </div>
  );
}
