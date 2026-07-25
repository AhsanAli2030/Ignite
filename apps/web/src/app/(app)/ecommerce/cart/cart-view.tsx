'use client';

import * as React from 'react';
import Link from 'next/link';
import { CheckCircle2, Package, ShoppingCart, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Separator } from '@/components/ui/separator';
import { QuantitySelector } from '@/components/common/quantity-selector';
import { useMounted } from '@/lib/hooks';
import { selectCartSubtotal, useCartStore } from '@/components/ecommerce/cart.store';

const money = (n: number) => `$${n.toFixed(2)}`;
const FREE_SHIPPING_OVER = 100;
const SHIPPING = 8;
const TAX_RATE = 0.08;

export function CartView() {
  const mounted = useMounted();
  const lines = useCartStore((s) => s.lines);
  const subtotal = useCartStore(selectCartSubtotal);
  const setQty = useCartStore((s) => s.setQty);
  const remove = useCartStore((s) => s.remove);
  const clear = useCartStore((s) => s.clear);

  const [checkoutOpen, setCheckoutOpen] = React.useState(false);
  const [placed, setPlaced] = React.useState(false);

  // Guard the persisted store so SSR and first client render match.
  if (!mounted) {
    return <div className="flex h-64 items-center justify-center text-sm text-muted-foreground">Loading cart…</div>;
  }

  if (placed) {
    return (
      <Card className="items-center py-14 text-center">
        <CardContent className="flex flex-col items-center gap-3">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-success-soft text-success">
            <CheckCircle2 className="h-7 w-7" />
          </span>
          <h2 className="text-lg font-semibold">Order placed</h2>
          <p className="max-w-sm text-sm text-muted-foreground">
            Thanks for your order — a confirmation is on its way. This is a demo checkout, so no payment was taken.
          </p>
          <Button asChild variant="outline" className="mt-2">
            <Link href="/ecommerce/products">Continue shopping</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (lines.length === 0) {
    return (
      <Card className="items-center py-14 text-center">
        <CardContent className="flex flex-col items-center gap-3">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-muted text-faint">
            <ShoppingCart className="h-7 w-7" />
          </span>
          <h2 className="text-lg font-semibold">Your cart is empty</h2>
          <p className="max-w-sm text-sm text-muted-foreground">Add a few products and they’ll show up here.</p>
          <Button asChild className="mt-2">
            <Link href="/ecommerce/products">Browse products</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const shipping = subtotal >= FREE_SHIPPING_OVER ? 0 : SHIPPING;
  const tax = subtotal * TAX_RATE;
  const total = subtotal + shipping + tax;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      {/* line items */}
      <div className="space-y-3">
        {lines.map((l) => (
          <Card key={l.id} className="p-4">
            <div className="flex items-center gap-4">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-muted">
                <Package className="h-6 w-6 text-faint" strokeWidth={1.5} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{l.name}</p>
                <p className="mt-0.5 font-mono text-[11px] text-faint">{l.category}</p>
                <p className="mt-1 font-mono text-sm text-muted-foreground">{money(l.price)} each</p>
              </div>
              <QuantitySelector value={l.qty} onChange={(q) => setQty(l.id, q)} className="px-3 py-1.5" />
              <div className="w-20 text-right font-mono text-sm font-semibold tabular-nums">{money(l.price * l.qty)}</div>
              <Button variant="ghost" size="icon" aria-label={`Remove ${l.name}`} onClick={() => remove(l.id)} className="text-muted-foreground hover:text-danger">
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          </Card>
        ))}
        <div className="flex justify-end">
          <Button variant="ghost" size="sm" onClick={clear} className="text-muted-foreground hover:text-danger">
            Clear cart
          </Button>
        </div>
      </div>

      {/* summary */}
      <div>
        <Card className="sticky top-4">
          <CardHeader>
            <CardTitle className="text-base">Order summary</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-sm">
            <Row label="Subtotal" value={money(subtotal)} />
            <Row label="Shipping" value={shipping === 0 ? <Badge className="bg-success-soft text-success">Free</Badge> : money(shipping)} />
            <Row label="Tax (8%)" value={money(tax)} />
            <Separator className="my-1" />
            <Row label={<span className="font-semibold text-foreground">Total</span>} value={<span className="text-lg font-semibold">{money(total)}</span>} />
            <Button className="mt-2 w-full" onClick={() => setCheckoutOpen(true)}>
              Proceed to checkout
            </Button>
            {shipping > 0 && (
              <p className="text-center text-[11px] text-faint">Add {money(FREE_SHIPPING_OVER - subtotal)} more for free shipping</p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* checkout confirm */}
      <Dialog open={checkoutOpen} onOpenChange={setCheckoutOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Checkout</DialogTitle>
            <DialogDescription>Review your order before placing it. This is a demo — no payment is taken.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2 text-sm">
            <Row label={`Items (${lines.reduce((n, l) => n + l.qty, 0)})`} value={money(subtotal)} />
            <Row label="Shipping" value={shipping === 0 ? 'Free' : money(shipping)} />
            <Row label="Tax" value={money(tax)} />
            <Separator className="my-1" />
            <Row label={<span className="font-semibold text-foreground">Total</span>} value={<span className="font-semibold">{money(total)}</span>} />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setCheckoutOpen(false)}>
              Keep shopping
            </Button>
            <Button
              onClick={() => {
                clear();
                setCheckoutOpen(false);
                setPlaced(true);
              }}
            >
              Place order
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Row({ label, value }: { label: React.ReactNode; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-mono tabular-nums text-foreground">{value}</span>
    </div>
  );
}
