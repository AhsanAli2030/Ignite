/**
 * What Home's tiles need of the mock beyond the seed: the pictures of a built app's pages (`shots`), a crowd of projects for a long
 * list, and an archive that fails. For tests, set from `_scenario` (`{ crowd: 40 }`, `{ archiveFails: true }`); `{ crowd: 0, archiveFails: false }`
 * puts both back. The crowd is the list's own projects again under other names: it lives in the list and nowhere else, so
 * a crowd project cannot be opened, but it can be archived and restored, and it goes when the crowd does. `{ empty: true }` serves an empty list (a new person), `{ empty: false }` the projects again.
 */
import { harbourPages } from './harbour-preview';
import type { Project } from './schemas';

type Crowd = { n: number; archived: Set<string>; failing: boolean; empty: boolean };
const g = globalThis as unknown as { __studioHomeTiles?: Crowd };
const state = (): Crowd => (g.__studioHomeTiles ??= { n: 0, archived: new Set(), failing: false, empty: false });

/** The pages of Harbour's running app that have a picture (`GET /projects/harbour/shots/:id`); no other mock app has any. */
export const shotsOf = (slug: string, status: string): Project['shots'] =>
  slug === 'harbour' && (status === 'LIVE' || status === 'STOPPED')
    ? harbourPages().map((p) => ({ ...p, url: `/api/mock/studio/projects/harbour/shots/${p.id}` }))
    : undefined;

export function setCrowd(n: number) {
  const s = state();
  s.n = Math.max(0, Math.min(200, Math.trunc(n) || 0));
  s.archived.clear();
}
export const setArchiveFails = (on: boolean) => { state().failing = on; };
/** A person with no projects: the list is empty (Home's first visit) until it is put back. The projects themselves are untouched. */
export const setEmpty = (on: boolean) => { state().empty = on; };
export const listIsEmpty = () => state().empty;
export const archiveFails = () => state().failing;

export const isCrowd = (slug: string) => /^crowd-\d+$/.test(slug) && Number(slug.slice(6)) <= state().n;
export const archiveCrowd = (slug: string, archived: boolean) => { if (archived) state().archived.add(slug); else state().archived.delete(slug); };

const LONG = 'Quayside Block B site inspections, defects and sign-off for all six clinics';
/** `n` more projects, drawn from the ones that are not being made (a tile that builds would be a second lead), oldest last. */
export function crowdOf(base: Project[]): Project[] {
  const { n, archived } = state();
  const from = base.filter((p) => p.status !== 'BUILDING' && p.status !== 'SPECCING' && p.status !== 'ARCHIVED');
  if (!n || !from.length) return [];
  return Array.from({ length: n }, (_, i) => {
    const b = from[i % from.length], slug = `crowd-${i + 1}`;
    const up = new Date(Date.parse(b.updatedAt) - (i + 1) * 3_600_000).toISOString();
    return { ...b, id: `prj_${slug}`, slug, name: i === 2 ? LONG : `${b.name} ${i + 1}`, status: archived.has(slug) ? 'ARCHIVED' : b.status, updatedAt: up, thumb: null };
  });
}

/**
 * Where a stopped build got to, for "Since you were here" (`lastBuild.stop`): the page it stopped at, and how many pages were made. The mock's failing run writes no
 * pages, so a stopped build here has made the first two of its plan's pages and stopped on the third (a plan of two pages or fewer: before its last).
 */
export function stopOf(pages: string[]): NonNullable<NonNullable<Project['lastBuild']>['stop']> {
  const ready = Math.min(2, Math.max(0, pages.length - 1));
  return { page: pages[ready] ?? null, ready, total: pages.length };
}
