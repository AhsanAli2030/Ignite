import { readFileSync } from 'node:fs';
import path from 'node:path';
import { SPECS } from './paths';

export type Login = { label: string; email: string; password: string };

/**
 * The logins of a generated app: one seeded person per role (specs/<slug>/seed/users.json). A generated app's sign-in page
 * lists no one, so Studio shows these (the top-bar menu, the Build page) and the QA crawl signs in with them.
 */
export function seededLogins(slug: string): Login[] {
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
    .map((u) => ({ label: `${[u.firstName, u.lastName].filter(Boolean).join(' ') || u.email} · ${roleLabel(String(u.role ?? 'USER'))}`, email: String(u.email), password: String(u.password) }));
}
