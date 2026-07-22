/**
 * Basket Sheet Component
 * Reusable sheet/modal for displaying basket contents.
 * Works with any basket plugin through generic interface.
 */

'use client';

import * as React from 'react';
import { Minus, Plus, Trash2, ShoppingBag } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetFooter } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';
import type { BasketState, BasketLine } from '@/lib/plugins/basket-plugin';

interface BasketSheetProps<TItem, TMeta> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  basket: BasketState<TItem, TMeta>;
  plugin: {
    getTitle: (item: TItem, meta?: TMeta) => string;
    getSubtitle?: (item: TItem, meta?: TMeta) => string;
    getImageUrl?: (item: TItem, meta?: TMeta) => string;
    getUnitPrice?: (item: TItem, meta?: TMeta) => number;
    quantityMode: 'countable' | 'discrete';
  };
  title?: string;
  emptyMessage?: string;
  footer?: React.ReactNode;
}

export function BasketSheet<TItem, TMeta = unknown>({
  open,
  onOpenChange,
  basket,
  plugin,
  title = 'Basket',
  emptyMessage = 'Your basket is empty',
  footer,
}: BasketSheetProps<TItem, TMeta>) {
  const lines = basket.getLines();
  const totalPrice = basket.getTotalPrice();

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex flex-col w-full sm:max-w-lg p-2">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <ShoppingBag className="h-5 w-5" />
            {title}
          </SheetTitle>
        </SheetHeader>

        {lines.length === 0 ? (
          <div className="flex-1 flex items-center justify-center p-8">
            <div className="text-center">
              <ShoppingBag className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
              <p className="text-muted-foreground">{emptyMessage}</p>
            </div>
          </div>
        ) : (
          <>
            <ScrollArea className="flex-1 -mx-6 px-6">
              <div className="space-y-4 py-4">
                {lines.map((line) => (
                  <BasketLineItem
                    key={line.lineId}
                    line={line}
                    plugin={plugin}
                    onRemove={() => basket.removeLine(line.lineId)}
                    onQtyChange={(qty) => basket.setQty(line.lineId, qty)}
                  />
                ))}
              </div>
            </ScrollArea>

            <Separator />

            <SheetFooter className="mt-auto flex p-4 flex-col gap-4">
              <div className="flex flex-col gap-1 w-full">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Total</span>
                  {totalPrice !== null ? (
                    <span className="font-semibold">${totalPrice.toFixed(2)}</span>
                  ) : (
                    <span className="font-semibold">{basket.getTotalQty()} items</span>
                  )}
                </div>
              </div>
              {footer}
            </SheetFooter>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

interface BasketLineItemProps<TItem, TMeta> {
  line: BasketLine<TItem, TMeta>;
  plugin: {
    getTitle: (item: TItem, meta?: TMeta) => string;
    getSubtitle?: (item: TItem, meta?: TMeta) => string;
    getImageUrl?: (item: TItem, meta?: TMeta) => string;
    getUnitPrice?: (item: TItem, meta?: TMeta) => number;
    quantityMode: 'countable' | 'discrete';
  };
  onRemove: () => void;
  onQtyChange: (qty: number) => void;
}

function BasketLineItem<TItem, TMeta>({
  line,
  plugin,
  onRemove,
  onQtyChange,
}: BasketLineItemProps<TItem, TMeta>) {
  const title = plugin.getTitle(line.item, line.meta);
  const subtitle = plugin.getSubtitle?.(line.item, line.meta);
  const imageUrl = plugin.getImageUrl?.(line.item, line.meta);
  const unitPrice = plugin.getUnitPrice?.(line.item, line.meta);
  const showQtyControls = plugin.quantityMode === 'countable';

  return (
    <div className="flex gap-4">
      {imageUrl && (
        <div className="relative h-16 w-16 flex-shrink-0 overflow-hidden rounded-md border">
          <img src={imageUrl} alt={title} className="h-full w-full object-cover" />
        </div>
      )}
      <div className="flex-1 space-y-1">
        <div className="flex items-start justify-between">
          <div className="flex-1">
            <h4 className="text-sm font-medium">{title}</h4>
            {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
          </div>
          <Button variant="ghost" size="icon-sm" onClick={onRemove} className="h-6 w-6">
            <Trash2 className="h-3 w-3" />
            <span className="sr-only">Remove</span>
          </Button>
        </div>
        <div className="flex items-center justify-between">
          {showQtyControls ? (
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="icon-sm"
                onClick={() => onQtyChange(line.qty - 1)}
                disabled={line.qty <= 1}
                className="h-7 w-7"
              >
                <Minus className="h-3 w-3" />
              </Button>
              <span className="w-8 text-center text-sm font-medium">{line.qty}</span>
              <Button
                variant="outline"
                size="icon-sm"
                onClick={() => onQtyChange(line.qty + 1)}
                className="h-7 w-7"
              >
                <Plus className="h-3 w-3" />
              </Button>
            </div>
          ) : (
            <span className="text-sm text-muted-foreground">Qty: {line.qty}</span>
          )}
          {unitPrice !== undefined && (
            <span className="text-sm font-medium">${(unitPrice * line.qty).toFixed(2)}</span>
          )}
        </div>
      </div>
    </div>
  );
}
