/**
 * Basket Button Component
 * Button for navbar that shows basket item count and opens basket sheet.
 */

'use client';

import * as React from 'react';
import { ShoppingBag } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { BasketState } from '@/lib/plugins/basket-plugin';

interface BasketButtonProps<TItem, TMeta> {
  basket: BasketState<TItem, TMeta>;
  onClick: () => void;
  className?: string;
  variant?: 'default' | 'ghost' | 'outline';
  size?: 'default' | 'sm' | 'lg' | 'icon';
}

export function BasketButton<TItem, TMeta = unknown>({
  basket,
  onClick,
  className,
  variant = 'ghost',
  size = 'default',
}: BasketButtonProps<TItem, TMeta>) {
  const totalQty = basket.getTotalQty();

  return (
    <Button variant={variant} size={size} onClick={onClick} className={cn('relative', className)}>
      <ShoppingBag className="h-5 w-5" />
      {totalQty > 0 && (
        <Badge
          variant="destructive"
          className="absolute -top-1 -right-1 h-5 w-5 flex items-center justify-center p-0 text-xs"
        >
          {totalQty > 99 ? '99+' : totalQty}
        </Badge>
      )}
      <span className="sr-only">Open basket</span>
    </Button>
  );
}
