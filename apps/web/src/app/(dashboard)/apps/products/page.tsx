'use client';

import * as React from 'react';
import { Package, Plus, Search } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';

type Stock = 'In stock' | 'Low' | 'Out';
const stockVariant: Record<Stock, string> = {
  'In stock': 'bg-success-soft text-success',
  Low: 'bg-warning-soft text-warning',
  Out: 'bg-danger-soft text-danger',
};

const categories = ['All', 'Footwear', 'Bags', 'Apparel', 'Audio', 'Accessories'];

const products: { name: string; category: string; price: string; stock: Stock }[] = [
  { name: 'Aero Running Shoe', category: 'Footwear', price: '$129.00', stock: 'In stock' },
  { name: 'Terra Backpack', category: 'Bags', price: '$89.00', stock: 'In stock' },
  { name: 'Nimbus Hoodie', category: 'Apparel', price: '$64.00', stock: 'Low' },
  { name: 'Pulse Earbuds', category: 'Audio', price: '$149.00', stock: 'In stock' },
  { name: 'Drift Water Bottle', category: 'Accessories', price: '$24.00', stock: 'Out' },
  { name: 'Summit Jacket', category: 'Apparel', price: '$198.00', stock: 'Low' },
  { name: 'Vega Sneaker', category: 'Footwear', price: '$112.00', stock: 'In stock' },
  { name: 'Echo Headphones', category: 'Audio', price: '$219.00', stock: 'In stock' },
];

export default function ProductsPage() {
  const [query, setQuery] = React.useState('');
  const [category, setCategory] = React.useState('All');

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

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border py-16 text-center">
          <p className="text-sm text-muted-foreground">No products match your filters.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((p) => (
            <Card key={p.name} className="gap-0 overflow-hidden p-0 shadow-[var(--shadow-sm)] transition-shadow hover:shadow-[var(--shadow-lift)]">
              <div className="flex aspect-video items-center justify-center bg-muted">
                <Package className="h-10 w-10 text-faint" strokeWidth={1.5} />
              </div>
              <div className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{p.name}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-faint">{p.category}</p>
                  </div>
                  <Badge className={cn('border-transparent', stockVariant[p.stock])}>{p.stock}</Badge>
                </div>
                <p className="mt-3 font-mono text-lg font-semibold tracking-tight">{p.price}</p>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
