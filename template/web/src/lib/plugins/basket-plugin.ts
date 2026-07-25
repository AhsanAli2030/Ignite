/**
 * Basket Plugin Types
 * Defines the plugin interface for basket behavior.
 * Plugins provide domain-specific logic (products, tickets, seats, etc.)
 */

export type BasketId = string;
export type LineId = string;

/**
 * A single line in a basket.
 * Represents one selection with its quantity and metadata.
 */
export type BasketLine<TItem, TMeta = unknown> = {
  lineId: LineId;
  itemKey: string;
  qty: number;
  item: TItem;
  meta?: TMeta;
  addedAt: number;
  updatedAt: number;
};

/**
 * Basket state structure.
 */
export type BasketState<TItem, TMeta = unknown> = {
  linesById: Record<LineId, BasketLine<TItem, TMeta>>;
  lineOrder: LineId[];
  basketMeta?: Record<string, unknown>;
  addLine: (item: TItem, options?: { qty?: number; meta?: TMeta }) => void;
  removeLine: (lineId: LineId) => void;
  setQty: (lineId: LineId, qty: number) => void;
  updateLineMeta: (lineId: LineId, patch: Partial<TMeta>) => void;
  clearBasket: () => void;
  setBasketMeta: (patch: Record<string, unknown>) => void;
  getTotalQty: () => number;
  getTotalPrice: () => number | null;
  getLines: () => BasketLine<TItem, TMeta>[];
};

/**
 * Quantity handling mode.
 */
export type QuantityMode = 'countable' | 'discrete';

/**
 * Merge policy for handling duplicate items.
 */
export type MergePolicy<TItem, TMeta> =
  | { type: 'mergeByItemKey' }
  | { type: 'neverMerge' }
  | { type: 'mergeBy'; isSame: (a: { item: TItem; meta?: TMeta }, b: { item: TItem; meta?: TMeta }) => boolean };

/**
 * Validation context for add operations.
 */
export type ValidateAddContext<TItem, TMeta> = {
  existingLines: Array<BasketLine<TItem, TMeta>>;
  item: TItem;
  meta?: TMeta;
  desiredQty: number;
};

/**
 * Clamp quantity context.
 */
export type ClampQtyContext<TItem, TMeta> = {
  item: TItem;
  meta?: TMeta;
  desiredQty: number;
  existingLines: Array<BasketLine<TItem, TMeta>>;
};

/**
 * Basket plugin interface.
 * Provides domain-specific behavior for basket operations.
 */
export interface BasketPlugin<TItem, TMeta = unknown> {
  /**
   * Get unique key for an item.
   * Used for identity and merging.
   */
  getItemKey: (item: TItem, meta?: TMeta) => string;

  /**
   * Quantity handling mode.
   * - countable: qty can be 1..N, increments on add
   * - discrete: qty always 1, each add creates new line unless merged
   */
  quantityMode: QuantityMode;

  /**
   * Merge policy for duplicate items.
   */
  mergePolicy: MergePolicy<TItem, TMeta>;

  /**
   * Optional validation before adding.
   * Return { ok: false, reason: string } to prevent add.
   */
  validateAdd?: (ctx: ValidateAddContext<TItem, TMeta>) => { ok: true } | { ok: false; reason: string };

  /**
   * Optional quantity clamping.
   * Adjusts desired quantity based on constraints (stock, limits, etc.)
   */
  clampQty?: (ctx: ClampQtyContext<TItem, TMeta>) => number;

  /**
   * Get display title for an item.
   */
  getTitle: (item: TItem, meta?: TMeta) => string;

  /**
   * Optional subtitle for display.
   */
  getSubtitle?: (item: TItem, meta?: TMeta) => string;

  /**
   * Optional image URL for display.
   */
  getImageUrl?: (item: TItem, meta?: TMeta) => string;

  /**
   * Optional unit price for totals calculation.
   */
  getUnitPrice?: (item: TItem, meta?: TMeta) => number;
}
