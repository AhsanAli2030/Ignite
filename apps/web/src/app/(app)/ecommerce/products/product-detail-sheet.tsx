'use client';

import * as React from 'react';
import { Package, ShoppingCart, Trash2 } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetFooter } from '@/components/ui/sheet';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { QuantitySelector } from '@/components/common/quantity-selector';
import { useCartStore } from '@/components/ecommerce/cart.store';
import { formatCents, type ApiProduct } from '@/components/ecommerce/ecommerce.service';
import { cn } from '@/lib/utils';

type Stock = 'In stock' | 'Low' | 'Out';
const stockVariant: Record<Stock, string> = {
  'In stock': 'bg-success-soft text-success',
  Low: 'bg-warning-soft text-warning',
  Out: 'bg-danger-soft text-danger',
};
function stockLabel(stock: number): Stock {
  if (stock <= 0) return 'Out';
  if (stock <= 5) return 'Low';
  return 'In stock';
}

function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-mono">{children}</span>
    </div>
  );
}

export function ProductDetailSheet({
  product,
  onOpenChange,
}: {
  product: ApiProduct | null;
  onOpenChange: (open: boolean) => void;
}) {
  const line = useCartStore((s) => (product ? s.lines.find((l) => l.id === product.id) : undefined));
  const add = useCartStore((s) => s.add);
  const setQty = useCartStore((s) => s.setQty);
  const remove = useCartStore((s) => s.remove);

  const stock = product ? stockLabel(product.stock) : 'Out';
  const soldOut = stock === 'Out';

  return (
    <Sheet open={product !== null} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-md">
        {product && (
          <>
            <SheetHeader className="p-5 pb-3">
              <SheetTitle className="pr-8 text-lg">{product.name}</SheetTitle>
              <p className="font-mono text-[11px] text-faint">{product.sku}</p>
            </SheetHeader>

            <div className="px-5">
              <div className="flex aspect-video items-center justify-center rounded-lg border border-border bg-muted">
                <Package className="h-12 w-12 text-faint" strokeWidth={1.5} />
              </div>
            </div>

            <div className="px-5 py-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="font-mono text-2xl font-semibold tracking-tight">{formatCents(product.priceCents)}</span>
                <Badge className={cn('border-transparent', stockVariant[stock])}>{stock}</Badge>
              </div>
              <Separator />
              <DetailRow label="Category">{product.category ?? 'Uncategorized'}</DetailRow>
              <Separator />
              <DetailRow label="On hand">{product.stock} units</DetailRow>
              <Separator />
              <DetailRow label="SKU">{product.sku}</DetailRow>
            </div>

            <SheetFooter className="mt-auto border-t border-border p-5">
              {line ? (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm text-muted-foreground">In cart</span>
                  <div className="flex items-center gap-2">
                    <QuantitySelector value={line.qty} onChange={(q) => setQty(product.id, q)} className="px-3 py-1.5" />
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove ${product.name} from cart`}
                      onClick={() => remove(product.id)}
                      className="text-muted-foreground hover:text-danger"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ) : (
                <Button
                  variant={soldOut ? 'outline' : 'default'}
                  className="w-full gap-1.5"
                  disabled={soldOut}
                  onClick={() =>
                    add({ id: product.id, name: product.name, category: product.category ?? 'Uncategorized', price: product.priceCents / 100 })
                  }
                >
                  {soldOut ? (
                    'Out of stock'
                  ) : (
                    <>
                      <ShoppingCart className="h-4 w-4" />
                      Add to cart
                    </>
                  )}
                </Button>
              )}
            </SheetFooter>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
