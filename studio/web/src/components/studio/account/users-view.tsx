'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Icon } from '@/components/kiln/icon';
import { Notice } from '@/components/kiln/notice';
import { Waiting } from '@/components/studio/states/states';
import { day, useUsers, usd } from '@/lib/studio/account';
import { useAuthStore } from '@/lib/stores';
import { AdminsOnly, Avatar, Badge } from './account-view';
import './account.css';

/** /users (admins): everyone who uses Studio, with their projects, spend and last sign-in; a row opens the person. */
export function UsersView() {
  const admin = useAuthStore((s) => s.user?.roles?.includes('ADMIN') ?? false);
  const q = useUsers(admin);
  const [find, setFind] = useState('');
  const rows = useMemo(() => {
    const t = find.trim().toLowerCase();
    return (q.data ?? []).filter((u) => !t || u.fullName.toLowerCase().includes(t) || u.email.includes(t));
  }, [q.data, find]);
  if (!admin) return <AdminsOnly />;
  const all = q.data ?? [];
  return (
    <div className="s-acct" data-k-fade>
      <div className="s-acct-page">
          <h1 className="k-set__title">Users</h1>
          {q.data && (
            <div className="s-acct-stats">
              {[
                ['People', all.length],
                ['Active', all.filter((u) => u.isActive).length],
                ['With Google', all.filter((u) => u.signIn.includes('google')).length],
                ['Projects', all.reduce((n, u) => n + u.projects, 0)],
                ['Spent', usd(all.reduce((n, u) => n + u.spendUsd, 0))],
              ].map(([label, value]) => (
                <div key={label} className="s-acct-stat">
                  <span className="s-acct-stat__value">{value}</span>
                  <span className="s-acct-stat__label">{label}</span>
                </div>
              ))}
            </div>
          )}
          <input className="k-input s-acct-find" type="search" placeholder="Find by name or email" value={find} onChange={(e) => setFind(e.target.value)} aria-label="Find a person" />
          {q.data ? (
            <section className="k-sgroup s-acct-group">
              <div className="k-sgroup__card">
                {rows.length === 0 && (
                  <div className="k-srow">
                    <span className="k-srow__label">No one matches.</span>
                  </div>
                )}
                {rows.map((u) => (
                  <Link key={u.id} href={`/users/${u.id}`} className="k-srow s-acct-project s-acct-user">
                    <Avatar name={u.fullName || u.email} url={u.avatarUrl} size={36} />
                    <div className="k-srow__text s-acct-row__text">
                      <span className="k-srow__label">{u.fullName || u.email}</span>
                      <p className="k-srow__hint s-acct-row__hint">
                        {u.email} · {u.projects} project{u.projects === 1 ? '' : 's'} · {usd(u.spendUsd)} · last sign-in {day(u.lastLoginAt)}
                      </p>
                    </div>
                    <div className="k-srow__control s-acct-row__control">
                      {u.signIn.includes('google') && <Badge tone="muted">Google</Badge>}
                      {u.role === 'ADMIN' && <Badge>Admin</Badge>}
                      {!u.isActive && <Badge tone="danger">Suspended</Badge>}
                      <Icon name="caret-right" size="sm" />
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          ) : q.isError ? (
            <Notice kind="danger" action={{ label: 'Try again', onClick: () => void q.refetch(), busy: q.isFetching }}>
              The people couldn’t be loaded.
            </Notice>
          ) : (
            <Waiting label="Loading people" className="s-wait--page" />
          )}
      </div>
    </div>
  );
}
