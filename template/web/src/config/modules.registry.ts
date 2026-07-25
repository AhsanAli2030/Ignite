/**
 * Module registry — the chassis's nav/header "pin board." The AppShell renders
 * `moduleNav` (sidebar sections) and `headerActions` (header widgets) from here.
 *
 * In THIS template (the catalog) it exposes the full showcase nav. When the
 * chassis skeleton is copied into `apps/`, this file is replaced by a minimal
 * one that installed modules append to (see `template/modules/chassis.md`).
 */
import type { ComponentType } from 'react';
import { menuConfig } from './menu.config';
import type { NavSection } from './nav.types';
import { ecommerceNav } from '@/components/ecommerce/ecommerce.nav';
import { CartAction } from '@/components/ecommerce/cart-action';

// Template catalog: the built-in showcase nav plus the installed eCommerce
// module's section + cart header action (the nav pin, demonstrated here).
export const moduleNav: NavSection[] = [...menuConfig.sections, ecommerceNav];
export const headerActions: ComponentType[] = [CartAction];
