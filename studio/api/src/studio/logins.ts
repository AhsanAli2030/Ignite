import { readFileSync } from 'node:fs';
import path from 'node:path';
import { SPECS } from './paths';
import type { DemoLogin } from './shared';

/** A demo person one can sign in as (studio-shared `DemoLogin`): `role` is the role's own key, which an older app's hand-listed account has not. */
export type Login = DemoLogin;

/**
 * The logins of a generated app: one seeded person per role (specs/<slug>/seed/users.json), each with its role's key (`role`, the
 * manifest's: the app's own session names it, and a page's `roles`). A generated app's sign-in page lists no one, so Studio shows
 * these (the top-bar menu, the Build page, which signs its live window in as them) and the QA crawl signs in with them.
 */
export function seededLogins(slug: string): (Login & { role: string })[] {
  const read = (file: string) => {
    try {
      return JSON.parse(readFileSync(path.join(SPECS, slug, file), 'utf8'));
    } catch {
      return null;
    }
  };
  const manifest = read(`${slug}.manifest.json`);
  const people: { email?: string; password?: string; firstName?: string; lastName?: string; role?: string }[] = read('seed/users.json')?.users ?? [];
  const roleLabel = (role: string) => (manifest?.backend?.roles ?? []).find((r: { name?: string; label?: string }) => r?.name === role)?.label ?? (role === 'ADMIN' ? 'Admin' : role);
  return people
    .filter((u, i) => u?.email && u?.password && people.findIndex((x) => x?.role === u.role) === i)
    .map((u) => {
      const role = String(u.role ?? 'USER');
      return { label: `${[u.firstName, u.lastName].filter(Boolean).join(' ') || u.email} · ${roleLabel(role)}`, email: String(u.email), password: String(u.password), role };
    });
}
