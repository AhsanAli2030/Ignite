'use client';

import { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useCartStore } from './cart.store';
import type { ResolvedCartLine } from './cart-panel';

const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;

export interface PlacedOrder {
  orderNumber: string;
  totalCents: number;
}

/**
 * Checkout.
 *
 * The form collects who and where — never what anything costs. The request it
 * sends carries `{ variantId, quantity }` and contact details, and the server
 * resolves every price inside the write transaction. The summary shown here is
 * an estimate over prices the API just returned, and it says so: the order
 * total is whatever the server computes, and it is only shown once the order
 * actually exists.
 *
 * A guest needs no account. Registration exists to give a returning shopper
 * their history, not to gate a purchase.
 */
export function CheckoutForm({
  lines,
  onPlace,
}: {
  lines: ResolvedCartLine[];
  onPlace: (body: {
    contact: { email: string; name: string };
    address?: { line1: string; line2?: string; city: string; postcode: string; country: string };
    items: { variantId: string; quantity: number }[];
  }) => Promise<PlacedOrder>;
}) {
  const clear = useCartStore((s) => s.clear);
  const [placed, setPlaced] = useState<PlacedOrder | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '',
    email: '',
    line1: '',
    city: '',
    postcode: '',
    country: '',
  });

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const estimate = lines.reduce((sum, l) => sum + l.variant.priceCents * l.qty, 0);
  const canPlace = form.name.trim() !== '' && form.email.trim() !== '' && lines.length > 0;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canPlace || busy) return;
    setBusy(true);
    setError(null);
    try {
      const order = await onPlace({
        contact: { email: form.email.trim(), name: form.name.trim() },
        ...(form.line1.trim()
          ? {
              address: {
                line1: form.line1.trim(),
                city: form.city.trim(),
                postcode: form.postcode.trim(),
                country: form.country.trim(),
              },
            }
          : {}),
        items: lines.map((l) => ({ variantId: l.variantId, quantity: l.qty })),
      });
      // Only clear once the server has confirmed — a failed checkout must not
      // cost the shopper their basket.
      clear();
      setPlaced(order);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (placed) {
    return (
      <div className="mx-auto max-w-md py-16 text-center">
        <CheckCircle2 className="mx-auto h-10 w-10 text-success" aria-hidden />
        <h1 className="mt-4 text-xl font-semibold text-foreground">Order placed</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Reference <span className="font-mono text-foreground">{placed.orderNumber}</span>
        </p>
        <p className="mt-3 text-2xl font-semibold tabular-nums text-foreground">
          {money(placed.totalCents)}
        </p>
        <Button asChild variant="outline" className="mt-6">
          <Link href="/shop">Continue shopping</Link>
        </Button>
      </div>
    );
  }

  if (lines.length === 0) {
    return (
      <div className="py-16 text-center">
        <p className="text-sm text-muted-foreground">Your cart is empty.</p>
        <Button asChild variant="outline" className="mt-4">
          <Link href="/shop">Continue shopping</Link>
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="grid gap-8 lg:grid-cols-[1fr_320px]">
      <div className="space-y-6">
        <section className="space-y-3">
          <h2 className="text-sm font-medium text-foreground">Contact</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name" value={form.name} onChange={set('name')} required autoComplete="name" />
            <Field label="Email" value={form.email} onChange={set('email')} required type="email" autoComplete="email" />
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-sm font-medium text-foreground">Delivery address</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Field label="Address" value={form.line1} onChange={set('line1')} autoComplete="address-line1" />
            </div>
            <Field label="City" value={form.city} onChange={set('city')} autoComplete="address-level2" />
            <Field label="Postcode" value={form.postcode} onChange={set('postcode')} autoComplete="postal-code" />
            <Field label="Country" value={form.country} onChange={set('country')} autoComplete="country-name" />
          </div>
        </section>

        {error && <p className="text-sm text-danger">{error}</p>}
      </div>

      <aside className="h-fit space-y-3 rounded-lg border border-border bg-card p-5 shadow-[var(--shadow-sm)]">
        <ul className="space-y-2 text-sm">
          {lines.map((l) => (
            <li key={l.variantId} className="flex justify-between gap-3">
              <span className="min-w-0 truncate text-muted-foreground">
                {l.qty} × {l.variant.productTitle}
              </span>
              <span className="tabular-nums text-foreground">{money(l.variant.priceCents * l.qty)}</span>
            </li>
          ))}
        </ul>
        <div className="flex items-baseline justify-between border-t border-border pt-3">
          <span className="text-sm text-muted-foreground">Estimate</span>
          <span className="text-lg font-semibold tabular-nums text-foreground">{money(estimate)}</span>
        </div>
        <p className="text-xs text-muted-foreground">
          The final total is calculated when the order is placed.
        </p>
        <Button type="submit" size="lg" className="w-full gap-2" disabled={!canPlace || busy}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          {busy ? 'Placing…' : 'Place order'}
        </Button>
      </aside>
    </form>
  );
}

function Field({
  label,
  ...props
}: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <Input {...props} />
    </label>
  );
}
