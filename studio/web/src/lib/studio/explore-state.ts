/**
 * An Explore job's events folded into what its page shows: the pages visited, what was found, the brief as it fills
 * in, and the agents at work.
 */
import { applySitePatch, emptySiteBrief, type LaneState, type SiteBrief, type StoredJobEvent } from 'studio-shared';

export type VisitedPage = { path: string; url: string; title: string; state: 'visiting' | 'read' | 'skipped' | 'failed'; shot?: string; note?: string };
export type FoundItem = { label: string; thumb?: string; value?: string };
export type ExploreLane = { id: string; label: string; model: string; state: LaneState; text?: string };

export type ExploreView = {
  phase: string | null;
  pages: VisitedPage[];
  logo: FoundItem | null;
  images: FoundItem[];
  colours: FoundItem[];
  fonts: FoundItem[];
  forms: FoundItem[];
  contact: FoundItem[];
  brief: SiteBrief;
  lanes: ExploreLane[];
  usage: { turns: number; costUsd: number } | null;
  error: string | null;
  done: { ok: boolean; summary: string } | null;
};


export function describeExplore(events: StoredJobEvent[]): ExploreView {
  const v: ExploreView = { phase: null, pages: [], logo: null, images: [], colours: [], fonts: [], forms: [], contact: [], brief: emptySiteBrief(), lanes: [], usage: null, error: null, done: null };
  const pages = new Map<string, VisitedPage>();
  const lanes = new Map<string, ExploreLane>();
  for (const e of events) {
    switch (e.type) {
      case 'phase': v.phase = e.phase; break;
      case 'site.visit': {
        const prev = pages.get(e.path);
        pages.set(e.path, { path: e.path, url: e.url, title: e.title ?? prev?.title ?? e.path, state: e.state, shot: e.shot ?? prev?.shot, note: e.note });
        break;
      }
      case 'site.found': {
        const item = { label: e.label, thumb: e.thumb, value: e.value };
        // one row per label: a later event refines it (a font's closest match replaces its raw name)
        const upsert = (list: FoundItem[]) => { const at = list.findIndex((x) => x.label === e.label); if (at >= 0) list[at] = item; else list.push(item); };
        if (e.kind === 'logo') v.logo = item;
        else if (e.kind === 'image') v.images.push(item);
        else if (e.kind === 'colour') upsert(v.colours);
        else if (e.kind === 'font') upsert(v.fonts);
        else if (e.kind === 'form') upsert(v.forms);
        else upsert(v.contact);
        break;
      }
      case 'site.brief':
        try { v.brief = applySitePatch(v.brief, { path: e.path, value: e.value }); } catch { /* the saved brief is what counts */ }
        break;
      case 'build.agent': lanes.set(e.id, { id: e.id, label: e.label, model: e.model, state: e.state, text: e.text }); break;
      case 'usage': v.usage = { turns: e.turns, costUsd: e.costUsd }; break;
      case 'error': v.error = e.message; break;
      case 'done': v.done = { ok: e.ok, summary: e.summary }; break;
      default: break;
    }
  }
  v.pages = [...pages.values()];
  v.lanes = [...lanes.values()];
  return v;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** One line for the finished run, from what it really found. */
export function foundSummary(v: ExploreView): string {
  const read = v.pages.filter((p) => p.state === 'read').length;
  const finds = [v.logo ? 'the logo' : '', v.images.length ? plural(v.images.length, 'image') : '', v.forms.length ? plural(v.forms.length, 'form') : ''].filter(Boolean);
  const list = finds.length > 1 ? `${finds.slice(0, -1).join(', ')} and ${finds[finds.length - 1]}` : finds[0];
  return `Explored ${plural(read, 'page')}${list ? ` and found ${list}` : ''}.`;
}

