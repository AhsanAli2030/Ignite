import { ShoppingCart, Package, ClipboardList, ShoppingBag, Users, Store } from 'lucide-react';
import type { NavSection } from '@/config/nav.types';

/** The eCommerce module's sidebar section — the nav pin. Installing the module
 *  appends this to the chassis nav registry (modules.registry.ts). */
export const ecommerceNav: NavSection = {
  id: 'ecommerce',
  label: 'eCommerce',
  icon: Store,
  items: [
    { id: 'ecomm-dashboard', label: 'Dashboard', icon: ShoppingCart, path: '/ecommerce/dashboard', roles: ['ADMIN', 'USER'] },
    { id: 'products', label: 'Products', icon: Package, path: '/ecommerce/products', roles: ['ADMIN', 'USER'] },
    { id: 'orders', label: 'Orders', icon: ClipboardList, path: '/ecommerce/orders', roles: ['ADMIN', 'USER'] },
    { id: 'cart', label: 'Cart', icon: ShoppingBag, path: '/ecommerce/cart', roles: ['ADMIN', 'USER'] },
    { id: 'customers', label: 'Customers', icon: Users, path: '/ecommerce/customers', roles: ['ADMIN'] },
  ],
};
