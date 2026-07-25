/**
 * Canonical nav contract. A module contributes a `NavSection` to the chassis nav
 * registry; the AppShell renders whatever the registry holds, filtered by role.
 * Standalone (no showcase deps) so the chassis skeleton copies it directly.
 */
import type { LucideIcon } from 'lucide-react';

export interface NavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  path: string;
  roles: string[];
  submenu?: NavItem[];
}

export interface NavSection {
  id: string;
  label: string;
  icon: LucideIcon;
  items: NavItem[];
}

/** Filter a nav list by the viewer's roles; drop sections left empty. */
export function getSectionsForRoles(nav: NavSection[], roles: string[]): NavSection[] {
  return nav
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => item.roles.some((role) => roles.includes(role))),
    }))
    .filter((section) => section.items.length > 0);
}
