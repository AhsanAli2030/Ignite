/**
 * Auth Types
 * Types for authentication API responses and payloads
 */

import { User } from '@/lib/stores/auth.store';

/** Login request payload */
export interface LoginPayload {
    email: string;
    password: string;
}

/** Register request payload */
export interface RegisterPayload {
    email: string;
    password: string;
    firstName: string;
    lastName: string;
}

/** Permission as returned from backend */
export interface BackendPermission {
    id: string;
    name: string;
    description?: string;
    createdAt: string;
    updatedAt: string;
    creatorId?: string | null;
    permissionGroup: string;
}

/** Role permission join */
export interface BackendRolePermission {
    roleId: string;
    permissionId: string;
    assignedAt: string;
    permission: BackendPermission;
}

/** Role as returned from Prisma join table */
export interface BackendRole {
    id: string;
    name: string;
    description?: string;
    createdAt: string;
    updatedAt: string;
    creatorId?: string | null;
    permissions: BackendRolePermission[];
}

/** User role join */
export interface BackendUserRole {
    userId: string;
    roleId: string;
    assignedAt: string;
    role: BackendRole;
}

/** User permission join */
export interface BackendUserPermission {
    userId: string;
    permissionId: string;
    assignedAt: string;
    permission: BackendPermission;
}

/** User as returned from backend API */
export interface BackendUser {
    userId: string;
    email: string;
    phoneNumber?: string;
    fullName?: string;
    firstName: string;
    lastName: string;
    dateOfBirth?: string;
    gender?: string;
    emergencyContactName?: string;
    emergencyContactPhone?: string;
    emergencyContactRelation?: string;
    zip?: string | null;
    isActive: boolean;
    isEmailVerified: boolean;
    createdAt: string;
    updatedAt: string;
    permissions: BackendUserPermission[];
    roles: BackendUserRole[];
}

/** Raw login response from backend */
export interface BackendLoginResponse {
    user: BackendUser;
    accessToken: string;
    expiresAt: number;
}

/** Normalized login response for frontend */
export interface LoginResponse {
    user: User;
    accessToken: string;
    expiresAt: number;
}

/**
 * Transform backend user to frontend User type
 * Flattens nested roles to string array of role names
 */
export function transformUser(backendUser: BackendUser): User {
    return {
        id: backendUser.userId,
        email: backendUser.email,
        firstName: backendUser.firstName,
        lastName: backendUser.lastName,
        fullName: backendUser.fullName || `${backendUser.firstName} ${backendUser.lastName}`,
        avatar: undefined,
        roles: backendUser.roles.map((ur) => ur.role.name),
    };
}
