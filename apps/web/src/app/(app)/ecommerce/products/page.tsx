'use client';

import * as React from 'react';
import { Loader2, Package, Plus, Search, ShoppingCart, Trash2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { QuantitySelector } from '@/components/common/quantity-selector';
import { useCartStore } from '@/components/ecommerce/cart.store';
import { ecommerceService, formatCents, type ApiProduct } from '@/components/ecommerce/ecommerce.service';
import { cn } from '@/lib/utils';
import { ProductDetailSheet } from './product-detail-sheet';

type Stock = 'In stock' | 'Low' | 'Out';
const stockVariant: Record<Stock, string> = {
  'In stock': 'bg-success-soft text-success',
  Low: 'bg-warning-soft text-warning',
  Out: 'bg-danger-soft text-danger',
};

/** Derive the storefront badge from on-hand stock. */
function stockLabel(stock: number): Stock {
  if (stock <= 0) return 'Out';
  if (stock <= 5) return 'Low';
  return 'In stock';
}

export default function ProductsPage() {
  const [products, setProducts] = React.useState<ApiProduct[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [category, setCategory] = React.useState('All');
  const [selected, setSelected] = React.useState<ApiProduct | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    ecommerceService
      .getProducts()
      .then((data) => !cancelled && setProducts(data))
      .catch(() => !cancelled && setError(true))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const categories = React.useMemo(() => {
    const names = new Set<string>();
    for (const p of products) if (p.category) names.add(p.category);
    return ['All', ...[...names].sort()];
  }, [products]);

  const filtered = products.filter((p) => {
    const matchesQuery = p.name.toLowerCase().includes(query.trim().toLowerCase());
    const matchesCategory = category === 'All' || p.category === category;
    return matchesQuery && matchesCategory;
  });

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
      <div className="mb-6">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-faint">APPS · CATALOG</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Products</h1>
        <p className="mt-1 text-sm text-muted-foreground">Browse and manage your product catalog.</p>
      </div>

      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search products…"
            className="pl-9"
          />
        </div>
        <Select value={category} onValueChange={setCategory}>
          <SelectTrigger className="w-full sm:w-48">
            <SelectValue placeholder="Category" />
          </SelectTrigger>
          <SelectContent>
            {categories.map((c) => (
              <SelectItem key={c} value={c}>{c}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button className="sm:ml-auto">
          <Plus className="h-4 w-4" />
          Add product
        </Button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-24 text-muted-foreground">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      ) : error ? (
        <div className="rounded-xl border border-dashed border-border py-16 text-center">
          <p className="text-sm text-muted-foreground">Couldn’t load products. Is the API running?</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border py-16 text-center">
          <p className="text-sm text-muted-foreground">No products match your filters.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((p) => (
            <ProductCard key={p.id} product={p} onOpen={() => setSelected(p)} />
          ))}
        </div>
      )}

      <ProductDetailSheet product={selected} onOpenChange={(o) => !o && setSelected(null)} />
    </div>
  );
}

function ProductCard({ product: p, onOpen }: { product: ApiProduct; onOpen: () => void }) {
  const line = useCartStore((s) => s.lines.find((l) => l.id === p.id));
  const add = useCartStore((s) => s.add);
  const setQty = useCartStore((s) => s.setQty);
  const remove = useCartStore((s) => s.remove);
  const stock = stockLabel(p.stock);
  const soldOut = stock === 'Out';

  return (
    <Card
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen();
        }
      }}
      className="cursor-pointer gap-0 overflow-hidden p-0 shadow-[var(--shadow-sm)] transition-shadow hover:shadow-[var(--shadow-lift)] focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
    >
      <div className="flex aspect-video items-center justify-center bg-muted">
        <Package className="h-10 w-10 text-faint" strokeWidth={1.5} />
      </div>
      <div className="p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{p.name}</p>
            <p className="mt-0.5 font-mono text-[11px] text-faint">{p.category ?? 'Uncategorized'}</p>
          </div>
          <Badge className={cn('border-transparent', stockVariant[stock])}>{stock}</Badge>
        </div>
        <p className="mt-3 font-mono text-lg font-semibold tracking-tight">{formatCents(p.priceCents)}</p>

        {/* Cart controls sit "above" the card click — they must not open the detail sheet. */}
        <div className="mt-3" onClick={(e) => e.stopPropagation()}>
          {line ? (
            <div className="flex items-center justify-between gap-2">
              <QuantitySelector value={line.qty} onChange={(q) => setQty(p.id, q)} className="px-3 py-1.5" />
              <Button variant="ghost" size="icon" aria-label={`Remove ${p.name} from cart`} onClick={() => remove(p.id)} className="text-muted-foreground hover:text-danger">
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ) : (
            <Button
              variant={soldOut ? 'outline' : 'default'}
              className="w-full gap-1.5"
              disabled={soldOut}
              onClick={() => add({ id: p.id, name: p.name, category: p.category ?? 'Uncategorized', price: p.priceCents / 100 })}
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
        </div>
      </div>
    </Card>
  );
}
