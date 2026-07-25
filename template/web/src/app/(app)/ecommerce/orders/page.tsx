'use client';

import * as React from 'react';
import { DataTable, DataTableFacetedFilter, type FilterOption } from '@/components/data-table';
import { ecommerceService, type ApiOrder } from '@/components/ecommerce/ecommerce.service';
import { getOrderColumns } from './order.columns';
import { titleCase } from './order-status';
import { OrderDetailSheet } from './order-detail-sheet';

const STATUS_OPTIONS: FilterOption[] = ['PENDING', 'PAID', 'SHIPPED', 'DELIVERED', 'CANCELLED'].map((s) => ({
  value: s,
  label: titleCase(s),
}));

export default function OrdersPage() {
  const [orders, setOrders] = React.useState<ApiOrder[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState(false);
  const [openId, setOpenId] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    ecommerceService
      .getOrders()
      .then((data) => !cancelled && setOrders(data))
      .catch(() => !cancelled && setError(true))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const columns = React.useMemo(() => getOrderColumns((o) => setOpenId(o.id)), []);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
      <div className="mb-6">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-faint">APPS · ORDERS</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Orders</h1>
        <p className="mt-1 text-sm text-muted-foreground">Track and manage customer orders.</p>
      </div>

      {error ? (
        <div className="rounded-xl border border-dashed border-border py-16 text-center">
          <p className="text-sm text-muted-foreground">Couldn’t load orders. Is the API running?</p>
        </div>
      ) : (
        <DataTable
          columns={columns}
          data={orders}
          loading={loading}
          onRowClick={(o) => setOpenId(o.id)}
          searchPlaceholder="Search orders…"
          renderFilters={(table) => (
            <DataTableFacetedFilter column={table.getColumn('status')} title="Status" options={STATUS_OPTIONS} />
          )}
        />
      )}

      <OrderDetailSheet orderId={openId} onOpenChange={(o) => !o && setOpenId(null)} />
    </div>
  );
}
