/**
 * User Types
 */

/** Role as returned from Prisma join table */
export interface BackendUserRole {
    id: string;
    userId: string;
    roleId: string;
    role: {
        id: string;
        name: string;
        displayName?: string;
    };
}

/** User as returned from backend API */
export interface BackendUser {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    avatar?: string;
    roles: BackendUserRole[];
    isActive: boolean;
    createdAt: string;
    updatedAt: string;
}

/** Frontend User with flattened roles */
export interface User {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    avatar?: string;
    roles: string[];
    isActive: boolean;
    createdAt: string;
    updatedAt: string;
}

/** Transform backend user to frontend user */
export function transformUser(backendUser: BackendUser): User {
    return {
        ...backendUser,
        roles: backendUser.roles.map((ur) => ur.role.name),
    };
}

export interface UserPayload {
    email: string;
    firstName: string;
    lastName: string;
    password?: string;
    roles?: string[];
    isActive?: boolean;
}

export interface UserFilters {
  search?: string;
  isActive?: boolean;
  role?: string;
  sortBy?: keyof User;
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

export interface UserStats {
    total: number;
    active: number;
    inactive: number;
}

