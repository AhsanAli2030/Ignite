/**
 * Menu Configuration
 * Defines navigation structure with role-based access control
 */

import { LucideIcon, LayoutDashboard, Users, Shield, Settings, Package, FileText } from 'lucide-react';

export interface MenuItem {
    id: string;
    label: string;
    icon: LucideIcon;
    path: string;
    roles: string[];
    submenu?: MenuItem[];
}

export interface MenuConfig {
    items: MenuItem[];
}

export const menuConfig: MenuConfig = {
    items: [
        {
            id: 'dashboard',
            label: 'Dashboard',
            icon: LayoutDashboard,
            path: '/dashboard',
            roles: ['ADMIN', 'USER'],
        },
        {
            id: 'admin',
            label: 'Administration',
            icon: Settings,
            path: '/admin',
            roles: ['ADMIN'],
            submenu: [
                {
                    id: 'users',
                    label: 'Users',
                    icon: Users,
                    path: '/admin/users',
                    roles: ['ADMIN'],
                },
                {
                    id: 'roles',
                    label: 'Roles',
                    icon: Shield,
                    path: '/admin/roles',
                    roles: ['ADMIN'],
                },
            ],
        },
        {
            id: 'content',
            label: 'Content',
            icon: FileText,
            path: '/content',
            roles: ['ADMIN', 'USER'],
            submenu: [
                {
                    id: 'sections',
                    label: 'Sections',
                    icon: FileText,
                    path: '/content/sections',
                    roles: ['ADMIN'],
                },
                {
                    id: 'topics',
                    label: 'Topics',
                    icon: FileText,
                    path: '/content/topics',
                    roles: ['ADMIN'],
                },
            ],
        },
        {
            id: 'products',
            label: 'Products',
            icon: Package,
            path: '/products',
            roles: ['ADMIN'],
        },
    ],
};

/**
 * Filter menu items based on user roles
 */
export function getMenuItemsForRoles(roles: string[]): MenuItem[] {
    const filterItems = (items: MenuItem[]): MenuItem[] => {
        return items
            .filter((item) => item.roles.some((role) => roles.includes(role)))
            .map((item) => ({
                ...item,
                submenu: item.submenu ? filterItems(item.submenu) : undefined,
            }));
    };

    return filterItems(menuConfig.items);
}
