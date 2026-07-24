'use client';

import * as React from 'react';
import { Loader2, Mail, Phone } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Separator } from '@/components/ui/separator';
import { ScrollArea } from '@/components/ui/scroll-area';
import { ecommerceService, formatCents, type ApiCustomerDetail } from '@/lib/services';
import { cn } from '@/lib/utils';
import { orderStatusVariant, titleCase } from '../orders/order-status';

function initials(name: string) {
  return name.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase();
}
function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function CustomerDetailSheet({
  customerId,
  onOpenChange,
}: {
  customerId: string | null;
  onOpenChange: (open: boolean) => void;
}) {
  const [customer, setCustomer] = React.useState<ApiCustomerDetail | null>(null);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    if (!customerId) return;
    let cancelled = false;
    setCustomer(null);
    setLoading(true);
    ecommerceService
      .getCustomer(customerId)
      .then((d) => !cancelled && setCustomer(d))
      .catch(() => !cancelled && setCustomer(null))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [customerId]);

  return (
    <Sheet open={customerId !== null} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 p-0 sm:max-w-md">
        {loading || !customer ? (
          <div className="flex flex-1 items-center justify-center text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        ) : (
          <>
            <SheetHeader className="p-5 pb-4">
              <div className="flex items-center gap-3 pr-8">
                <Avatar className="size-11">
                  <AvatarFallback>{initials(customer.name)}</AvatarFallback>
                </Avatar>
                <div className="min-w-0">
                  <SheetTitle className="flex items-center gap-1.5 text-lg">
                    <span className="truncate">{customer.name}</span>
                    {customer.linkedUser && (
                      <Badge variant="outline" className="h-4 px-1.5 text-[9px] font-normal uppercase tracking-wide text-muted-foreground">
                        Account
                      </Badge>
                    )}
                  </SheetTitle>
                  <Badge
                    className={cn(
                      'mt-1 border-transparent',
                      customer.isActive ? 'bg-success-soft text-success' : 'bg-muted text-muted-foreground',
                    )}
                  >
                    {customer.isActive ? 'Active' : 'Inactive'}
                  </Badge>
                </div>
              </div>
            </SheetHeader>

            <div className="space-y-2 px-5 pb-4 text-sm">
              <div className="flex items-center gap-2 text-muted-foreground">
                <Mail className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate font-mono text-[12px]">{customer.email}</span>
              </div>
              <div className="flex items-center gap-2 text-muted-foreground">
                <Phone className="h-3.5 w-3.5 shrink-0" />
                <span className="font-mono text-[12px]">{customer.phone ?? '—'}</span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 px-5 pb-4">
              <Stat label="Orders" value={String(customer.orderCount)} />
              <Stat label="Spent" value={formatCents(customer.totalSpentCents)} />
              <Stat label="Joined" value={formatDate(customer.createdAt)} />
            </div>

            <Separator />

            <ScrollArea className="flex-1">
              <div className="px-5 py-4">
                <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.14em] text-faint">Order history</p>
                {customer.orders.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted-foreground">No orders yet.</p>
                ) : (
                  <div className="space-y-2">
                    {customer.orders.map((o) => (
                      <div key={o.id} className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm">
                        <div className="min-w-0">
                          <p className="font-mono font-medium">#{o.number}</p>
                          <p className="font-mono text-[11px] text-faint">
                            {formatDate(o.placedAt)} · {o.itemCount} {o.itemCount === 1 ? 'item' : 'items'}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge className={cn('border-transparent', orderStatusVariant[o.status])}>{titleCase(o.status)}</Badge>
                          <span className="font-mono">{formatCents(o.totalCents)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </ScrollArea>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border p-2.5">
      <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-faint">{label}</p>
      <p className="mt-0.5 truncate font-mono text-sm font-semibold">{value}</p>
    </div>
  );
}
