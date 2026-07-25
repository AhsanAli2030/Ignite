/**
 * Card Grid Component
 * Generic card grid for displaying data in card format
 */

'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { CardGridProps } from './data-table.types';
import { DataTableRowActions } from './DataTableRowActions';

export function CardGrid<TData extends object>({ data, config, loading = false, columns = 3 }: CardGridProps<TData>) {
  const gridCols = {
    1: 'grid-cols-1',
    2: 'grid-cols-1 md:grid-cols-2',
    3: 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3',
    4: 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4',
  };

  if (loading) {
    return (
      <div className={`grid gap-4 ${gridCols[columns]}`}>
        {Array.from({ length: 6 }).map((_, i) => (
          <Card key={i}>
            <CardHeader className="pb-2">
              <Skeleton className="h-5 w-1/2" />
              <Skeleton className="h-4 w-3/4" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-20 w-full" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <div className="flex h-32 items-center justify-center rounded-md border text-muted-foreground">No results.</div>
    );
  }

  return (
    <div className={`grid gap-4 ${gridCols[columns]}`}>
      {data.map((row, index) => (
        <Card key={index} className="overflow-hidden">
          <CardHeader className="pb-2">
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                {config.avatar && (
                  <>
                    {config.avatar(row) ? (
                      <img
                        src={config.avatar(row)}
                        alt={config.title(row)}
                        className="h-10 w-10 shrink-0 rounded-full object-cover"
                      />
                    ) : (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-medium">
                        {config.title(row).charAt(0)}
                      </div>
                    )}
                  </>
                )}
                <div className="min-w-0 flex-1">
                  <CardTitle className="truncate text-base">{config.title(row)}</CardTitle>
                  {config.description && (
                    <CardDescription className="truncate">{config.description(row)}</CardDescription>
                  )}
                </div>
              </div>
              {(config.onView || config.onEdit || config.onDelete) && (
                <div className="shrink-0">
                  <DataTableRowActions
                    row={row}
                    onView={config.onView}
                    onEdit={config.onEdit}
                    onDelete={config.onDelete}
                  />
                </div>
              )}
            </div>
          </CardHeader>
          {(config.badges || config.content) && (
            <CardContent>
              {config.badges && (
                <div className="flex flex-wrap gap-1">
                  {config.badges(row).map((badge, i) => (
                    <Badge key={i} variant="outline" className="text-xs">
                      {badge}
                    </Badge>
                  ))}
                </div>
              )}
              {config.content && <div className="mt-2">{config.content(row)}</div>}
            </CardContent>
          )}
        </Card>
      ))}
    </div>
  );
}
