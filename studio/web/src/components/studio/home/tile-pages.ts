import type { MapNode } from 'studio-shared';
import type { Project } from '@/lib/mock/studio/schemas';
import { credentials } from '@/lib/studio/api';

/**
 * The pages a tile walks through. `node`: the page drawn from the plan, where the list carries it whole; `url`: the API path of the
 * page's real picture, where the app was built and Studio has one. A page with neither is drawn as the sketch of its name.
 */
export type WalkPage = { id: string; name: string; node?: MapNode; url?: string };
/** `broken`: the picture does not hold what it should (the list does not parse it): the tile draws the sketch of its name, and the guard around the picture reports why. */
export type Walk = { pages: WalkPage[]; cover: number; broken?: Error };

/**
 * A project's pages and the one its tile shows when left alone (the cover): a built app's own pictures (`shots`, which the list
 * names), else the pages of its drawn picture (the sketch's names, or the pages the plan carries whole). The cover is the page the
 * project opens on; while a build runs, the page being written (`writing`). A picture that does not hold what it should is one sketch
 * of the project's name, and `broken` says why: this never throws (it runs in the tile, outside the guard that draws the picture).
 */
export function walkOf(p: Project, writing?: string | null): Walk {
  const w = pagesOf(p, writing);
  // an app with only its screenshot (`thumb`, the page it opens on) shows that on its cover
  const cover = w.pages[w.cover];
  return p.thumb && !p.shots?.length && (p.status === 'LIVE' || p.status === 'STOPPED') && cover ? { ...w, pages: w.pages.map((x) => (x === cover ? { ...x, url: p.thumb! } : x)) } : w;
}

function pagesOf(p: Project, writing?: string | null): Walk {
  const one = (): Walk => ({ pages: [{ id: '', name: p.name }], cover: 0 });
  try {
    const pic = p.picture;
    if (!pic || pic.kind === 'sketch') {
      const names = (pic?.pages ?? []).filter((n) => typeof n === 'string' && n);
      return names.length ? { pages: names.map((n) => ({ id: n, name: n })), cover: 0 } : one();
    }
    const nodes = pic.map.nodes.filter((n) => !n.gate);
    if (!nodes.some((n) => n.id === pic.node)) throw new Error(`The picture's page "${pic.node}" is not in its map`);
    const drawn = (n: MapNode | undefined) => (n?.secs.length ? n : undefined);
    const pages: WalkPage[] = p.shots?.length
      ? p.shots.map((s) => ({ id: s.id, name: s.name, url: s.url, node: drawn(nodes.find((n) => n.id === s.id)) }))
      : nodes.map((n) => ({ id: n.id, name: n.name, node: drawn(n) }));
    if (!pages.length) return one();
    const cover = pages.findIndex((x) => x.id === (writing ?? pic.node));
    return { pages, cover: Math.max(0, cover) };
  } catch (e) {
    return { ...one(), broken: e instanceof Error ? e : new Error(String(e)) };
  }
}

/** The page's name and its place among the pages: "Appointments · 3 of 7". */
export const tagOf = (w: Walk, i: number) => `${w.pages[i]?.name ?? ''} · ${i + 1} of ${w.pages.length}`;

/* ---------- pictures ---------- */
const pictures = new Map<string, 'ok' | 'bad' | Promise<void>>();
/** Whether the picture at `url` is known to draw (`ok`) or not (`bad`); undefined before it has been tried. */
export const knownPicture = (url: string) => { const v = pictures.get(url); return v === 'ok' || v === 'bad' ? v : undefined; };
/** Resolves once the picture has been decoded (or is known not to load): showing it then is not a frame late. */
export function decoded(url: string): Promise<void> {
  const have = pictures.get(url);
  if (have === 'ok' || have === 'bad') return Promise.resolve();
  if (have) return have;
  const img = new Image();
  const cors = credentials(url);
  if (cors) img.crossOrigin = cors;   // (the same request the tile's <img> makes, so the decoded one is what it shows)
  img.src = url;
  const done = img.decode().then(() => { pictures.set(url, 'ok'); }, () => { pictures.set(url, 'bad'); });
  pictures.set(url, done);
  return done;
}
/** A picture that did not load, found out by the tile that drew it. */
export const brokenPicture = (url: string) => { pictures.set(url, 'bad'); };
