/**
 * Users Service
 */

import { BaseCrudService, PaginatedResponse, apiClient } from '@/lib/services';
import { User, UserPayload, UserFilters, UserStats, BackendUser, transformUser } from './user.types';

class UsersService extends BaseCrudService<User, UserPayload, Partial<UserPayload>, UserFilters> {
    constructor() {
        super('/users');
    }

    /** Override findAll to transform nested roles to flat array */
    async findAll(filters?: UserFilters): Promise<PaginatedResponse<User>> {
        const params = this.buildFilterParams(filters);
        const response = await apiClient.get<PaginatedResponse<BackendUser>>(this.basePath, { params });
        return {
            data: response.data.map(transformUser),
            pagination: response.pagination,
        };
    }

    /** Override findOne to transform nested roles */
    async findOne(id: string): Promise<User> {
        const backendUser = await apiClient.get<BackendUser>(`${this.basePath}/${id}`);
        return transformUser(backendUser);
    }

    async getStats(): Promise<UserStats> {
        return this.findAll().then((res) => ({
            total: res.pagination.total,
            active: res.data.filter((u) => u.isActive).length,
            inactive: res.data.filter((u) => !u.isActive).length,
        }));
    }
}

export const usersService = new UsersService();

