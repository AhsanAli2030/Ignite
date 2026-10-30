/**
 * PaginatedGrid Component
 * Reusable grid component with backend pagination support
 */

'use client';

import * as React from 'react';
import { usePaginatedData, PaginatedResponse } from '@/hooks/use-paginated-data';
import { cn } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { AlertCircle, Loader2 } from 'lucide-react';

type ColumnConfig =
  | number
  | {
      sm?: number;
      md?: number;
      lg?: number;
      xl?: number;
    };

interface PaginatedGridProps<T> {
  /** Function to render each item */
  renderItem: (item: T, index: number) => React.ReactNode;

  /** Data fetching function - returns paginated response */
  fetchFn: (page: number, pageSize: number) => Promise<PaginatedResponse<T>>;

  /** Unique key extractor for React reconciliation */
  keyExtractor: (item: T) => string | number;

  /** Number of columns (responsive: { sm: 1, md: 2, lg: 4 }) */
  columns?: ColumnConfig;

  /** Gap between grid items (Tailwind spacing scale) */
  gap?: number;

  /** Items per page */
  pageSize?: number;

  /** Pagination mode */
  mode?: 'loadMore' | 'autoLoad';

  /** Auto-load threshold in pixels from bottom */
  threshold?: number;

  /** Additional CSS classes */
  className?: string;

  /** Empty state component */
  emptyState?: React.ReactNode;

  /** Loading skeleton count for initial load */
  skeletonCount?: number;

  /** Query key for TanStack Query cache */
  queryKey: readonly string[];
}

const COLUMN_CLASSES: Record<number, string> = {
  1: 'grid-cols-1',
  2: 'grid-cols-1 sm:grid-cols-2',
  3: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3',
  4: 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4',
  5: 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5',
  6: 'grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6',
};

function getColumnClasses(columns: ColumnConfig): string {
  if (typeof columns === 'number') {
    return COLUMN_CLASSES[columns] || COLUMN_CLASSES[4];
  }

  const classes: string[] = [];
  if (columns.sm) classes.push(`grid-cols-${columns.sm}`);
  if (columns.md) classes.push(`md:grid-cols-${columns.md}`);
  if (columns.lg) classes.push(`lg:grid-cols-${columns.lg}`);
  if (columns.xl) classes.push(`xl:grid-cols-${columns.xl}`);

  return classes.join(' ') || COLUMN_CLASSES[4];
}

function getGapClass(gap: number): string {
  return `gap-${gap}`;
}

export function PaginatedGrid<T>({
  renderItem,
  fetchFn,
  keyExtractor,
  columns = 4,
  gap = 6,
  pageSize = 20,
  mode = 'loadMore',
  threshold = 200,
  className,
  emptyState,
  skeletonCount = 8,
  queryKey,
}: PaginatedGridProps<T>) {
  const { items, isLoading, isFetchingNextPage, hasNextPage, fetchNextPage, error, refetch, pagination } =
    usePaginatedData<T>({
      queryKey,
      fetchFn,
      pageSize,
    });

  const sentinelRef = React.useRef<HTMLDivElement>(null);

  // Auto-load mode: Intersection Observer
  React.useEffect(() => {
    if (mode !== 'autoLoad' || !sentinelRef.current) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const [entry] = entries;
        if (entry.isIntersecting && hasNextPage && !isFetchingNextPage) {
          fetchNextPage();
        }
      },
      {
        rootMargin: `${threshold}px`,
      }
    );

    observer.observe(sentinelRef.current);

    return () => {
      observer.disconnect();
    };
  }, [mode, hasNextPage, isFetchingNextPage, fetchNextPage, threshold]);

  const columnClasses = getColumnClasses(columns);
  const gapClass = getGapClass(gap);

  // Error state
  if (error) {
    return (
      <Alert variant="destructive">
        <AlertCircle className="h-4 w-4" />
        <AlertTitle>Error</AlertTitle>
        <AlertDescription>
          <p className="mb-2">{error.message || 'Failed to load data'}</p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            Retry
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  // Loading state (initial)
  if (isLoading) {
    return (
      <div className={cn('grid', columnClasses, gapClass, className)}>
        {Array.from({ length: skeletonCount }).map((_, i) => (
          <Skeleton key={i} className="h-64 w-full" />
        ))}
      </div>
    );
  }

  // Empty state
  if (items.length === 0) {
    return (
      emptyState || (
        <div className="flex h-32 items-center justify-center rounded-md border text-muted-foreground">
          No results found.
        </div>
      )
    );
  }

  return (
    <div className="space-y-4">
      {/* Grid */}
      <div className={cn('grid', columnClasses, gapClass, className)}>
        {items.map((item, index) => (
          <React.Fragment key={keyExtractor(item)}>{renderItem(item, index)}</React.Fragment>
        ))}
      </div>

      {/* Load More Mode */}
      {mode === 'loadMore' && (
        <>
          {hasNextPage && (
            <div className="flex justify-center">
              <Button variant="outline" onClick={() => fetchNextPage()} disabled={isFetchingNextPage}>
                {isFetchingNextPage ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Loading...
                  </>
                ) : (
                  'Load More'
                )}
              </Button>
            </div>
          )}
          <div className="text-center text-sm text-muted-foreground">
            Showing {pagination.currentCount} of {pagination.totalCount}
          </div>
        </>
      )}

      {/* Auto-Load Mode */}
      {mode === 'autoLoad' && (
        <>
          {hasNextPage ? (
            <div ref={sentinelRef} className="flex justify-center py-4">
              {isFetchingNextPage && <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />}
            </div>
          ) : (
            <div className="text-center text-sm text-muted-foreground py-4">End of results</div>
          )}
        </>
      )}
    </div>
  );
}
