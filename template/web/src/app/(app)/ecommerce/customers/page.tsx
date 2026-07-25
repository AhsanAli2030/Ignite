'use client';

import * as React from 'react';
import { DataTable } from '@/components/data-table';
import { ecommerceService, formatCents, type ApiCustomer } from '@/components/ecommerce/ecommerce.service';
import { getCustomerColumns } from './customer.columns';
import { CustomerDetailSheet } from './customer-detail-sheet';

export default function CustomersPage() {
  const [customers, setCustomers] = React.useState<ApiCustomer[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState(false);
  const [openId, setOpenId] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    ecommerceService
      .getCustomers()
      .then((data) => !cancelled && setCustomers(data))
      .catch(() => !cancelled && setError(true))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const columns = React.useMemo(() => getCustomerColumns((c) => setOpenId(c.id)), []);
  const totalSpent = customers.reduce((sum, c) => sum + c.totalSpentCents, 0);

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
      <div className="mb-6">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-faint">ECOMMERCE · CUSTOMERS</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Customers</h1>
        <p className="mt-1 text-sm text-muted-foreground">Storefront shoppers, orders, and lifetime value.</p>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2">
        <div className="flex items-baseline gap-1.5">
          <span className="font-mono text-lg font-semibold tracking-tight">{customers.length}</span>
          <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-faint">Customers</span>
        </div>
        <div className="flex items-baseline gap-1.5">
          <span className="font-mono text-lg font-semibold tracking-tight">{formatCents(totalSpent)}</span>
          <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-faint">Total revenue</span>
        </div>
      </div>

      {error ? (
        <div className="rounded-xl border border-dashed border-border py-16 text-center">
          <p className="text-sm text-muted-foreground">Couldn’t load customers. Is the API running?</p>
        </div>
      ) : (
        <DataTable
          columns={columns}
          data={customers}
          loading={loading}
          onRowClick={(c) => setOpenId(c.id)}
          searchPlaceholder="Search customers…"
        />
      )}

      <CustomerDetailSheet customerId={openId} onOpenChange={(o) => !o && setOpenId(null)} />
    </div>
  );
}
