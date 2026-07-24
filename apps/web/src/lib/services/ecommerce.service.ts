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

export interface ApiOrderItem {
    id: string;
    productName: string;
    sku: string;
    quantity: number;
    unitPriceCents: number;
    lineCents: number;
}

export interface ApiOrderDetail {
    id: string;
    number: string;
    status: ApiOrderStatus;
    placedAt: string;
    totalCents: number;
    customer: { id: string; name: string; email: string; phone: string | null };
    items: ApiOrderItem[];
    payment: { method: string; status: string; paidAt: string | null; amountCents: number } | null;
}

export interface ApiCustomerOrder {
    id: string;
    number: string;
    status: ApiOrderStatus;
    placedAt: string;
    totalCents: number;
    itemCount: number;
}

export interface ApiCustomerDetail {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    isActive: boolean;
    linkedUser: boolean;
    createdAt: string;
    orderCount: number;
    totalSpentCents: number;
    orders: ApiCustomerOrder[];
}

export const ecommerceService = {
    getProducts: () => apiClient.get<ApiProduct[]>('/products'),
    getOrders: () => apiClient.get<ApiOrder[]>('/orders'),
    getCustomers: () => apiClient.get<ApiCustomer[]>('/customers'),
    getOrder: (id: string) => apiClient.get<ApiOrderDetail>(`/orders/${id}`),
    getCustomer: (id: string) => apiClient.get<ApiCustomerDetail>(`/customers/${id}`),
};

/** Cents → "$1,234.00". */
export function formatCents(cents: number): string {
    return `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
