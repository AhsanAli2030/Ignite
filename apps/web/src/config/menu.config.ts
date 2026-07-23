/**
 * Menu Configuration
 * Defines the full theme navigation: labeled sections (sidebar groups /
 * navbar dropdowns) containing flat menu items, with role-based access control.
 */

import {
    LucideIcon,
    LayoutDashboard,
    BarChart3,
    HeartHandshake,
    ShoppingCart,
    ShoppingBag,
    LayoutGrid,
    Users,
    Shield,
    Package,
    ClipboardList,
    Columns3,
    Calendar,
    GanttChartSquare,
    MessageSquare,
    Mail,
    TextCursorInput,
    ToggleLeft,
    CalendarDays,
    Rows3,
    ListOrdered,
    ShieldCheck,
    PenLine,
    Table,
    Table2,
    ListFilter,
    PieChart,
    Files,
    UserCircle,
    Settings,
    BadgeDollarSign,
    Receipt,
    HelpCircle,
    History,
    Inbox,
    AlertTriangle,
    FileQuestion,
    ServerCrash,
    Lock,
    Hammer,
    Rocket,
    Palette,
} from 'lucide-react';

export interface MenuItem {
    id: string;
    label: string;
    icon: LucideIcon;
    path: string;
    roles: string[];
    submenu?: MenuItem[];
}

export interface MenuSection {
    id: string;
    label: string;
    icon: LucideIcon;
    items: MenuItem[];
}

export interface MenuConfig {
    sections: MenuSection[];
}

const ALL = ['ADMIN', 'USER'];

export const menuConfig: MenuConfig = {
    sections: [
        {
            id: 'dashboards',
            label: 'Dashboards',
            icon: LayoutDashboard,
            items: [
                { id: 'analytics', label: 'Analytics', icon: BarChart3, path: '/dashboard', roles: ALL },
                { id: 'crm', label: 'CRM', icon: HeartHandshake, path: '/dashboards/crm', roles: ALL },
                { id: 'ecommerce', label: 'eCommerce', icon: ShoppingCart, path: '/dashboards/ecommerce', roles: ALL },
                { id: 'cart', label: 'Cart', icon: ShoppingBag, path: '/apps/cart', roles: ALL },
            ],
        },
        {
            id: 'apps',
            label: 'Apps',
            icon: LayoutGrid,
            items: [
                { id: 'users', label: 'Users', icon: Users, path: '/admin/users', roles: ALL },
                { id: 'roles', label: 'Roles', icon: Shield, path: '/admin/roles', roles: ALL },
                { id: 'products', label: 'Products', icon: Package, path: '/apps/products', roles: ALL },
                { id: 'orders', label: 'Orders', icon: ClipboardList, path: '/apps/orders', roles: ALL },
                { id: 'kanban', label: 'Kanban Board', icon: Columns3, path: '/apps/kanban', roles: ALL },
                { id: 'calendar', label: 'Calendar', icon: Calendar, path: '/apps/calendar', roles: ALL },
                { id: 'gantt', label: 'Gantt', icon: GanttChartSquare, path: '/apps/gantt', roles: ALL },
                { id: 'chat', label: 'Chat', icon: MessageSquare, path: '/apps/chat', roles: ALL },
                { id: 'email', label: 'Email', icon: Mail, path: '/apps/email', roles: ALL },
            ],
        },
        {
            id: 'forms',
            label: 'Forms',
            icon: TextCursorInput,
            items: [
                { id: 'form-elements', label: 'Form Elements', icon: ToggleLeft, path: '/forms/elements', roles: ALL },
                { id: 'form-pickers', label: 'Pickers', icon: CalendarDays, path: '/forms/pickers', roles: ALL },
                { id: 'form-layouts', label: 'Form Layouts', icon: Rows3, path: '/forms/layouts', roles: ALL },
                { id: 'form-wizard', label: 'Form Wizard', icon: ListOrdered, path: '/forms/wizard', roles: ALL },
                { id: 'form-validation', label: 'Validation', icon: ShieldCheck, path: '/forms/validation', roles: ALL },
                { id: 'form-editor', label: 'Rich Editor', icon: PenLine, path: '/forms/editor', roles: ALL },
            ],
        },
        {
            id: 'tables',
            label: 'Tables & Data',
            icon: Table,
            items: [
                { id: 'tables-basic', label: 'Basic Tables', icon: Table2, path: '/tables/basic', roles: ALL },
                { id: 'tables-data', label: 'Data Table', icon: ListFilter, path: '/tables/data-table', roles: ALL },
                { id: 'charts', label: 'Charts Gallery', icon: PieChart, path: '/charts', roles: ALL },
            ],
        },
        {
            id: 'pages',
            label: 'Pages',
            icon: Files,
            items: [
                { id: 'profile', label: 'Profile', icon: UserCircle, path: '/pages/profile', roles: ALL },
                { id: 'account-settings', label: 'Account Settings', icon: Settings, path: '/settings', roles: ALL },
                { id: 'pricing', label: 'Pricing', icon: BadgeDollarSign, path: '/pages/pricing', roles: ALL },
                { id: 'invoice', label: 'Invoice', icon: Receipt, path: '/pages/invoice', roles: ALL },
                { id: 'faq', label: 'FAQ', icon: HelpCircle, path: '/pages/faq', roles: ALL },
                { id: 'timeline', label: 'Timeline', icon: History, path: '/pages/timeline', roles: ALL },
                { id: 'empty-states', label: 'Empty States', icon: Inbox, path: '/pages/empty-states', roles: ALL },
            ],
        },
        {
            id: 'system',
            label: 'System',
            icon: AlertTriangle,
            items: [
                { id: 'error-404', label: '404 Not Found', icon: FileQuestion, path: '/system/404', roles: ALL },
                { id: 'error-500', label: '500 Server Error', icon: ServerCrash, path: '/system/500', roles: ALL },
                { id: 'error-403', label: '403 Forbidden', icon: Lock, path: '/system/403', roles: ALL },
                { id: 'maintenance', label: 'Maintenance', icon: Hammer, path: '/system/maintenance', roles: ALL },
                { id: 'coming-soon', label: 'Coming Soon', icon: Rocket, path: '/system/coming-soon', roles: ALL },
                { id: 'ui-kit', label: 'UI Kit', icon: Palette, path: '/ui-kit', roles: ALL },
            ],
        },
    ],
};

/**
 * Filter a section's items by user roles; drop sections left empty.
 */
export function getMenuSectionsForRoles(roles: string[]): MenuSection[] {
    return menuConfig.sections
        .map((section) => ({
            ...section,
            items: section.items.filter((item) => item.roles.some((role) => roles.includes(role))),
        }))
        .filter((section) => section.items.length > 0);
}

/**
 * Flatten sections into top-level MenuItems (one dropdown per section).
 * Used by the horizontal navbar and its mobile sheet.
 */
export function getMenuItemsForRoles(roles: string[]): MenuItem[] {
    return getMenuSectionsForRoles(roles).map((section) => ({
        id: section.id,
        label: section.label,
        icon: section.icon,
        path: section.items[0]?.path ?? '#',
        roles: ALL,
        submenu: section.items,
    }));
}
