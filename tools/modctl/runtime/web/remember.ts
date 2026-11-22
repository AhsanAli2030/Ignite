'use client';

/**
 * Small things the app remembers for each person (a tour seen, a checklist put away): in their account's preferences
 * when the app has accounts (so it follows them to another device), else in this browser.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { account } from './api';
import { SPEC } from './spec';

const LOCAL = `cc-remember:${SPEC.app.name}`;

function readLocal(): Record<string, unknown> {
  try {
    return JSON.parse(localStorage.getItem(LOCAL) ?? '{}') as Record<string, unknown>;
  } catch {
    return {};
  }
}

/** What is remembered under `key` (undefined while it is being read), and a way to change it. */
export function useRemembered(key: string, signedIn: boolean): [unknown, (value: unknown) => Promise<void>, boolean] {
  const qc = useQueryClient();
  const server = !!SPEC.account && signedIn;
  const q = useQuery({
    queryKey: ['remember', server],
    queryFn: async () => (server ? (((await account.me()).preferences ?? {}) as Record<string, unknown>) : readLocal()),
    staleTime: 5 * 60_000,
    retry: false,
  });
  const set = async (value: unknown) => {
    qc.setQueryData<Record<string, unknown>>(['remember', server], (d) => ({ ...(d ?? {}), [key]: value }));
    if (server) await account.update({ prefs: { [key]: value } }).catch(() => undefined);
    else localStorage.setItem(LOCAL, JSON.stringify({ ...readLocal(), [key]: value }));
  };
  return [q.data?.[key], set, q.isSuccess || q.isError];
}
