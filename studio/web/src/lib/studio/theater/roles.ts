/**
 * A colour per role, the same everywhere the role appears on the canvas: a move it makes (its line and its label's border),
 * its chips, its area of the site map, its pages, its demo people (one-canvas design §2). The roles take the colours in the
 * Brief's own order of roles, so a role keeps its colour for the life of the project; roles the Brief does not name (the
 * Spec's own, an administrator it added) come after them, in the Spec's order. A seventh role takes the first colour again.
 * The colours are tokens of the theme (`--role-1` … `--role-6`, each with `-chip` and `-chip-ink`, app/globals.css, light
 * and dark); the table they are made from is here, and roles.test.ts holds the tokens to it.
 */
import { manifestRole, type Brief, type RawRole } from 'studio-shared';

/** The table (one-canvas design §2): a soft hue per role, each at its own saturation. */
export const ROLE_HUE = [262, 165, 30, 335, 205, 90] as const;
export const ROLE_SAT = [64, 50, 38, 56, 44, 32] as const;
export const ROLE_COUNT = ROLE_HUE.length;

/** The colours of the `i`th role (0-based, wrapping) in a theme, as the tokens hold them. */
export function roleColours(i: number, theme: 'light' | 'dark'): { line: string; chip: string; ink: string } {
  const k = ((i % ROLE_COUNT) + ROLE_COUNT) % ROLE_COUNT;
  const [h, s] = [ROLE_HUE[k], ROLE_SAT[k]];
  return theme === 'light'
    ? { line: `hsl(${h} ${s}% 52%)`, chip: `hsl(${h} ${s}% 90%)`, ink: `hsl(${h} ${Math.min(60, s + 10)}% 28%)` }
    : { line: `hsl(${h} ${s}% 62%)`, chip: `hsl(${h} ${s}% 22%)`, ink: `hsl(${h} ${s}% 85%)` };
}

/** A role as the canvas draws it: its colour's number (0-based; the token is `--role-${i % 6 + 1}`) and its name in words. */
export type RoleTone = { i: number; label: string };
/** Every role of the project by its name in the Spec (`FRONT_DESK`, `ADMIN`). */
export type RoleBook = Record<string, RoleTone>;

const words = (name: string) => name.toLowerCase().replace(/_+/g, ' ').replace(/^./, (c) => c.toUpperCase());

/** The project's roles in colour order: the Brief's first (`manifestRole` of each key), then the Spec's others. */
export function roleBook(brief: Pick<Brief, 'roles'> | null | undefined, roles: RawRole[] = []): RoleBook {
  const book: RoleBook = {};
  const add = (name: string, label: string) => { if (!book[name]) book[name] = { i: Object.keys(book).length, label }; };
  for (const r of brief?.roles ?? []) add(manifestRole(r.key), r.label || words(manifestRole(r.key)));
  for (const r of roles) add(r.name, r.label || words(r.name));
  return book;
}

/**
 * A role named on the canvas (a move's `GROOMER`, an area's access, a page's roles, a demo person's role, a Brief key like
 * `frontDesk`) as the book has it; an owner reference (`@owner`) is the role of that name. Null for a role the book does
 * not know: it is drawn without a colour.
 */
export function toneOf(book: RoleBook, role: string): RoleTone | null {
  const k = role.replace(/^@/, '');
  return book[k] ?? book[manifestRole(k)] ?? book[k.toUpperCase()] ?? null;
}

/** The CSS of a role's colour: its line, and its chip's ground and words. */
export const roleVars = (t: RoleTone) => {
  const n = (t.i % ROLE_COUNT) + 1;
  return { line: `var(--role-${n})`, chip: `var(--role-${n}-chip)`, ink: `var(--role-${n}-chip-ink)` };
};

/** The roles of an access or roles expression (`GROOMER|MANAGER`, `@owner`, `public`): the names, without `public`. */
export const rolesIn = (expr: string | null | undefined): string[] =>
  (expr ?? '').split('|').map((x) => x.trim()).filter((x) => x && x !== 'public' && x !== '*' && x !== 'system');
