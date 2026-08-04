'use client';

import Link from 'next/link';
import { Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { uploadUrl } from '@/components/form';

export interface ShopProduct {
  id: string;
  title: string;
  slug: string;
  image?: string | null;
  description?: string | null;
  /** Cheapest variant price in cents, when the catalog knows one. */
  fromCents?: number | null;
}

const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;

/**
 * The catalog. Deliberately quiet: a product's own photograph is the loudest
 * thing on the page, and everything else stays out of its way.
 *
 * Search is a controlled input owned by the page, because the query is a
 * server round-trip (`?q=`) — the grid never filters its own rows, or it would
 * be filtering one page of results and calling it the answer.
 */
export function ProductGrid({
  products,
  query,
  onQueryChange,
  loading = false,
  emptyMessage = 'Nothing here yet.',
}: {
  products: ShopProduct[];
  query: string;
  onQueryChange: (value: string) => void;
  loading?: boolean;
  emptyMessage?: string;
}) {
  return (
    <div className="space-y-6">
      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Search products…"
          className="pl-9"
          aria-label="Search products"
        />
      </div>

      {loading ? (
        <div className="grid grid-cols-2 gap-6 md:grid-cols-3 lg:grid-cols-4">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <div key={i} className="space-y-2" aria-hidden>
              <div className="aspect-square animate-pulse rounded-lg bg-muted" />
              <div className="h-4 w-3/4 animate-pulse rounded bg-muted" />
              <div className="h-4 w-1/3 animate-pulse rounded bg-muted" />
            </div>
          ))}
        </div>
      ) : products.length === 0 ? (
        <p className="py-16 text-center text-sm text-muted-foreground">{emptyMessage}</p>
      ) : (
        <div className="grid grid-cols-2 gap-6 md:grid-cols-3 lg:grid-cols-4">
          {products.map((p) => (
            <Link key={p.id} href={`/shop/p/${p.slug}`} className="group block space-y-2">
              <div className="aspect-square overflow-hidden rounded-lg border border-border bg-muted">
                {p.image ? (
                  // eslint-disable-next-line @next/next/no-img-element -- proxied, non-static
                  <img
                    src={uploadUrl(p.image)}
                    alt={p.title}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
                    No image
                  </div>
                )}
              </div>
              <p className="line-clamp-2 text-sm font-medium text-foreground">{p.title}</p>
              {p.fromCents != null && (
                <p className="text-sm tabular-nums text-muted-foreground">{money(p.fromCents)}</p>
              )}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
