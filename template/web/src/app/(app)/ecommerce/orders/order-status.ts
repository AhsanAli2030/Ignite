import type { ApiOrderStatus } from '@/components/ecommerce/ecommerce.service';

/** shadcn soft-token badge colors per order status. */
export const orderStatusVariant: Record<ApiOrderStatus, string> = {
  PENDING: 'bg-warning-soft text-warning',
  PAID: 'bg-primary-soft text-primary',
  SHIPPED: 'bg-info-soft text-info',
  DELIVERED: 'bg-success-soft text-success',
  CANCELLED: 'bg-danger-soft text-danger',
};

/** "SHIPPED" → "Shipped". */
export const titleCase = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();
