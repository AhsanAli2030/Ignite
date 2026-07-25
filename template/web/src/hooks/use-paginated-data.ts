/**
 * usePaginatedData Hook
 * Custom hook for managing paginated data with TanStack Query's useInfiniteQuery
 */

'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

export interface PaginatedResponse<T> {
  data: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

interface UsePaginatedDataOptions<T> {
  queryKey: readonly string[];
  fetchFn: (page: number, pageSize: number) => Promise<PaginatedResponse<T>>;
  pageSize: number;
  enabled?: boolean;
}

interface UsePaginatedDataResult<T> {
  /** Flattened array of all loaded items */
  items: T[];

  /** Loading state for initial fetch */
  isLoading: boolean;

  /** Loading state for subsequent pages */
  isFetchingNextPage: boolean;

  /** Whether more pages are available */
  hasNextPage: boolean;

  /** Function to load next page */
  fetchNextPage: () => void;

  /** Error state */
  error: Error | null;

  /** Refetch all data */
  refetch: () => void;

  /** Pagination metadata */
  pagination: {
    currentCount: number;
    totalCount: number;
    currentPage: number;
    totalPages: number;
  };
}

export function usePaginatedData<T>({
  queryKey,
  fetchFn,
  pageSize,
  enabled = true,
}: UsePaginatedDataOptions<T>): UsePaginatedDataResult<T> {
  const { data, isLoading, isFetchingNextPage, hasNextPage, fetchNextPage, error, refetch } = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam = 1 }) => fetchFn(pageParam, pageSize),
    getNextPageParam: (lastPage) => {
      const { page, totalPages } = lastPage.pagination;
      return page < totalPages ? page + 1 : undefined;
    },
    initialPageParam: 1,
    enabled,
  });

  // Flatten pages into single items array
  const items = useMemo(() => {
    return data?.pages.flatMap((page) => page.data) ?? [];
  }, [data]);

  // Calculate pagination metadata
  const pagination = useMemo(() => {
    if (!data?.pages.length) {
      return {
        currentCount: 0,
        totalCount: 0,
        currentPage: 0,
        totalPages: 0,
      };
    }

    const lastPage = data.pages[data.pages.length - 1];
    const currentCount = items.length;
    const totalCount = lastPage.pagination.total;
    const currentPage = lastPage.pagination.page;
    const totalPages = lastPage.pagination.totalPages;

    return {
      currentCount,
      totalCount,
      currentPage,
      totalPages,
    };
  }, [data, items.length]);

  return {
    items,
    isLoading,
    isFetchingNextPage,
    hasNextPage: hasNextPage ?? false,
    fetchNextPage,
    error: error as Error | null,
    refetch,
    pagination,
  };
}
