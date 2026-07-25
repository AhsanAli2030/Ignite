/**
 * Basket Hook
 * Convenience hook for accessing basket state and actions.
 */

import type { BasketState } from '@/lib/plugins/basket-plugin';

/**
 * Hook type for basket store.
 * Use with generated basket stores.
 */
export type UseBasket<TItem, TMeta = unknown> = () => BasketState<TItem, TMeta>;
