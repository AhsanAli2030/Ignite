import { Users } from 'lucide-react';
import type { NavSection } from '@/config/nav.types';

/** Chassis built-in nav: the admin Users view (ADMIN only). */
export const ADMIN_SECTION: NavSection = {
  id: 'admin',
  label: 'Admin',
  icon: Users,
  items: [{ id: 'users', label: 'Users', icon: Users, path: '/admin/users', roles: ['ADMIN'] }],
};
