/**
 * What a website's Plan job tells (its `site.plan`, `site.look`, agent and check events), folded; what an edit changed, in
 * words and as its tool; how big a plan is. Pure, for thread/site-plan-run.ts, the host, the Plan view and `bun test`.
 */
import type { LaneState, PlanPage, SiteLook, SitePlan, StoredJobEvent } from 'studio-shared';
import type { MapData } from '@/components/studio/map/types';
import { sectionLabel } from './map/from-site';

export type SiteLane = { state: LaneState; text?: string; label?: string };
export type SiteFold = {
  /** The plan as the last event has it (null before the first). */
  plan: SitePlan | null;
  look: SiteLook | null;
  /** The checker's verdict (null before it ran). */
  check: { ok: boolean; errors: number; warnings: number } | null;
  /** Each agent's lane, by id (`content`, `look`, `compose-<page>`). */
  lanes: Record<string, SiteLane>;
};

export function foldSitePlan(events: readonly StoredJobEvent[]): SiteFold {
  const f: SiteFold = { plan: null, look: null, check: null, lanes: {} };
  for (const e of events) {
    if (e.type === 'site.plan') f.plan = e.plan;
    else if (e.type === 'site.look') f.look = e.look;
    else if (e.type === 'spec.check') f.check = { ok: e.ok, errors: e.errors, warnings: e.warnings };
    else if (e.type === 'build.agent') f.lanes[e.id] = { state: e.state, text: e.text, label: e.label };
  }
  return f;
}

/** A page's words, without the layout the composers add (a page is "changed" when what it says changed). */
const wordsOf = (p: PlanPage) => JSON.stringify([p.title, p.path, p.seo, p.sections.map((s) => [s.id, s.kind, s.intent, s.heading, s.copy, s.media, s.motion, s.samples])]);
const shellOf = (p: SitePlan) => JSON.stringify({ nav: p.nav, footer: p.footer, forms: p.forms });

export type SiteEdit = {
  /** Make, Making, Made, and Technical's tool. */
  words: [string, string, string];
  tool: string;
  /** The pages it added or changed (they fire), and the one section that changed when it is only one. */
  pages: string[];
  section: { page: string; index: number } | null;
};

const VERB: Record<string, [ing: string, ed: string]> = { Add: ['Adding', 'Added'], Remove: ['Removing', 'Removed'], Rewrite: ['Rewriting', 'Rewrote'], Change: ['Changing', 'Changed'] };
/** "Rewrite Wholesale" → Rewrite, Rewriting, Rewrote: one subject through every state. */
const words3 = (w: string): SiteEdit['words'] => {
  const at = w.indexOf(' '), [ing, ed] = VERB[w.slice(0, at)];
  return [w, `${ing}${w.slice(at)}`, `${ed}${w.slice(at)}`];
};

/**
 * What a plan from `after` differs by from `before`, as one step: one section rewritten is named ("Rewrite Wholesale: why
 * cafés choose us"), a page added or taken out is named, anything else is a change to the plan. null: nothing in it was said
 * differently (a composer only laid it out).
 */
export function siteEdit(before: SitePlan | null, after: SitePlan): SiteEdit | null {
  if (!before) return null;
  const was = new Map(before.pages.map((p) => [p.key, p]));
  const added = after.pages.filter((p) => !was.has(p.key));
  const removed = before.pages.filter((p) => !after.pages.some((p2) => p2.key === p.key));
  const changed = after.pages.filter((p) => was.has(p.key) && wordsOf(was.get(p.key)!) !== wordsOf(p));
  const shell = shellOf(before) !== shellOf(after);
  const pages = [...added, ...changed].map((p) => p.key);
  if (!pages.length && !removed.length && !shell) return null;
  if (added.length === 1 && !changed.length && !removed.length) return { words: words3(`Add the ${added[0].title} page`), tool: `add_page ${added[0].key}`, pages, section: null };
  if (removed.length === 1 && !added.length && !changed.length) return { words: words3(`Remove the ${removed[0].title} page`), tool: `remove_page ${removed[0].key}`, pages, section: null };
  if (changed.length === 1 && !added.length && !removed.length) {
    const page = changed[0], old = was.get(page.key)!;
    const secs = page.sections.flatMap((s, i) => (JSON.stringify(old.sections.find((o) => o.id === s.id)?.copy) === JSON.stringify(s.copy) && old.sections.find((o) => o.id === s.id)?.heading === s.heading ? [] : [i]));
    if (secs.length === 1 && page.sections.length === old.sections.length) {
      const s = page.sections[secs[0]];   // named as the map named it before the change
      return { words: words3(`Rewrite ${page.title}: ${sectionLabel(old.sections.find((o) => o.id === s.id) ?? s).toLowerCase()}`), tool: `edit_section ${page.key}.${s.id}`, pages, section: { page: page.key, index: secs[0] } };
    }
    return { words: words3(`Rewrite ${page.title}`), tool: `put_page ${page.key}`, pages, section: null };
  }
  return { words: words3('Change the plan'), tool: pages.length > 1 ? `put_page ×${pages.length}` : 'set_shell', pages, section: null };
}

/** A plan's size as the head and the approval count it: pages, sections, forms (Technical says routes for pages). */
export function siteSize(d: MapData | null) {
  return { pages: d?.nodes.length ?? 0, sections: d?.nodes.reduce((n, p) => n + p.secs.length, 0) ?? 0, forms: d?.records.length ?? 0 };
}
