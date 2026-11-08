/**
 * A website build's pages, sections, gates and outcome, folded from its events (thread/site-build-run.ts reads them): every page
 * and where it is (planned, being written, checked, being fixed, failed, visited), each page's sections as their writers land
 * them, the header and footer, the four final checks, the outcome and the error. Pure, for the run, the log and `bun test`.
 */
import { cleanReason, type SiteGateKey, type SitePageState, type SiteSectionState, type StoredJobEvent } from 'studio-shared';
import type { Of } from './describe';

export type SiteSection = { id: string; title: string; state: SiteSectionState; error?: string };
export type SitePageBuild = {
  path: string;
  title: string;
  state: SitePageState;
  by?: string;
  error?: string;
  /** While it is failed: why its fixer could not finish it, for the site's owner, when it said. */
  reason?: string;
  shot?: string;
  mobileShot?: string;
  /** The sections its writers have reported, in the order they were first reported. */
  sections: SiteSection[];
  /** When it first appeared (ms): the plan's order. */
  at: number;
};
export type SiteBuildState = {
  pages: SitePageBuild[];
  /** The header and footer. */
  chrome: SiteSection[];
  gates: Map<SiteGateKey, Of<'site.gate'>>;
  live: string | null;
  done: Of<'done'> | null;
  error: string | null;
};

export const busySection = (s: SiteSectionState) => s === 'writing' || s === 'checking' || s === 'fixing';

export function foldSiteBuild(events: readonly StoredJobEvent[]): SiteBuildState {
  const pages = new Map<string, SitePageBuild>();
  const sections = new Map<string, Map<string, SiteSection>>();
  const s: SiteBuildState = { pages: [], chrome: [], gates: new Map(), live: null, done: null, error: null };
  for (const e of events) {
    if (e.type === 'error') s.error = e.message;
    else if (e.type === 'done') s.done = e;
    else if (e.type === 'site.live') s.live = e.url;
    else if (e.type === 'site.gate') s.gates.set(e.gate, e);
    else if (e.type === 'site.page') {
      const prev = pages.get(e.path);
      pages.set(e.path, {
        path: e.path, title: e.title ?? prev?.title ?? e.path, state: e.state, by: e.by ?? prev?.by,
        error: e.state === 'fixing' || e.state === 'failed' ? e.error : undefined, reason: e.state === 'failed' ? cleanReason(e.reason) : undefined, shot: e.shot ?? prev?.shot, mobileShot: e.mobileShot ?? prev?.mobileShot,
        sections: [], at: prev?.at ?? (Date.parse(e.at) || 0),
      });
    } else if (e.type === 'site.section') {
      const of = sections.get(e.page) ?? new Map<string, SiteSection>();
      of.set(e.id, { id: e.id, title: e.title ?? of.get(e.id)?.title ?? e.id, state: e.state, error: e.state === 'fixing' || e.state === 'failed' ? e.error : undefined });
      sections.set(e.page, of);
    }
  }
  s.pages = [...pages.values()].sort((a, b) => a.at - b.at).map((p) => ({ ...p, sections: [...(sections.get(p.path)?.values() ?? [])] }));
  s.chrome = [...(sections.get('chrome')?.values() ?? [])];
  return s;
}
