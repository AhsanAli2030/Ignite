/**
 * useModal Hook
 * Generic hook for managing modal state (industry-standard pattern)
 */

import { useState, useCallback } from 'react';

interface UseModalState<TData> {
  open: boolean;
  data: TData | null;
  mode: 'view' | 'create' | 'edit';
}

interface UseModalReturn<TData> {
  /** Current modal state */
  state: UseModalState<TData>;
  /** Open modal in view mode */
  openView: (data: TData) => void;
  /** Open modal in create mode */
  openCreate: () => void;
  /** Open modal in edit mode */
  openEdit: (data: TData) => void;
  /** Close modal */
  close: () => void;
  /** Whether modal is open */
  isOpen: boolean;
  /** Current data */
  data: TData | null;
  /** Current mode */
  mode: 'view' | 'create' | 'edit';
}

/**
 * Hook for managing modal state with view/create/edit modes
 *
 * @example
 * ```tsx
 * const userModal = useModal<User>();
 *
 * // Open in different modes
 * userModal.openView(user);
 * userModal.openCreate();
 * userModal.openEdit(user);
 *
 * // Use in component
 * <FormDialog
 *   open={userModal.isOpen && userModal.mode !== 'view'}
 *   onOpenChange={(open) => !open && userModal.close()}
 *   ...
 * />
 * ```
 */
export function useModal<TData>(): UseModalReturn<TData> {
  const [state, setState] = useState<UseModalState<TData>>({
    open: false,
    data: null,
    mode: 'view',
  });

  const openView = useCallback((data: TData) => {
    setState({ open: true, data, mode: 'view' });
  }, []);

  const openCreate = useCallback(() => {
    setState({ open: true, data: null, mode: 'create' });
  }, []);

  const openEdit = useCallback((data: TData) => {
    setState({ open: true, data, mode: 'edit' });
  }, []);

  const close = useCallback(() => {
    setState((prev) => ({ ...prev, open: false }));
  }, []);

  return {
    state,
    openView,
    openCreate,
    openEdit,
    close,
    isOpen: state.open,
    data: state.data,
    mode: state.mode,
  };
}

/**
 * Hook for managing delete confirmation state
 */
export function useConfirmModal<TData>() {
  const [state, setState] = useState<{ open: boolean; data: TData | null }>({
    open: false,
    data: null,
  });

  const open = useCallback((data: TData) => {
    setState({ open: true, data });
  }, []);

  const close = useCallback(() => {
    setState({ open: false, data: null });
  }, []);

  return {
    isOpen: state.open,
    data: state.data,
    open,
    close,
  };
}
