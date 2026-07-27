/**
 * Module registry — the chassis nav/header "pin board." The AppShell renders
 * `moduleNav` (sidebar sections) and `headerActions` (header widgets) from here.
 * Ships with only the Admin/Users built-in; installed modules append their nav
 * section / header action (see the module's INTEGRATION.md → Connect pins → Nav).
 */
import type { ComponentType } from 'react';
import type { NavSection } from './nav.types';
import { ADMIN_SECTION } from '@/components/admin/admin.nav';
import { chatNav } from '@/components/chat/chat.nav';
import { clinicNav } from '@/modules/clinic/clinic.nav';
import { deliveryNav } from '@/modules/delivery/delivery.nav';

export const moduleNav: NavSection[] = [ADMIN_SECTION, chatNav, clinicNav, deliveryNav];
export const headerActions: ComponentType[] = [];
