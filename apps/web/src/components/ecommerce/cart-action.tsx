'use client';

import { CartSheet } from './cart-sheet';

/**
 * Header action registered by the eCommerce module: the cart button + slide-in
 * sheet. Installing the module appends this to the chassis `headerActions`.
 */
export function CartAction() {
  return <CartSheet triggerClassName="text-muted-foreground rounded-lg hover:bg-primary-soft hover:text-foreground" />;
}
