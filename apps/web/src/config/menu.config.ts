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
    Store,
    LayoutGrid,
    Users,
    Shield,
    Package,
    ClipboardList,
    Columns3,
    Calendar,
    GanttChartSquare,
    Network,
    Database,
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
                { id: 'analytics', label: 'Analytics', icon: BarChart3, path: '/template/dashboard', roles: ALL },
                { id: 'crm', label: 'CRM', icon: HeartHandshake, path: '/template/dashboards/crm', roles: ALL },
            ],
        },
        {
            id: 'ecommerce',
            label: 'eCommerce',
            icon: Store,
            items: [
                { id: 'ecomm-dashboard', label: 'eComm Dashboard', icon: ShoppingCart, path: '/template/dashboards/ecommerce', roles: ALL },
                { id: 'products', label: 'Products', icon: Package, path: '/template/apps/products', roles: ALL },
                { id: 'orders', label: 'Orders', icon: ClipboardList, path: '/template/apps/orders', roles: ALL },
                { id: 'cart', label: 'Cart', icon: ShoppingBag, path: '/template/apps/cart', roles: ALL },
                { id: 'customers', label: 'Customers', icon: Users, path: '/template/apps/customers', roles: ALL },
            ],
        },
        {
            id: 'apps',
            label: 'Apps',
            icon: LayoutGrid,
            items: [
                { id: 'roles', label: 'Roles', icon: Shield, path: '/template/admin/roles', roles: ['ADMIN'] },
                { id: 'kanban', label: 'Kanban Board', icon: Columns3, path: '/template/apps/kanban', roles: ALL },
                { id: 'erd', label: 'ERD Viewer', icon: Network, path: '/template/apps/erd', roles: ALL },
                { id: 'erd-atlas', label: 'Schema Atlas', icon: Database, path: '/template/apps/erd-atlas', roles: ALL },
                { id: 'calendar', label: 'Calendar', icon: Calendar, path: '/template/apps/calendar', roles: ALL },
                { id: 'gantt', label: 'Gantt', icon: GanttChartSquare, path: '/template/apps/gantt', roles: ALL },
                { id: 'chat', label: 'Chat', icon: MessageSquare, path: '/template/apps/chat', roles: ALL },
                { id: 'email', label: 'Email', icon: Mail, path: '/template/apps/email', roles: ALL },
            ],
        },
        {
            id: 'forms',
            label: 'Forms',
            icon: TextCursorInput,
            items: [
                { id: 'form-elements', label: 'Form Elements', icon: ToggleLeft, path: '/template/forms/elements', roles: ALL },
                { id: 'form-pickers', label: 'Pickers', icon: CalendarDays, path: '/template/forms/pickers', roles: ALL },
                { id: 'form-layouts', label: 'Form Layouts', icon: Rows3, path: '/template/forms/layouts', roles: ALL },
                { id: 'form-wizard', label: 'Form Wizard', icon: ListOrdered, path: '/template/forms/wizard', roles: ALL },
                { id: 'form-validation', label: 'Validation', icon: ShieldCheck, path: '/template/forms/validation', roles: ALL },
                { id: 'form-editor', label: 'Rich Editor', icon: PenLine, path: '/template/forms/editor', roles: ALL },
            ],
        },
        {
            id: 'tables',
            label: 'Tables & Data',
            icon: Table,
            items: [
                { id: 'tables-basic', label: 'Basic Tables', icon: Table2, path: '/template/tables/basic', roles: ALL },
                { id: 'tables-data', label: 'Data Table', icon: ListFilter, path: '/template/tables/data-table', roles: ALL },
                { id: 'charts', label: 'Charts Gallery', icon: PieChart, path: '/template/charts', roles: ALL },
            ],
        },
        {
            id: 'pages',
            label: 'Pages',
            icon: Files,
            items: [
                { id: 'profile', label: 'Profile', icon: UserCircle, path: '/template/pages/profile', roles: ALL },
                { id: 'account-settings', label: 'Account Settings', icon: Settings, path: '/template/settings', roles: ALL },
                { id: 'pricing', label: 'Pricing', icon: BadgeDollarSign, path: '/template/pages/pricing', roles: ALL },
                { id: 'invoice', label: 'Invoice', icon: Receipt, path: '/template/pages/invoice', roles: ALL },
                { id: 'faq', label: 'FAQ', icon: HelpCircle, path: '/template/pages/faq', roles: ALL },
                { id: 'timeline', label: 'Timeline', icon: History, path: '/template/pages/timeline', roles: ALL },
                { id: 'empty-states', label: 'Empty States', icon: Inbox, path: '/template/pages/empty-states', roles: ALL },
            ],
        },
        {
            id: 'system',
            label: 'System',
            icon: AlertTriangle,
            items: [
                { id: 'error-404', label: '404 Not Found', icon: FileQuestion, path: '/template/system/404', roles: ALL },
                { id: 'error-500', label: '500 Server Error', icon: ServerCrash, path: '/template/system/500', roles: ALL },
                { id: 'error-403', label: '403 Forbidden', icon: Lock, path: '/template/system/403', roles: ALL },
                { id: 'maintenance', label: 'Maintenance', icon: Hammer, path: '/template/system/maintenance', roles: ALL },
                { id: 'coming-soon', label: 'Coming Soon', icon: Rocket, path: '/template/system/coming-soon', roles: ALL },
                { id: 'ui-kit', label: 'UI Kit', icon: Palette, path: '/template/ui-kit', roles: ALL },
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
