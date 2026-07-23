/**
 * Cart — shopping cart template module. Reads the client cart store (persisted),
 * lets you adjust quantities, and runs a demo checkout. Add items from Products.
 */

import { CartView } from './cart-view';

export default function CartPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 lg:py-8">
      <div className="mb-6">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-faint">Shop · Cart</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Cart</h1>
        <p className="mt-1 text-sm text-muted-foreground">Review your items and check out.</p>
      </div>
      <CartView />
    </div>
  );
}
