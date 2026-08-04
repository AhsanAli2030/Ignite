'use client';

import Link from 'next/link';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { uploadUrl } from '@/components/form';
import { useCartStore } from './cart.store';
import type { ShopVariant } from './product-detail';

/** A cart line joined to the variant the API just returned for it. */
export interface ResolvedCartLine {
  variantId: string;
  qty: number;
  variant: ShopVariant & { productTitle: string; productSlug: string; image?: string | null };
}

const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;

/**
 * The cart, rendered from rows the page resolved by id.
 *
 * The subtotal here is arithmetic over prices the API just returned, and it is
 * labelled as an estimate for the same reason the line-items editor shows no
 * order total: shipping, tax and any discount rule live on the server, and a
 * page that guessed at them would be quoting a number nobody has to honour.
 *
 * A line whose variant no longer resolves is dropped rather than shown — the
 * cart holds intent, and an intent to buy something that no longer exists is
 * not one anyone can act on.
 */
export function CartPanel({
  lines,
  loading = false,
}: {
  lines: ResolvedCartLine[];
  loading?: boolean;
}) {
  const setQty = useCartStore((s) => s.setQty);
  const remove = useCartStore((s) => s.remove);

  if (loading) {
    return (
      <div className="space-y-3" aria-hidden>
        {[0, 1].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-lg bg-muted" />
        ))}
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

  const subtotal = lines.reduce((sum, l) => sum + l.variant.priceCents * l.qty, 0);

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
      <ul className="divide-y divide-border">
        {lines.map((line) => (
          <li key={line.variantId} className="flex gap-4 py-4">
            <Link
              href={`/shop/p/${line.variant.productSlug}`}
              className="h-20 w-20 shrink-0 overflow-hidden rounded-md border border-border bg-muted"
            >
              {line.variant.image ? (
                // eslint-disable-next-line @next/next/no-img-element -- proxied, non-static
                <img src={uploadUrl(line.variant.image)} alt={line.variant.productTitle} className="h-full w-full object-cover" />
              ) : null}
            </Link>

            <div className="min-w-0 flex-1">
              <Link href={`/shop/p/${line.variant.productSlug}`} className="text-sm font-medium text-foreground hover:underline">
                {line.variant.productTitle}
              </Link>
              {line.variant.label && <p className="text-xs text-muted-foreground">{line.variant.label}</p>}
              <p className="mt-1 text-sm tabular-nums text-muted-foreground">{money(line.variant.priceCents)}</p>
            </div>

            <div className="flex flex-col items-end justify-between">
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  aria-label={`Decrease quantity of ${line.variant.productTitle}`}
                  onClick={() => setQty(line.variantId, line.qty - 1)}
                >
                  <Minus className="h-3.5 w-3.5" aria-hidden />
                </Button>
                <span className="w-6 text-center text-sm tabular-nums">{line.qty}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  aria-label={`Increase quantity of ${line.variant.productTitle}`}
                  onClick={() => setQty(line.variantId, line.qty + 1)}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden />
                </Button>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-muted-foreground hover:text-danger"
                aria-label={`Remove ${line.variant.productTitle}`}
                onClick={() => remove(line.variantId)}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden />
              </Button>
            </div>
          </li>
        ))}
      </ul>

      <aside className="h-fit rounded-lg border border-border bg-card p-5 shadow-[var(--shadow-sm)]">
        <div className="flex items-baseline justify-between">
          <span className="text-sm text-muted-foreground">Subtotal</span>
          <span className="text-lg font-semibold tabular-nums text-foreground">{money(subtotal)}</span>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          Shipping and tax are calculated at checkout.
        </p>
        <Button asChild size="lg" className="mt-4 w-full">
          <Link href="/shop/checkout">Checkout</Link>
        </Button>
      </aside>
    </div>
  );
}
