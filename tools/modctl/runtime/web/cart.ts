'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { SPEC } from './spec';

/** The cart holds ids and quantities only — never prices (the server prices every quote and order). */
export interface CartLine {
  variantId: string;
  qty: number;
}

interface CartState {
  lines: CartLine[];
  add: (variantId: string, qty?: number) => void;
  set: (variantId: string, qty: number) => void;
  remove: (variantId: string) => void;
  clear: () => void;
}

export const useCart = create<CartState>()(
  persist(
    (set) => ({
      lines: [],
      add: (variantId, qty = 1) =>
        set((s) => {
          const found = s.lines.find((l) => l.variantId === variantId);
          return {
            lines: found ? s.lines.map((l) => (l.variantId === variantId ? { ...l, qty: Math.min(99, l.qty + qty) } : l)) : [...s.lines, { variantId, qty }],
          };
        }),
      set: (variantId, qty) =>
        set((s) => ({ lines: qty <= 0 ? s.lines.filter((l) => l.variantId !== variantId) : s.lines.map((l) => (l.variantId === variantId ? { ...l, qty } : l)) })),
      remove: (variantId) => set((s) => ({ lines: s.lines.filter((l) => l.variantId !== variantId) })),
      clear: () => set({ lines: [] }),
    }),
    { name: `appkit-cart-${SPEC.app.name}` },
  ),
);

export const useCartCount = () => useCart((s) => s.lines.reduce((n, l) => n + l.qty, 0));
