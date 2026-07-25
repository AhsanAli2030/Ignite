/**
 * Users Content Page
 * Main users management page using generic components and hooks
 */

'use client';

import { useCallback, useMemo } from 'react';
import { toast } from 'sonner';
import { Users, UserCheck, UserX, LayoutGrid, LayoutList } from 'lucide-react';
import { PaginationState, SortingState, ColumnFiltersState } from '@tanstack/react-table';
import { DataTable, CardGrid, DataTableFacetedFilter } from '@/components/data-table';
import { FormDialog } from '@/components/form';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog, ViewModal } from '@/components/common';
import { useDataTable, useModal, useConfirmModal } from '@/hooks';
import { buildFormFields, buildCardConfig, buildViewFields, getFilterableFields } from '@/lib/field-registry';
import { usersService } from './users.service';
import { User, UserFilters } from './user.types';
import { getUserColumns } from './user.columns';
import { userSchema, UserFormValues } from './user.schema';
import { userFields, userFullNameField } from './user.fields';
import { useState } from 'react';

type ViewMode = 'table' | 'grid';

export function UsersContent() {
  const [viewMode, setViewMode] = useState<ViewMode>('table');

  // Modal hooks
  const formModal = useModal<User>();
  const viewModal = useModal<User>();
  const deleteModal = useConfirmModal<User>();

  // Data fetching
  const fetchUsers = useCallback((filters: UserFilters) => usersService.findAll(filters), []);
  const { data, loading, filters, pagination, setFilters, setPage, setPageSize, setSorting, refresh } = useDataTable<
    User,
    UserFilters
  >(fetchUsers, { initialPageSize: 10 });

  // Pagination handlers
  const tanstackPagination: PaginationState = {
    pageIndex: pagination.page - 1,
    pageSize: pagination.limit,
  };

  const handlePaginationChange = useCallback(
    (updater: PaginationState | ((old: PaginationState) => PaginationState)) => {
      const newState = typeof updater === 'function' ? updater(tanstackPagination) : updater;
      if (newState.pageIndex !== tanstackPagination.pageIndex) setPage(newState.pageIndex + 1);
      if (newState.pageSize !== tanstackPagination.pageSize) setPageSize(newState.pageSize);
    },
    [tanstackPagination, setPage, setPageSize]
  );

  // Sorting handlers
  const tanstackSorting: SortingState = filters.sortBy
    ? [{ id: filters.sortBy, desc: filters.sortOrder === 'desc' }]
    : [];

  const handleSortingChange = useCallback(
    (updater: SortingState | ((old: SortingState) => SortingState)) => {
      const currentSorting: SortingState = filters.sortBy
        ? [{ id: filters.sortBy, desc: filters.sortOrder === 'desc' }]
        : [];
      const newState = typeof updater === 'function' ? updater(currentSorting) : updater;
      if (newState.length > 0) setSorting(newState[0].id, newState[0].desc ? 'desc' : 'asc');
    },
    [filters.sortBy, filters.sortOrder, setSorting]
  );

  // Column filters handler - syncs with backend
  const handleColumnFiltersChange = useCallback(
    (updater: ColumnFiltersState | ((old: ColumnFiltersState) => ColumnFiltersState)) => {
      const newFilters = typeof updater === 'function' ? updater([]) : updater;
      // Find isActive filter and sync with backend
      const activeFilter = newFilters.find((f) => f.id === 'isActive');
      if (activeFilter) {
        const values = activeFilter.value as string[];
        if (values.length === 1) {
          // Sync to backend filter as boolean
          setFilters({ isActive: values[0] === 'true' });
        } else {
          setFilters({ isActive: undefined });
        }
      } else {
        setFilters({ isActive: undefined });
      }
    },
    [setFilters]
  );

  // CRUD handlers
  const handleSubmit = async (formData: UserFormValues) => {
    try {
      if (formModal.mode === 'create') {
        await usersService.create(formData);
        toast.success('User created successfully');
      } else if (formModal.data) {
        await usersService.update(formModal.data.id, formData);
        toast.success('User updated successfully');
      }
      refresh();
    } catch {
      toast.error(`Failed to ${formModal.mode} user`);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteModal.data) return;
    try {
      await usersService.remove(deleteModal.data.id);
      toast.success('User deleted successfully');
      refresh();
    } catch {
      toast.error('Failed to delete user');
    }
    deleteModal.close();
  };

  // Column configuration
  const columns = useMemo(
    () =>
      getUserColumns({
        onView: viewModal.openView,
        onEdit: formModal.openEdit,
        onDelete: deleteModal.open,
      }),
    [viewModal.openView, formModal.openEdit, deleteModal.open]
  );

  // Card configuration - derived from field registry
  const cardConfig = useMemo(
    () =>
      buildCardConfig([userFullNameField, ...userFields], {
        onView: viewModal.openView,
        onEdit: formModal.openEdit,
        onDelete: deleteModal.open,
      }),
    [viewModal.openView, formModal.openEdit, deleteModal.open]
  );

  // Form fields - derived from field registry
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const formFieldsConfig = useMemo(() => buildFormFields(userFields) as any[], []);

  // View fields - derived from field registry
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const viewFieldsConfig = useMemo(() => buildViewFields([userFullNameField, ...userFields]) as any[], []);

  // Filterable fields - derived from field registry
  const filterableFields = useMemo(() => getFilterableFields(userFields), []);

  // Stats
  const stats = [
    { label: 'Total Users', value: pagination.total, icon: Users },
    { label: 'Active', value: data.filter((u) => u.isActive).length, icon: UserCheck },
    { label: 'Inactive', value: data.filter((u) => !u.isActive).length, icon: UserX },
  ];

  // Form default values
  const formDefaultValues = useMemo(
    () =>
      formModal.data
        ? {
            email: formModal.data.email,
            firstName: formModal.data.firstName,
            lastName: formModal.data.lastName,
            password: '',
            roles: formModal.data.roles,
            isActive: formModal.data.isActive,
          }
        : { email: '', firstName: '', lastName: '', password: '', roles: [], isActive: true },
    [formModal.data]
  );

  return (
    <div className="space-y-6 p-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Users</h1>
          <p className="text-muted-foreground">Manage user accounts and permissions</p>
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
          <Button onClick={formModal.openCreate}>Add User</Button>
        </div>
      </div>

      {/* Stats */}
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

      {/* Data View */}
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
          onGlobalFilterChange={(v) => setFilters({ search: v })}
          onColumnFiltersChange={handleColumnFiltersChange}
          renderFilters={(table) => (
            <>
              {filterableFields.map((filter) => (
                <DataTableFacetedFilter
                  key={filter.key}
                  column={table.getColumn(filter.key)}
                  title={filter.label}
                  options={filter.options}
                />
              ))}
            </>
          )}
        />
      ) : (
        <CardGrid data={data} config={cardConfig} loading={loading} />
      )}

      {/* Form Dialog */}
      <FormDialog<UserFormValues>
        open={formModal.isOpen && formModal.mode !== 'view'}
        onOpenChange={(open) => !open && formModal.close()}
        title={formModal.mode === 'create' ? 'Create User' : 'Edit User'}
        description={formModal.mode === 'create' ? 'Add a new user.' : 'Update user details.'}
        fields={formFieldsConfig}
        schema={userSchema}
        defaultValues={formDefaultValues}
        onSubmit={handleSubmit}
        columns={2}
      />

      {/* View Modal */}
      <ViewModal<User>
        open={viewModal.isOpen}
        onOpenChange={(open) => !open && viewModal.close()}
        title={viewModal.data ? `${viewModal.data.firstName} ${viewModal.data.lastName}` : 'User Details'}
        data={viewModal.data}
        fields={viewFieldsConfig}
        avatar={(u) => u.avatar}
      />

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={deleteModal.isOpen}
        onOpenChange={(open) => !open && deleteModal.close()}
        title="Delete User"
        description={`Delete ${deleteModal.data?.firstName} ${deleteModal.data?.lastName}?`}
        confirmLabel="Delete"
        onConfirm={handleDeleteConfirm}
      />
    </div>
  );
}
