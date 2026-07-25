/**
 * Module registry — the chassis nav/header "pin board." The AppShell renders
 * `moduleNav` (sidebar sections) and `headerActions` (header widgets) from here.
 * Ships with only the Admin/Users built-in; installed modules append their nav
 * section / header action (see the module's INTEGRATION.md → Connect pins → Nav).
 */
import type { ComponentType } from 'react';
import type { NavSection } from './nav.types';
import { ADMIN_SECTION } from '@/components/admin/admin.nav';

export const moduleNav: NavSection[] = [ADMIN_SECTION];
export const headerActions: ComponentType[] = [];
