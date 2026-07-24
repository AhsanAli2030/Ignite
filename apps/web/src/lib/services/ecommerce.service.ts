/**
 * eCommerce read services — thin wrappers over the public NestJS endpoints
 * (`GET /products`, `/orders`, `/customers`) that back the storefront template
 * pages. Amounts are integer cents; format at the display edge.
 */
import { apiClient } from './api-client';

export interface ApiProduct {
    id: string;
    sku: string;
    name: string;
    priceCents: number;
    stock: number;
    category: string | null;
}

export type ApiOrderStatus = 'PENDING' | 'PAID' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED';

export interface ApiOrder {
    id: string;
    number: string;
    customerName: string;
    itemCount: number;
    totalCents: number;
    status: ApiOrderStatus;
    placedAt: string;
}

export interface ApiCustomer {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    isActive: boolean;
    linkedUser: boolean;
    orderCount: number;
    totalSpentCents: number;
    createdAt: string;
}

export const ecommerceService = {
    getProducts: () => apiClient.get<ApiProduct[]>('/products'),
    getOrders: () => apiClient.get<ApiOrder[]>('/orders'),
    getCustomers: () => apiClient.get<ApiCustomer[]>('/customers'),
};

/** Cents → "$1,234.00". */
export function formatCents(cents: number): string {
    return `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
