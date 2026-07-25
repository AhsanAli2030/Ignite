/**
 * Nav pin types. A module contributes a `NavSection` to the chassis nav
 * registry; the AppShell renders whatever the registry holds, filtered by role.
 * Aliased to the existing menu types so there is one nav shape in the codebase.
 */
import type { MenuItem, MenuSection } from './menu.config';

export type NavItem = MenuItem;
export type NavSection = MenuSection;

/** Filter a nav list by the viewer's roles; drop sections left empty. */
export function getSectionsForRoles(nav: NavSection[], roles: string[]): NavSection[] {
  return nav
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => item.roles.some((role) => roles.includes(role))),
    }))
    .filter((section) => section.items.length > 0);
}
