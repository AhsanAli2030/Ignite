/**
 * DataManagementContent
 * Generic page wrapper for CRUD data management with stats, search, filters, and table
 */

'use client';

import { useState } from 'react';
import { Search, Filter, RefreshCw, Plus, LayoutGrid, Table as TableIcon, AlertCircle } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';

export interface StatCard {
    key: string;
    label: string;
    value: number | string;
    icon?: React.ReactNode;
}

export interface DataManagementContentProps<T> {
    title: string;
    description: string;
    stats?: StatCard[];
    data: T[];
    loading: boolean;
    error: string | null;
    searchValue: string;
    onSearchChange: (value: string) => void;
    onRefresh: () => void;
    onAdd?: () => void;
    addButtonLabel?: string;
    children: React.ReactNode;
    filterPanel?: React.ReactNode;
}

export function DataManagementContent<T>({
    title,
    description,
    stats,
    data,
    loading,
    error,
    searchValue,
    onSearchChange,
    onRefresh,
    onAdd,
    addButtonLabel = 'Add New',
    children,
    filterPanel,
}: DataManagementContentProps<T>) {
    const [showFilters, setShowFilters] = useState(false);
    const [viewMode, setViewMode] = useState<'table' | 'card'>('table');

    return (
        <div className="space-y-6">
            {/* Header */}
            <div>
                <h1 className="text-3xl font-bold">{title}</h1>
                <p className="text-muted-foreground">{description}</p>
            </div>

            {/* Stats */}
            {stats && stats.length > 0 && (
                <div className="grid gap-4 md:grid-cols-4">
                    {stats.map((stat) => (
                        <Card key={stat.key}>
                            <CardHeader className="flex flex-row items-center justify-between pb-2">
                                <CardTitle className="text-sm font-medium">{stat.label}</CardTitle>
                                {stat.icon}
                            </CardHeader>
                            <CardContent>
                                <div className="text-2xl font-bold">{stat.value}</div>
                            </CardContent>
                        </Card>
                    ))}
                </div>
            )}

            {/* Controls */}
            <div className="flex items-center gap-4">
                <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        placeholder={`Search ${title.toLowerCase()}...`}
                        value={searchValue}
                        onChange={(e) => onSearchChange(e.target.value)}
                        className="pl-10"
                    />
                </div>

                <div className="flex items-center gap-2 rounded-lg border p-1">
                    <Button
                        variant={viewMode === 'table' ? 'secondary' : 'ghost'}
                        size="sm"
                        onClick={() => setViewMode('table')}
                    >
                        <TableIcon className="h-4 w-4" />
                    </Button>
                    <Button
                        variant={viewMode === 'card' ? 'secondary' : 'ghost'}
                        size="sm"
                        onClick={() => setViewMode('card')}
                    >
                        <LayoutGrid className="h-4 w-4" />
                    </Button>
                </div>

                {filterPanel && (
                    <Button
                        variant={showFilters ? 'secondary' : 'outline'}
                        onClick={() => setShowFilters(!showFilters)}
                    >
                        <Filter className="mr-2 h-4 w-4" />
                        Filters
                    </Button>
                )}

                <Button variant="outline" onClick={onRefresh} disabled={loading}>
                    <RefreshCw className={cn('mr-2 h-4 w-4', loading && 'animate-spin')} />
                    Refresh
                </Button>

                {onAdd && (
                    <Button onClick={onAdd}>
                        <Plus className="mr-2 h-4 w-4" />
                        {addButtonLabel}
                    </Button>
                )}
            </div>

            {/* Filter Panel */}
            {showFilters && filterPanel && <div className="rounded-lg border p-4">{filterPanel}</div>}

            {/* Error */}
            {error && (
                <div className="flex items-center gap-2 rounded-lg border border-destructive bg-destructive/10 p-4 text-destructive">
                    <AlertCircle className="h-5 w-5" />
                    <span>{error}</span>
                </div>
            )}

            {/* Content */}
            <div className="relative">
                {loading && (
                    <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/80">
                        <RefreshCw className="h-8 w-8 animate-spin text-muted-foreground" />
                    </div>
                )}
                {children}
            </div>
        </div>
    );
}
