/**
 * Cart Sheet — the header cart icon opens a slide-in panel (shadcn Sheet,
 * right side) with the live cart: editable line items, order summary, and a
 * demo checkout. Mirrors the /ecommerce/cart page but stays in context.
 */

'use client';

import * as React from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { Package, ShoppingBag, ShoppingCart, Trash2 } from 'lucide-react';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { ScrollArea } from '@/components/ui/scroll-area';
import { QuantitySelector } from '@/components/common/quantity-selector';
import { useMounted } from '@/lib/hooks';
import { selectCartCount, selectCartSubtotal, useCartStore } from '@/components/ecommerce/cart.store';

const money = (n: number) => `$${n.toFixed(2)}`;
const FREE_SHIPPING_OVER = 100;
const SHIPPING = 8;
const TAX_RATE = 0.08;

export function CartSheet({ triggerClassName }: { triggerClassName?: string }) {
  const mounted = useMounted();
  const [open, setOpen] = React.useState(false);
  const lines = useCartStore((s) => s.lines);
  const count = useCartStore(selectCartCount);
  const subtotal = useCartStore(selectCartSubtotal);
  const setQty = useCartStore((s) => s.setQty);
  const remove = useCartStore((s) => s.remove);
  const clear = useCartStore((s) => s.clear);

  const shipping = subtotal >= FREE_SHIPPING_OVER ? 0 : SHIPPING;
  const tax = subtotal * TAX_RATE;
  const total = subtotal + shipping + tax;

  const checkout = () => {
    clear();
    setOpen(false);
    toast.success('Order placed', { description: 'Demo checkout — no payment was taken.' });
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Cart" className={`relative ${triggerClassName ?? ''}`}>
          <ShoppingBag className="h-[18px] w-[18px]" strokeWidth={1.75} />
          {mounted && count > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
              {count > 99 ? '99+' : count}
            </span>
          )}
        </Button>
      </SheetTrigger>

      <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-md">
        <SheetHeader className="p-5 pb-3">
          <SheetTitle className="flex items-center gap-2">
            <ShoppingBag className="h-5 w-5" />
            Cart
            {mounted && count > 0 && <span className="font-mono text-sm font-normal text-muted-foreground">· {count}</span>}
          </SheetTitle>
        </SheetHeader>

        {!mounted ? null : lines.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-muted text-faint">
              <ShoppingCart className="h-7 w-7" />
            </span>
            <p className="text-sm text-muted-foreground">Your cart is empty.</p>
            <SheetClose asChild>
              <Button asChild variant="outline" className="mt-1">
                <Link href="/ecommerce/products">Browse products</Link>
              </Button>
            </SheetClose>
          </div>
        ) : (
          <>
            <ScrollArea className="flex-1">
              <div className="space-y-3 px-5 py-3">
                {lines.map((l) => (
                  <div key={l.id} className="flex items-center gap-3">
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-muted">
                      <Package className="h-5 w-5 text-faint" strokeWidth={1.5} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{l.name}</p>
                      <p className="mt-0.5 font-mono text-[11px] text-faint">{money(l.price)} each</p>
                      <div className="mt-1.5">
                        <QuantitySelector value={l.qty} onChange={(q) => setQty(l.id, q)} className="px-2.5 py-1" />
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <span className="font-mono text-sm font-semibold tabular-nums">{money(l.price * l.qty)}</span>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove ${l.name}`}
                        onClick={() => remove(l.id)}
                        className="h-7 w-7 text-muted-foreground hover:text-danger"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </ScrollArea>

            <SheetFooter className="mt-auto gap-0 border-t border-border p-5">
              <div className="space-y-2 text-sm">
                <Row label="Subtotal" value={money(subtotal)} />
                <Row label="Shipping" value={shipping === 0 ? <Badge className="bg-success-soft text-success">Free</Badge> : money(shipping)} />
                <Row label="Tax (8%)" value={money(tax)} />
                <Separator className="my-1" />
                <Row
                  label={<span className="font-semibold text-foreground">Total</span>}
                  value={<span className="text-lg font-semibold">{money(total)}</span>}
                />
              </div>
              <div className="mt-4 flex gap-2">
                <SheetClose asChild>
                  <Button asChild variant="outline" className="flex-1">
                    <Link href="/ecommerce/cart">View cart</Link>
                  </Button>
                </SheetClose>
                <Button className="flex-1" onClick={checkout}>
                  Checkout
                </Button>
              </div>
              {shipping > 0 && (
                <p className="mt-2 text-center text-[11px] text-faint">
                  Add {money(FREE_SHIPPING_OVER - subtotal)} more for free shipping
                </p>
              )}
            </SheetFooter>
          </>
        )}
      </SheetContent>
    </Sheet>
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
