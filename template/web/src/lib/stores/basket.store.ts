/**
 * Generic Basket Store
 * Zustand store for managing basket state with plugin-based behavior.
 * Supports multiple baskets (shop, tickets, bookings) through plugin pattern.
 */

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { BasketPlugin, BasketLine, BasketState, BasketId, LineId } from '../plugins/basket-plugin';

/**
 * Create a basket store with plugin-based behavior.
 * Each basket instance has its own store with domain-specific logic.
 */
export function createBasketStore<TItem = unknown, TMeta = unknown>(
  basketId: BasketId,
  plugin: BasketPlugin<TItem, TMeta>,
  options?: { persist?: boolean }
) {
  type Line = BasketLine<TItem, TMeta>;
  type State = BasketState<TItem, TMeta>;

  return create<State>()(
    persist(
      (set, get) => ({
        linesById: {},
        lineOrder: [],
        basketMeta: {},

        /**
         * Add or update a line in the basket.
         * Applies plugin merge policy and quantity rules.
         */
        addLine: (item: TItem, options?: { qty?: number; meta?: TMeta }) => {
          const { qty = 1, meta } = options ?? {};
          const state = get();
          const itemKey = plugin.getItemKey(item, meta);
          const existingLines = Object.values(state.linesById);

          // Validate add if plugin provides validation
          if (plugin.validateAdd) {
            const validation = plugin.validateAdd({
              existingLines,
              item,
              meta,
              desiredQty: qty,
            });
            if (!validation.ok) {
              throw new Error(validation.reason);
            }
          }

          // Determine merge behavior
          let targetLineId: LineId | null = null;

          if (plugin.mergePolicy.type === 'mergeByItemKey') {
            const existing = existingLines.find((line) => line.itemKey === itemKey);
            if (existing) {
              targetLineId = existing.lineId;
            }
          } else if (plugin.mergePolicy.type === 'mergeBy') {
            const existing = existingLines.find((line) => {
              const mergeByPolicy = plugin.mergePolicy as Extract<typeof plugin.mergePolicy, { type: 'mergeBy' }>;
              // isSame can be a function (manual plugins) or string (generated plugins)
              const isSameExpr = typeof mergeByPolicy.isSame === 'string' 
                ? mergeByPolicy.isSame 
                : mergeByPolicy.isSame.toString();
              const isSameFn = new Function('a', 'b', `return ${isSameExpr}`) as (
                a: { item: TItem; meta?: TMeta },
                b: { item: TItem; meta?: TMeta }
              ) => boolean;
              return isSameFn({ item: line.item, meta: line.meta }, { item, meta });
            });
            if (existing) {
              targetLineId = existing.lineId;
            }
          }
          // neverMerge: always create new line

          // Apply quantity rules
          let finalQty = qty;
          if (plugin.quantityMode === 'discrete') {
            finalQty = 1;
          } else if (plugin.clampQty) {
            const clampFn = new Function('ctx', `return ${plugin.clampQty}`) as (ctx: {
              item: TItem;
              meta?: TMeta;
              desiredQty: number;
              existingLines: Line[];
            }) => number;
            finalQty = clampFn({ item, meta, desiredQty: qty, existingLines });
          }

          const now = Date.now();

          if (targetLineId) {
            // Update existing line
            const existing = state.linesById[targetLineId];
            set({
              linesById: {
                ...state.linesById,
                [targetLineId]: {
                  ...existing,
                  qty: plugin.quantityMode === 'discrete' ? 1 : existing.qty + finalQty,
                  meta: meta ?? existing.meta,
                  updatedAt: now,
                },
              },
            });
          } else {
            // Create new line
            const lineId: LineId = `${basketId}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
            const newLine: Line = {
              lineId,
              itemKey,
              qty: finalQty,
              item,
              meta,
              addedAt: now,
              updatedAt: now,
            };

            set({
              linesById: {
                ...state.linesById,
                [lineId]: newLine,
              },
              lineOrder: [...state.lineOrder, lineId],
            });
          }
        },

        /**
         * Remove a line from the basket.
         */
        removeLine: (lineId: LineId) => {
          const state = get();
          const { [lineId]: removed, ...remaining } = state.linesById;
          if (!removed) return;

          set({
            linesById: remaining,
            lineOrder: state.lineOrder.filter((id) => id !== lineId),
          });
        },

        /**
         * Update quantity for a line.
         */
        setQty: (lineId: LineId, qty: number) => {
          if (qty <= 0) {
            get().removeLine(lineId);
            return;
          }

          const state = get();
          const line = state.linesById[lineId];
          if (!line) return;

          // Apply quantity rules
          let finalQty = qty;
          if (plugin.quantityMode === 'discrete') {
            finalQty = 1;
          } else if (plugin.clampQty) {
            const clampFn = new Function('ctx', `return ${plugin.clampQty}`) as (ctx: {
              item: TItem;
              meta?: TMeta;
              desiredQty: number;
              existingLines: Line[];
            }) => number;
            const existingLines = Object.values(state.linesById);
            finalQty = clampFn({
              item: line.item,
              meta: line.meta,
              desiredQty: qty,
              existingLines,
            });
          }

          set({
            linesById: {
              ...state.linesById,
              [lineId]: {
                ...line,
                qty: finalQty,
                updatedAt: Date.now(),
              },
            },
          });
        },

        /**
         * Update metadata for a line.
         */
        updateLineMeta: (lineId: LineId, patch: Partial<TMeta>) => {
          const state = get();
          const line = state.linesById[lineId];
          if (!line) return;

          set({
            linesById: {
              ...state.linesById,
              [lineId]: {
                ...line,
                meta: { ...line.meta, ...patch } as TMeta,
                updatedAt: Date.now(),
              },
            },
          });
        },

        /**
         * Clear all lines from the basket.
         */
        clearBasket: () => {
          set({
            linesById: {},
            lineOrder: [],
          });
        },

        /**
         * Update basket-level metadata.
         */
        setBasketMeta: (patch: Record<string, unknown>) => {
          set({
            basketMeta: {
              ...get().basketMeta,
              ...patch,
            },
          });
        },

        /**
         * Get total quantity of all lines.
         */
        getTotalQty: () => {
          const state = get();
          return Object.values(state.linesById).reduce((sum, line) => sum + line.qty, 0);
        },

        /**
         * Get total price if plugin provides pricing.
         */
        getTotalPrice: () => {
          if (!plugin.getUnitPrice) return null;
          const state = get();
          return Object.values(state.linesById).reduce((sum, line) => {
            const unitPrice = plugin.getUnitPrice!(line.item, line.meta);
            return sum + unitPrice * line.qty;
          }, 0);
        },

        /**
         * Get all lines in order.
         */
        getLines: (): Line[] => {
          const state = get();
          return state.lineOrder.map((id) => state.linesById[id]).filter(Boolean);
        },
      }),
      {
        name: `basket-${basketId}`,
        skipHydration: !options?.persist,
      }
    )
  );
}
