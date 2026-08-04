/**
 * zones.ts — the four ownership zones a generated module's files live in, and
 * the two import prefixes that follow from them.
 *
 *   <mod>/                  root: the module file, schema, and module-level
 *                           data (nav, erd, money) — pins point here
 *   <mod>/crud/       [gen] per-entity controllers/services, forms/lists/columns
 *   <mod>/workflows/  [gen] machine, transition controller/service, dialogs
 *   <mod>/seams/    [owned] hand-/LLM-authored logic; scaffolded once
 *   <mod>/custom/   [owned] the generator never writes or reads this
 *
 * A zone file sits exactly one level deeper than the module root, so every
 * import it emits shifts by one segment. These helpers are the only place that
 * arithmetic lives — no emitter counts `../` by hand.
 *
 * Spec: docs/superpowers/specs/2026-08-04-declarative-rules-and-module-layout-design.md
 */

export type Zone = 'crud' | 'workflows' | 'seams' | 'custom';

/** Prefix from a file in `zone` (or the module root, when omitted) out to a
 *  chassis dir — `api/src/common/…`, `api/src/prisma/…`, `api/src/auth/…`. */
export function chassisUp(zone?: Zone): string {
  return zone ? '../../' : '../';
}

/** Prefix from a file in `zone` (or the module root, when omitted) to a file
 *  at the MODULE root — `<mod>.schema`, `<mod>.hooks`, `money`. */
export function rootUp(zone?: Zone): string {
  return zone ? '../' : './';
}

/** The path segment a zone contributes, e.g. `crud/`. Empty at the root, so
 *  it can be interpolated unconditionally into a path template. */
export function seg(zone?: Zone): string {
  return zone ? `${zone}/` : '';
}
