/**
 * The person's own account (GET/PATCH /account) and, for admins, everyone's (/users). Through apiClient, so a
 * lapsed session is renewed once and a missing one goes to sign in, as everywhere else.
 */
'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/services/api-client';
import { useAuthStore } from '@/lib/stores';

export type SignIn = 'password' | 'google';

export interface AccountProfile {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  fullName: string;
  avatarUrl: string | null;
  role: 'ADMIN' | 'USER';
  isActive: boolean;
  signIn: SignIn[];
  createdAt: string;
  lastLoginAt: string | null;
  counts: { projects: number; apps: number; sites: number; live: number; archived: number };
  spend: { totalUsd: number; months: Array<{ month: string; usd: number }> };
}

export interface AccountProject {
  slug: string;
  name: string;
  kind: 'APP' | 'SITE';
  status: string;
  archived: boolean;
  updatedAt: string;
  spendUsd: number;
}

export interface UserRow {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  fullName: string;
  avatarUrl: string | null;
  role: 'ADMIN' | 'USER';
  isActive: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  signIn: SignIn[];
  projects: number;
  spendUsd: number;
}

const keys = {
  me: ['account'] as const,
  myProjects: ['account', 'projects'] as const,
  users: ['users'] as const,
  user: (id: string) => ['users', id] as const,
};

export const useAccount = () => useQuery({ queryKey: keys.me, queryFn: () => apiClient.get<AccountProfile>('/account') });
export const useAccountProjects = () => useQuery({ queryKey: keys.myProjects, queryFn: () => apiClient.get<AccountProject[]>('/account/projects') });

export function useRenameAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: { firstName: string; lastName: string }) => apiClient.patch<AccountProfile>('/account', b),
    onSuccess: (p) => {
      qc.setQueryData(keys.me, p);
      // the name in the account menu and elsewhere follows at once
      const u = useAuthStore.getState().user;
      if (u) useAuthStore.getState().setUser({ ...u, firstName: p.firstName, lastName: p.lastName, fullName: p.fullName });
    },
  });
}

export const useUsers = (enabled: boolean) => useQuery({ queryKey: keys.users, queryFn: () => apiClient.get<UserRow[]>('/users'), enabled });
export const useUser = (id: string, enabled: boolean) =>
  useQuery({ queryKey: keys.user(id), queryFn: () => apiClient.get<{ profile: AccountProfile; projects: AccountProject[] }>(`/users/${id}`), enabled });

export function useUpdateUser(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: { isActive?: boolean; role?: 'ADMIN' | 'USER' }) => apiClient.patch<AccountProfile>(`/users/${id}`, b),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.users });
    },
  });
}

/** "$12.40"; from a thousand on, whole dollars with separators ("$1,910"), so a stat card never overflows. */
export const usd = (n: number) =>
  n >= 1000 ? `$${Math.round(n).toLocaleString('en-US')}` : `$${n.toFixed(2)}`;
/** "12 Nov 2026" */
export const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Never');
