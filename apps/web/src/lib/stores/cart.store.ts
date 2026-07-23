/**
 * Shopping cart store — a simple, self-contained zustand cart persisted to
 * localStorage. (The generic plugin-based basket.store.ts is a separate,
 * unwired primitive; this focused store keeps the demo cart clear.)
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface CartProduct {
  id: string;
  name: string;
  category: string;
  price: number; // unit price in dollars
}

export interface CartLine extends CartProduct {
  qty: number;
}

interface CartState {
  lines: CartLine[];
  add: (product: CartProduct, qty?: number) => void;
  setQty: (id: string, qty: number) => void;
  remove: (id: string) => void;
  clear: () => void;
}

export const useCartStore = create<CartState>()(
  persist(
    (set) => ({
      lines: [],
      add: (product, qty = 1) =>
        set((s) => {
          const existing = s.lines.find((l) => l.id === product.id);
          if (existing) {
            return { lines: s.lines.map((l) => (l.id === product.id ? { ...l, qty: l.qty + qty } : l)) };
          }
          return { lines: [...s.lines, { ...product, qty }] };
        }),
      setQty: (id, qty) =>
        set((s) => ({
          lines: qty <= 0 ? s.lines.filter((l) => l.id !== id) : s.lines.map((l) => (l.id === id ? { ...l, qty } : l)),
        })),
      remove: (id) => set((s) => ({ lines: s.lines.filter((l) => l.id !== id) })),
      clear: () => set({ lines: [] }),
    }),
    { name: 'codecraft-cart' }
  )
);

/** Selectors (use with useCartStore(selector)). */
export const selectCartCount = (s: CartState): number => s.lines.reduce((n, l) => n + l.qty, 0);
export const selectCartSubtotal = (s: CartState): number => s.lines.reduce((n, l) => n + l.price * l.qty, 0);
