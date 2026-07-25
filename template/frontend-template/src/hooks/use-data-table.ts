/**
 * useDataTable Hook
 * Generic hook for managing table state (pagination, sorting, filtering)
 */

'use client';

import { useState, useCallback, useEffect } from 'react';
import { BaseFilters, PaginatedResponse } from '@/lib/services';

interface UseDataTableOptions<TFilters extends BaseFilters> {
    initialFilters?: Partial<TFilters>;
    initialPageSize?: number;
}

interface UseDataTableReturn<T, TFilters extends BaseFilters> {
    data: T[];
    loading: boolean;
    error: string | null;
    filters: TFilters;
    pagination: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
    };
    setFilters: (filters: Partial<TFilters>) => void;
    setPage: (page: number) => void;
    setPageSize: (size: number) => void;
    setSorting: (sortBy: string, sortOrder: 'asc' | 'desc') => void;
    refresh: () => void;
    clearFilters: () => void;
}

export function useDataTable<T, TFilters extends BaseFilters>(
    fetchFn: (filters: TFilters) => Promise<PaginatedResponse<T>>,
    options: UseDataTableOptions<TFilters> = {}
): UseDataTableReturn<T, TFilters> {
    const { initialFilters = {}, initialPageSize = 10 } = options;

    const [data, setData] = useState<T[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [filters, setFiltersState] = useState<TFilters>({
        page: 1,
        limit: initialPageSize,
        sortOrder: 'desc',
        ...initialFilters,
    } as TFilters);
    const [pagination, setPagination] = useState({
        page: 1,
        limit: initialPageSize,
        total: 0,
        totalPages: 0,
    });

    const fetchData = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const response = await fetchFn(filters);
            setData(response.data);
            setPagination(response.pagination);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to fetch data');
        } finally {
            setLoading(false);
        }
    }, [fetchFn, filters]);

    useEffect(() => {
        fetchData();
    }, [fetchData]);

    const setFilters = useCallback((newFilters: Partial<TFilters>) => {
        setFiltersState((prev) => ({ ...prev, ...newFilters, page: 1 }));
    }, []);

    const setPage = useCallback((page: number) => {
        setFiltersState((prev) => ({ ...prev, page }));
    }, []);

    const setPageSize = useCallback((limit: number) => {
        setFiltersState((prev) => ({ ...prev, limit, page: 1 }));
    }, []);

    const setSorting = useCallback((sortBy: string, sortOrder: 'asc' | 'desc') => {
        setFiltersState((prev) => ({ ...prev, sortBy, sortOrder }));
    }, []);

    const clearFilters = useCallback(() => {
        setFiltersState({
            page: 1,
            limit: initialPageSize,
            sortOrder: 'desc',
        } as TFilters);
    }, [initialPageSize]);

    return {
        data,
        loading,
        error,
        filters,
        pagination,
        setFilters,
        setPage,
        setPageSize,
        setSorting,
        refresh: fetchData,
        clearFilters,
    };
}
