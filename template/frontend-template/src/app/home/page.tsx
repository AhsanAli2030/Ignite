/**
 * Home landing — role-adaptive:
 *  - ADMIN → the real Users table.
 *  - everyone else → a welcome with their menu (each item is under construction).
 */

'use client';

import Link from 'next/link';
import { ArrowRight, LayoutGrid } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { UsersTable } from '@/components/home/users-table';
import { useAuthStore } from '@/lib/stores';

const USER_MENU = [
  { label: 'Menu 1', href: '/home/menu1' },
  { label: 'Menu 2', href: '/home/menu2' },
  { label: 'Menu 3', href: '/home/menu3' },
];

export default function HomePage() {
  const user = useAuthStore((s) => s.user);
  const isAdmin = user?.roles?.includes('ADMIN') ?? false;

  if (isAdmin) {
    return (
      <div className="mx-auto max-w-6xl">
        <div className="mb-6">
          <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-faint">Admin</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Users</h1>
          <p className="mt-1 text-sm text-muted-foreground">Manage the people with access to your workspace.</p>
        </div>
        <UsersTable />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Welcome{user?.firstName ? `, ${user.firstName}` : ''}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">Pick a section to get started.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {USER_MENU.map((item) => (
          <Card key={item.href} className="p-0">
            <Link
              href={item.href}
              className="flex items-center justify-between gap-3 p-5 outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary-soft text-primary">
                  <LayoutGrid className="h-5 w-5" />
                </span>
                <span className="font-medium">{item.label}</span>
              </span>
              <ArrowRight className="h-4 w-4 text-faint" />
            </Link>
          </Card>
        ))}
      </div>
    </div>
  );
}
