/**
 * Roles Content Page
 * Main roles management page using generic DataTable with server-side operations
 */

'use client';

import { useState, useCallback, useMemo } from 'react';
import { toast } from 'sonner';
import { Shield, ShieldCheck, ShieldX, LayoutGrid, LayoutList } from 'lucide-react';
import { PaginationState, SortingState } from '@tanstack/react-table';
import { DataTable, CardGrid, CardConfig } from '@/components/data-table';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/common';
import { rolesService } from './roles.service';
import { Role, RoleFilters } from './role.types';
import { getRoleColumns } from './role.columns';
import { RoleFormModal } from './RoleFormModal';
import { RoleViewModal } from './RoleViewModal';
import { RoleFormValues } from './role.schema';
import { useDataTable } from '@/hooks/use-data-table';

type ViewMode = 'table' | 'grid';

export function RolesContent() {
  const [formOpen, setFormOpen] = useState(false);
  const [viewOpen, setViewOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [selectedRole, setSelectedRole] = useState<Role | null>(null);
  const [formMode, setFormMode] = useState<'create' | 'edit'>('create');
  const [viewMode, setViewMode] = useState<ViewMode>('table');

  const fetchRoles = useCallback((filters: RoleFilters) => rolesService.findAll(filters), []);
  const { data, loading, filters, pagination, setFilters, setPage, setPageSize, setSorting, refresh } = useDataTable<
    Role,
    RoleFilters
  >(fetchRoles, { initialPageSize: 10 });

  // Convert between TanStack and useDataTable pagination state
  const tanstackPagination: PaginationState = {
    pageIndex: pagination.page - 1,
    pageSize: pagination.limit,
  };

  const handlePaginationChange = useCallback(
    (updater: PaginationState | ((old: PaginationState) => PaginationState)) => {
      const newState = typeof updater === 'function' ? updater(tanstackPagination) : updater;
      if (newState.pageIndex !== tanstackPagination.pageIndex) {
        setPage(newState.pageIndex + 1);
      }
      if (newState.pageSize !== tanstackPagination.pageSize) {
        setPageSize(newState.pageSize);
      }
    },
    [tanstackPagination, setPage, setPageSize]
  );

  const handleSortingChange = useCallback(
    (updater: SortingState | ((old: SortingState) => SortingState)) => {
      const currentSorting: SortingState = filters.sortBy
        ? [{ id: filters.sortBy, desc: filters.sortOrder === 'desc' }]
        : [];
      const newState = typeof updater === 'function' ? updater(currentSorting) : updater;
      if (newState.length > 0) {
        setSorting(newState[0].id, newState[0].desc ? 'desc' : 'asc');
      }
    },
    [filters.sortBy, filters.sortOrder, setSorting]
  );

  const handleSearchChange = useCallback(
    (value: string) => {
      setFilters({ search: value });
    },
    [setFilters]
  );

  const tanstackSorting: SortingState = filters.sortBy
    ? [{ id: filters.sortBy, desc: filters.sortOrder === 'desc' }]
    : [];

  const handleView = useCallback((role: Role) => {
    setSelectedRole(role);
    setViewOpen(true);
  }, []);

  const handleEdit = useCallback((role: Role) => {
    setSelectedRole(role);
    setFormMode('edit');
    setFormOpen(true);
  }, []);

  const handleDeleteClick = useCallback((role: Role) => {
    setSelectedRole(role);
    setDeleteOpen(true);
  }, []);

  const handleDeleteConfirm = async () => {
    if (!selectedRole) return;
    try {
      await rolesService.remove(selectedRole.id);
      toast.success('Role deleted successfully');
      refresh();
    } catch {
      toast.error('Failed to delete role');
    }
    setDeleteOpen(false);
  };

  const handleAdd = () => {
    setSelectedRole(null);
    setFormMode('create');
    setFormOpen(true);
  };

  const handleSubmit = async (formData: RoleFormValues) => {
    try {
      if (formMode === 'create') {
        await rolesService.create(formData);
        toast.success('Role created successfully');
      } else if (selectedRole) {
        await rolesService.update(selectedRole.id, formData);
        toast.success('Role updated successfully');
      }
      refresh();
    } catch {
      toast.error(`Failed to ${formMode} role`);
    }
  };

  const columns = useMemo(
    () => getRoleColumns({ onView: handleView, onEdit: handleEdit, onDelete: handleDeleteClick }),
    [handleView, handleEdit, handleDeleteClick]
  );

  const cardConfig: CardConfig<Role> = useMemo(
    () => ({
      title: (role) => role.name,
      description: (role) => role.description || 'No description',
      badges: (role) => role.permissions.slice(0, 3),
      onView: handleView,
      onEdit: handleEdit,
      onDelete: handleDeleteClick,
    }),
    [handleView, handleEdit, handleDeleteClick]
  );

  const stats = [
    { label: 'Total Roles', value: pagination.total, icon: Shield },
    { label: 'Active', value: data.filter((r) => r.isActive).length, icon: ShieldCheck },
    { label: 'Inactive', value: data.filter((r) => !r.isActive).length, icon: ShieldX },
  ];

  return (
    <div className="space-y-6 p-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Roles</h1>
          <p className="text-muted-foreground">Manage roles and permissions</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-md border">
            <Button
              variant={viewMode === 'table' ? 'secondary' : 'ghost'}
              size="icon"
              onClick={() => setViewMode('table')}
            >
              <LayoutList className="h-4 w-4" />
            </Button>
            <Button
              variant={viewMode === 'grid' ? 'secondary' : 'ghost'}
              size="icon"
              onClick={() => setViewMode('grid')}
            >
              <LayoutGrid className="h-4 w-4" />
            </Button>
          </div>
          <Button onClick={handleAdd}>Add Role</Button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {stats.map((stat) => (
          <Card key={stat.label}>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium">{stat.label}</CardTitle>
              <stat.icon className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stat.value}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      {viewMode === 'table' ? (
        <DataTable
          columns={columns}
          data={data}
          loading={loading}
          pagination={tanstackPagination}
          onPaginationChange={handlePaginationChange}
          pageCount={pagination.totalPages}
          sorting={tanstackSorting}
          onSortingChange={handleSortingChange}
          globalFilter={filters.search ?? ''}
          onGlobalFilterChange={handleSearchChange}
        />
      ) : (
        <CardGrid data={data} config={cardConfig} loading={loading} />
      )}

      <RoleFormModal
        open={formOpen}
        onOpenChange={setFormOpen}
        mode={formMode}
        role={selectedRole}
        onSubmit={handleSubmit}
      />
      <RoleViewModal open={viewOpen} onOpenChange={setViewOpen} role={selectedRole} />
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete Role"
        description={`Delete role "${selectedRole?.name}"?`}
        confirmLabel="Delete"
        onConfirm={handleDeleteConfirm}
      />
    </div>
  );
}
