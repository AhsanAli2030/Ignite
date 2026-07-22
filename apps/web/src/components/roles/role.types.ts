/**
 * Role Types
 */

export interface Role {
    id: string;
    name: string;
    description?: string;
    permissions: string[];
    isActive: boolean;
    createdAt: string;
    updatedAt: string;
}

export interface RolePayload {
    name: string;
    description?: string;
    permissions?: string[];
    isActive?: boolean;
}

export interface RoleFilters {
    search?: string;
    status?: 'active' | 'inactive';
    sortBy?: keyof Role;
    sortOrder?: 'asc' | 'desc';
    page?: number;
    limit?: number;
}

export interface RoleStats {
    total: number;
    active: number;
    inactive: number;
}

/** Available permissions in the system */
export const AVAILABLE_PERMISSIONS = [
    'users.read',
    'users.write',
    'users.delete',
    'roles.read',
    'roles.write',
    'roles.delete',
    'content.read',
    'content.write',
    'content.delete',
    'settings.read',
    'settings.write',
] as const;

export type Permission = (typeof AVAILABLE_PERMISSIONS)[number];
