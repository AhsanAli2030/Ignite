/**
 * Base CRUD Service
 * Generic service class for common CRUD operations
 */

import { apiClient } from './api-client';

export interface PaginatedResponse<T> {
    data: T[];
    pagination: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
    };
}

export interface BaseFilters {
    search?: string;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
    page?: number;
    limit?: number;
}

export abstract class BaseCrudService<
    TEntity,
    TCreatePayload,
    TUpdatePayload = Partial<TCreatePayload>,
    TFilters extends BaseFilters = BaseFilters
> {
    protected basePath: string;

    constructor(basePath: string) {
        this.basePath = basePath;
    }

    protected buildFilterParams(filters?: TFilters): Record<string, string> {
        if (!filters) return {};

        const params: Record<string, string> = {};
        Object.entries(filters).forEach(([key, value]) => {
            if (value !== undefined && value !== null && value !== '') {
                params[key] = String(value);
            }
        });
        return params;
    }

    async findAll(filters?: TFilters): Promise<PaginatedResponse<TEntity>> {
        const params = this.buildFilterParams(filters);
        return apiClient.get<PaginatedResponse<TEntity>>(this.basePath, { params });
    }

    async findOne(id: string): Promise<TEntity> {
        return apiClient.get<TEntity>(`${this.basePath}/${id}`);
    }

    async create(data: TCreatePayload): Promise<TEntity> {
        return apiClient.post<TEntity>(this.basePath, data);
    }

    async update(id: string, data: TUpdatePayload): Promise<TEntity> {
        return apiClient.patch<TEntity>(`${this.basePath}/${id}`, data);
    }

    async remove(id: string): Promise<void> {
        return apiClient.delete(`${this.basePath}/${id}`);
    }
}
