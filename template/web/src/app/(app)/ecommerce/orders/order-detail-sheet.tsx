'use client';

import * as React from 'react';
import { CreditCard, Loader2 } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetFooter } from '@/components/ui/sheet';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Separator } from '@/components/ui/separator';
import { ScrollArea } from '@/components/ui/scroll-area';
import { ecommerceService, formatCents, type ApiOrderDetail } from '@/components/ecommerce/ecommerce.service';
import { cn } from '@/lib/utils';
import { orderStatusVariant, titleCase } from './order-status';

function initials(name: string) {
  return name.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase();
}
function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function OrderDetailSheet({
  orderId,
  onOpenChange,
}: {
  orderId: string | null;
  onOpenChange: (open: boolean) => void;
}) {
  const [order, setOrder] = React.useState<ApiOrderDetail | null>(null);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    if (!orderId) return;
    let cancelled = false;
    setOrder(null);
    setLoading(true);
    ecommerceService
      .getOrder(orderId)
      .then((d) => !cancelled && setOrder(d))
      .catch(() => !cancelled && setOrder(null))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [orderId]);

  return (
    <Sheet open={orderId !== null} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-md">
        <SheetHeader className="p-5 pb-3">
          <div className="flex items-center gap-2 pr-8">
            <SheetTitle className="font-mono text-lg">#{order?.number ?? '—'}</SheetTitle>
            {order && (
              <Badge className={cn('border-transparent', orderStatusVariant[order.status])}>{titleCase(order.status)}</Badge>
            )}
          </div>
          {order && <p className="text-sm text-muted-foreground">Placed {formatDate(order.placedAt)}</p>}
        </SheetHeader>

        {loading || !order ? (
          <div className="flex flex-1 items-center justify-center text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        ) : (
          <>
            <div className="px-5 pb-2">
              <div className="flex items-center gap-2.5 rounded-lg border border-border p-3">
                <Avatar className="size-8">
                  <AvatarFallback className="text-[11px]">{initials(order.customer.name)}</AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{order.customer.name}</p>
                  <p className="truncate font-mono text-[11px] text-faint">{order.customer.email}</p>
                </div>
              </div>
            </div>

            <ScrollArea className="flex-1">
              <div className="px-5 py-3">
                <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-faint">
                  Items · {order.items.length}
                </p>
                <div className="space-y-3">
                  {order.items.map((it) => (
                    <div key={it.id} className="flex items-start justify-between gap-3 text-sm">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{it.productName}</p>
                        <p className="font-mono text-[11px] text-faint">
                          {it.quantity} × {formatCents(it.unitPriceCents)}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono">{formatCents(it.lineCents)}</span>
                    </div>
                  ))}
                </div>

                {order.payment && (
                  <>
                    <Separator className="my-4" />
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <CreditCard className="h-3.5 w-3.5" />
                      <span className="capitalize">{order.payment.method}</span>
                      <span className="font-mono text-[11px] text-faint">· {titleCase(order.payment.status)}</span>
                    </div>
                  </>
                )}
              </div>
            </ScrollArea>

            <SheetFooter className="mt-auto border-t border-border p-5">
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">Total</span>
                <span className="font-mono text-lg font-semibold">{formatCents(order.totalCents)}</span>
              </div>
            </SheetFooter>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
