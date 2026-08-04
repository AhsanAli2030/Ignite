'use client';

import { useState } from 'react';
import { Check, ShoppingBag } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { uploadUrl } from '@/components/form';
import { useCartStore } from './cart.store';

export interface ShopVariant {
  id: string;
  label?: string | null;
  priceCents: number;
  stock?: number | null;
}

export interface ShopProductDetail {
  id: string;
  title: string;
  slug: string;
  image?: string | null;
  description?: string | null;
  variants: ShopVariant[];
}

const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;

/**
 * One product: photograph, description, variant picker, add to cart.
 *
 * The price shown is always the selected variant's CURRENT price as the API
 * just returned it. Nothing here is remembered — adding to the cart stores an
 * id and a quantity, and the price is looked up again everywhere it matters,
 * including at checkout where it is the only figure that counts.
 */
export function ProductDetail({ product }: { product: ShopProductDetail }) {
  const inStock = product.variants.filter((v) => v.stock == null || v.stock > 0);
  const [selectedId, setSelectedId] = useState(inStock[0]?.id ?? product.variants[0]?.id);
  const [added, setAdded] = useState(false);
  const add = useCartStore((s) => s.add);

  const selected = product.variants.find((v) => v.id === selectedId);
  const soldOut = selected != null && selected.stock != null && selected.stock <= 0;

  const onAdd = () => {
    if (!selected || soldOut) return;
    add(selected.id, 1);
    setAdded(true);
    window.setTimeout(() => setAdded(false), 1600);
  };

  return (
    <div className="grid gap-8 md:grid-cols-2 md:gap-12">
      <div className="aspect-square overflow-hidden rounded-xl border border-border bg-muted">
        {product.image ? (
          // eslint-disable-next-line @next/next/no-img-element -- proxied, non-static
          <img src={uploadUrl(product.image)} alt={product.title} className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-muted-foreground">No image</div>
        )}
      </div>

      <div className="flex flex-col gap-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">{product.title}</h1>
          {selected && (
            <p className="mt-1 text-xl tabular-nums text-foreground">{money(selected.priceCents)}</p>
          )}
        </div>

        {product.description && (
          <p className="whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
            {product.description}
          </p>
        )}

        {product.variants.length > 1 && (
          <div className="space-y-2">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Options</p>
            <div className="flex flex-wrap gap-2">
              {product.variants.map((v) => {
                const out = v.stock != null && v.stock <= 0;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setSelectedId(v.id)}
                    disabled={out}
                    className={cn(
                      'rounded-md border px-3 py-1.5 text-sm transition-colors',
                      v.id === selectedId
                        ? 'border-foreground bg-foreground text-background'
                        : 'border-border text-foreground hover:border-foreground/40',
                      out && 'cursor-not-allowed text-muted-foreground line-through opacity-60',
                    )}
                  >
                    {v.label ?? money(v.priceCents)}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex items-center gap-3">
          <Button onClick={onAdd} disabled={!selected || soldOut} size="lg" className="gap-2">
            {added ? <Check className="h-4 w-4" aria-hidden /> : <ShoppingBag className="h-4 w-4" aria-hidden />}
            {soldOut ? 'Sold out' : added ? 'Added' : 'Add to cart'}
          </Button>
          {selected?.stock != null && selected.stock > 0 && selected.stock <= 5 && (
            <span className="text-sm text-warning">Only {selected.stock} left</span>
          )}
        </div>
      </div>
    </div>
  );
}
