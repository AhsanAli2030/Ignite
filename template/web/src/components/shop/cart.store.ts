'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/**
 * A cart line is an INTENT, not a snapshot: which variant, how many.
 *
 * No price, no title, no image — deliberately. A cart carrying prices is the
 * same trust hole as a client-posted total: it invites the browser to be the
 * authority on money. Everything displayed is resolved from the API by id at
 * render time, and checkout sends only these two fields.
 *
 * The consequences are all the ones you want. A price change is reflected
 * immediately rather than honouring a stale one. A variant that disappears
 * from the catalog cannot be checked out. And there is nothing in
 * localStorage worth tampering with.
 */
export interface CartLine {
  variantId: string;
  qty: number;
}

interface CartState {
  lines: CartLine[];
  add: (variantId: string, qty?: number) => void;
  setQty: (variantId: string, qty: number) => void;
  remove: (variantId: string) => void;
  clear: () => void;
  count: () => number;
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      lines: [],

      add: (variantId, qty = 1) =>
        set((s) => {
          const existing = s.lines.find((l) => l.variantId === variantId);
          return existing
            ? { lines: s.lines.map((l) => (l.variantId === variantId ? { ...l, qty: l.qty + qty } : l)) }
            : { lines: [...s.lines, { variantId, qty }] };
        }),

      // Setting a quantity to zero removes the line — a zero-quantity line is
      // not a thing anyone means to keep.
      setQty: (variantId, qty) =>
        set((s) => ({
          lines: qty <= 0 ? s.lines.filter((l) => l.variantId !== variantId) : s.lines.map((l) => (l.variantId === variantId ? { ...l, qty } : l)),
        })),

      remove: (variantId) => set((s) => ({ lines: s.lines.filter((l) => l.variantId !== variantId) })),
      clear: () => set({ lines: [] }),
      count: () => get().lines.reduce((n, l) => n + l.qty, 0),
    }),
    { name: 'shop-cart' },
  ),
);
