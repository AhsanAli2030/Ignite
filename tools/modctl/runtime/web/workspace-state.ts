/**
 * A1: the workspace the session works in, shared by the boot sync, the gate and the switcher. Kept apart from the
 * account pages so the layouts can read it without importing them.
 */
import { create } from 'zustand';
import { useAuthStore } from '@/lib/stores';
import { SPEC } from './spec';

interface WorkspaceState {
  /** the active workspace has been read for this session (pages gated on workspace roles wait for it) */
  synced: boolean;
  id: string | null;
  name: string | null;
  role: string | null;
  manage: boolean;
  owner: boolean;
  set: (s: Partial<Omit<WorkspaceState, 'set'>>) => void;
}

export const useWorkspace = create<WorkspaceState>((set) => ({ synced: false, id: null, name: null, role: null, manage: false, owner: false, set: (s) => set(s) }));

const WORKSPACE_ROLES = new Set(SPEC.tenancy?.roles.map((r) => r.name) ?? []);

/** The session's roles with the active workspace's role in front (the account's own kept after it). */
export function withWorkspaceRole(roles: readonly string[], role: string | null): string[] {
  const own = roles.filter((r) => !WORKSPACE_ROLES.has(r));
  return role ? [role, ...own] : own;
}

/** True once a workspace app knows which workspace (and so which role) this session is in. */
export function useWorkspaceReady(): boolean {
  const synced = useWorkspace((s) => s.synced);
  const signedIn = useAuthStore((s) => s.isAuthenticated);
  return !SPEC.tenancy || !signedIn || synced;
}

