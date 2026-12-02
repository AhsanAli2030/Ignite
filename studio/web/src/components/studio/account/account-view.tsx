'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { Icon } from '@/components/kiln/icon';
import { Notice } from '@/components/kiln/notice';
import { Waiting } from '@/components/studio/states/states';
import {
  day,
  useAccount,
  useAccountProjects,
  useRenameAccount,
  useUpdateUser,
  useUser,
  usd,
  type AccountProfile,
  type AccountProject,
} from '@/lib/studio/account';
import { useAuthStore } from '@/lib/stores';
import './account.css';

/* ---------- the parts (Kiln settings groups and rows, as Settings uses) ---------- */

function Group({ title, desc, children }: { title: string; desc?: ReactNode; children: ReactNode }) {
  return (
    <section className="k-sgroup s-acct-group">
      <header className="k-sgroup__head">
        <h2 className="k-sgroup__title">{title}</h2>
        {desc && <p className="k-sgroup__desc">{desc}</p>}
      </header>
      <div className="k-sgroup__card">{children}</div>
    </section>
  );
}

function Row({ label, hint, children }: { label: ReactNode; hint?: ReactNode; children?: ReactNode }) {
  return (
    <div className="k-srow">
      <div className="k-srow__text">
        <span className="k-srow__label">{label}</span>
        {hint && <p className="k-srow__hint">{hint}</p>}
      </div>
      {children !== undefined && <div className="k-srow__control">{children}</div>}
    </div>
  );
}

export function Avatar({ name, url, size = 40 }: { name: string; url: string | null; size?: number }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('');
  return (
    <span className="s-acct-avatar" style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}>
      {url ? <img src={url} alt="" referrerPolicy="no-referrer" /> : initials}
    </span>
  );
}

export function Badge({ tone, children }: { tone?: 'muted' | 'danger' | 'success'; children: ReactNode }) {
  return (
    <span className={`k-status k-status--sm${tone ? ` k-status--${tone}` : ''}`}>
      <span className="k-status__text">{children}</span>
    </span>
  );
}

const SIGN_IN: Record<string, string> = { google: 'Google', password: 'Email and password' };
const KIND: Record<string, string> = { APP: 'App', SITE: 'Website' };
const STATUS: Record<string, string> = { DRAFTING: 'Drafting', READY: 'Ready', BUILDING: 'Building', LIVE: 'Live', FAILED: 'Failed', ARCHIVED: 'Archived' };

/* ---------- the profile, shared by /account and an admin's /users/[id] ---------- */

function NameRow({ p, editable }: { p: AccountProfile; editable: boolean }) {
  const rename = useRenameAccount();
  const [editing, setEditing] = useState(false);
  const [first, setFirst] = useState(p.firstName);
  const [last, setLast] = useState(p.lastName);
  useEffect(() => {
    if (!editing) {
      setFirst(p.firstName);
      setLast(p.lastName);
    }
  }, [p.firstName, p.lastName, editing]);
  if (!editable || !editing) {
    return (
      <Row label="Name" hint={p.fullName || '—'}>
        {editable && (
          <button type="button" className="k-btn k-btn--secondary k-btn--sm" onClick={() => setEditing(true)}>
            <span className="k-btn__label">Edit</span>
          </button>
        )}
      </Row>
    );
  }
  const save = () => {
    if (!first.trim()) return;
    rename.mutate({ firstName: first.trim(), lastName: last.trim() }, { onSuccess: () => setEditing(false) });
  };
  return (
    <div className="k-srow">
      <form
        className="s-acct-name"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <label className="k-field">
          <span className="k-field__label">First name</span>
          <input className="k-input" value={first} maxLength={100} onChange={(e) => setFirst(e.target.value)} autoFocus />
        </label>
        <label className="k-field">
          <span className="k-field__label">Last name</span>
          <input className="k-input" value={last} maxLength={100} onChange={(e) => setLast(e.target.value)} />
        </label>
        <div className="s-acct-name__actions">
          <button type="button" className="k-btn k-btn--secondary k-btn--sm" onClick={() => setEditing(false)}>
            <span className="k-btn__label">Cancel</span>
          </button>
          <button type="submit" className="k-btn k-btn--primary k-btn--sm" aria-busy={rename.isPending || undefined} aria-disabled={!first.trim() || undefined}>
            <span className="k-btn__label">Save</span>
            <span className="k-spinner" />
          </button>
        </div>
        {rename.isError && <p className="s-acct-error">The name couldn’t be saved, so try again.</p>}
      </form>
    </div>
  );
}

function Spend({ p }: { p: AccountProfile }) {
  const max = Math.max(...p.spend.months.map((m) => m.usd), 0.01);
  return (
    <div className="s-acct-spend" role="img" aria-label={`Spend over the last ${p.spend.months.length} months`}>
      {p.spend.months.map((m) => {
        const label = new Date(`${m.month}-01T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', timeZone: 'UTC' });
        return (
          <div key={m.month} className="s-acct-spend__col" title={`${label}: ${usd(m.usd)}`}>
            <span className="s-acct-spend__value">{m.usd > 0 ? usd(m.usd) : ''}</span>
            <span className="s-acct-spend__bar" style={{ height: `${Math.max(2, (m.usd / max) * 100)}%` }} />
            <span className="s-acct-spend__month">{label}</span>
          </div>
        );
      })}
    </div>
  );
}

/** How many projects show before "Show all" (an admin may own hundreds). */
const FIRST = 25;

function Projects({ projects, empty }: { projects: AccountProject[]; empty: string }) {
  const [all, setAll] = useState(false);
  if (!projects.length) return <Row label={empty} />;
  const shown = all ? projects : projects.slice(0, FIRST);
  return (
    <>
      {shown.map((x) => (
        <Link key={x.slug} href={`/p/${x.slug}`} className="k-srow s-acct-project">
          <div className="k-srow__text s-acct-row__text">
            <span className="k-srow__label">{x.name}</span>
            <p className="k-srow__hint s-acct-row__hint">
              {KIND[x.kind] ?? x.kind} · updated {day(x.updatedAt)} · {usd(x.spendUsd)} spent
            </p>
          </div>
          <div className="k-srow__control s-acct-row__control">
            <Badge tone={x.archived ? 'muted' : x.status === 'FAILED' ? 'danger' : x.status === 'LIVE' ? 'success' : undefined}>
              {x.archived ? 'Archived' : STATUS[x.status] ?? x.status}
            </Badge>
            <Icon name="caret-right" size="sm" />
          </div>
        </Link>
      ))}
      {projects.length > FIRST && (
        <div className="k-srow s-acct-more">
          <button type="button" className="k-btn k-btn--secondary k-btn--sm" onClick={() => setAll((a) => !a)}>
            <span className="k-btn__label">{all ? 'Show fewer' : `Show all ${projects.length}`}</span>
          </button>
        </div>
      )}
    </>
  );
}

export function Profile({ p, projects, own, admin }: { p: AccountProfile; projects?: AccountProject[]; own: boolean; admin?: ReactNode }) {
  return (
    <>
      <div className="s-acct-hero">
        <Avatar name={p.fullName || p.email} url={p.avatarUrl} size={72} />
        <div className="s-acct-hero__text">
          <h1 className="k-set__title s-acct-hero__name">{p.fullName || p.email}</h1>
          <p className="s-acct-hero__email">{p.email}</p>
          <div className="s-acct-hero__badges">
            <Badge>{p.role === 'ADMIN' ? 'Admin' : 'Member'}</Badge>
            {!p.isActive && <Badge tone="danger">Suspended</Badge>}
          </div>
        </div>
      </div>

      <div className="s-acct-stats">
        {[
          ['Projects', p.counts.projects],
          ['Apps', p.counts.apps],
          ['Websites', p.counts.sites],
          ['Live', p.counts.live],
          ['Spent', usd(p.spend.totalUsd)],
        ].map(([label, value]) => (
          <div key={label} className="s-acct-stat">
            <span className="s-acct-stat__value">{value}</span>
            <span className="s-acct-stat__label">{label}</span>
          </div>
        ))}
      </div>

      <Group title="Profile">
        <NameRow p={p} editable={own} />
        <Row label="Email" hint={p.email} />
        <Row label="Signs in with" hint={p.signIn.map((s) => SIGN_IN[s] ?? s).join(' and ') || '—'} />
        <Row label="Member since" hint={day(p.createdAt)} />
        <Row label="Last sign-in" hint={day(p.lastLoginAt)} />
      </Group>

      {admin}

      <Group title="Spend" desc="What the AI has cost across these projects, by month.">
        <Spend p={p} />
      </Group>

      <Group title={own ? 'Your projects' : 'Projects'} desc={p.counts.archived ? `${p.counts.archived} archived included.` : undefined}>
        {projects ? <Projects projects={projects} empty={own ? 'No projects yet. Start one from Home.' : 'No projects yet.'} /> : <Row label="Loading…" />}
      </Group>
    </>
  );
}

/* ---------- /account ---------- */

export function AccountView() {
  const me = useAccount();
  const projects = useAccountProjects();
  return (
    <div className="s-acct" data-k-fade>
      <div className="s-acct-page">
          {me.data ? (
            <Profile p={me.data} projects={projects.data} own />
          ) : me.isError ? (
            <Notice kind="danger" action={{ label: 'Try again', onClick: () => void me.refetch(), busy: me.isFetching }}>
              Your account couldn’t be loaded.
            </Notice>
          ) : (
            <Waiting label="Loading your account" className="s-wait--page" />
          )}
      </div>
    </div>
  );
}

/* ---------- /users/[id] (admins) ---------- */

export function UserView({ id }: { id: string }) {
  const admin = useAuthStore((s) => s.user?.roles?.includes('ADMIN') ?? false);
  const selfId = useAuthStore((s) => s.user?.id);
  const q = useUser(id, admin);
  const update = useUpdateUser(id);
  if (!admin) return <AdminsOnly />;
  const d = q.data;
  const self = selfId === id;
  const change = (b: { isActive?: boolean; role?: 'ADMIN' | 'USER' }) => update.mutate(b, { onSuccess: () => void q.refetch() });
  return (
    <div className="s-acct" data-k-fade>
      <div className="s-acct-page">
          <Link href="/users" className="s-acct-back">
            <Icon name="caret-left" size="sm" /> All users
          </Link>
          {d ? (
            <Profile
              p={d.profile}
              projects={d.projects}
              own={false}
              admin={
                <Group title="Access" desc={self ? 'You can’t change your own access.' : 'Changes sign the person out; they sign in again with the new access.'}>
                  <Row label={d.profile.isActive ? 'Active' : 'Suspended'} hint={d.profile.isActive ? 'Can sign in and build.' : 'Cannot sign in.'}>
                    <button
                      type="button"
                      className={`k-btn k-btn--sm ${d.profile.isActive ? 'k-btn--secondary' : 'k-btn--primary'}`}
                      aria-disabled={self || update.isPending || undefined}
                      onClick={() => !self && change({ isActive: !d.profile.isActive })}
                    >
                      <span className="k-btn__label">{d.profile.isActive ? 'Suspend' : 'Restore'}</span>
                    </button>
                  </Row>
                  <Row label={d.profile.role === 'ADMIN' ? 'Admin' : 'Member'} hint={d.profile.role === 'ADMIN' ? 'Sees every project, Users and Settings.' : 'Sees only their own projects.'}>
                    <button
                      type="button"
                      className="k-btn k-btn--secondary k-btn--sm"
                      aria-disabled={self || update.isPending || undefined}
                      onClick={() => !self && change({ role: d.profile.role === 'ADMIN' ? 'USER' : 'ADMIN' })}
                    >
                      <span className="k-btn__label">{d.profile.role === 'ADMIN' ? 'Make member' : 'Make admin'}</span>
                    </button>
                  </Row>
                  {update.isError && <Row label={<span className="s-acct-error">That change didn’t save, so try again.</span>} />}
                </Group>
              }
            />
          ) : q.isError ? (
            <Notice kind="danger" action={{ label: 'Try again', onClick: () => void q.refetch(), busy: q.isFetching }}>
              This person couldn’t be loaded.
            </Notice>
          ) : (
            <Waiting label="Loading" className="s-wait--page" />
          )}
      </div>
    </div>
  );
}

export function AdminsOnly() {
  return (
    <div className="s-acct">
      <div className="s-acct-page">
          <p className="s-acct-empty">Users are for admins.</p>
      </div>
    </div>
  );
}
