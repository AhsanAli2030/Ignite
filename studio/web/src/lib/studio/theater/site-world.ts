/**
 * The website theater's canvas: the design board above, the site below — its navigation in the site's own colours and
 * a card for every page, which becomes the page itself once it is written and photographed. Laid out once per shape
 * (the number of pages), so nothing moves while the run goes on; only what is inside each node changes.
 */
import type { Rect } from './world';

export const DESIGN_W = 1240;
export const DESIGN_H = 660;
export const NAV_H = 96;
export const CARD_W = 460;
export const CARD_H = 360;
const GAP = 56;
const ROW_GAP = 220;

export type SiteNode =
  | { id: 'design'; type: 'siteDesign'; position: { x: number; y: number }; width: number; height: number; data: Record<string, never> }
  | { id: 'nav'; type: 'siteNav'; position: { x: number; y: number }; width: number; height: number; data: Record<string, never> }
  | { id: string; type: 'sitePage'; position: { x: number; y: number }; width: number; height: number; data: { key: string } };

export type SiteWorld = { nodes: SiteNode[]; edges: never[]; regions: Record<'design' | 'site', Rect>; pages: Record<string, Rect>; width: number; height: number };

export function siteWorld(keys: string[]): SiteWorld {
  const n = Math.max(1, keys.length);
  const cols = Math.min(4, Math.max(2, Math.ceil(Math.sqrt(n * 1.4))));
  const gridW = cols * CARD_W + (cols - 1) * GAP;
  const width = Math.max(DESIGN_W, gridW);
  const designX = (width - DESIGN_W) / 2;
  const siteY = DESIGN_H + ROW_GAP;
  const gridY = siteY + NAV_H + GAP;
  const nodes: SiteNode[] = [
    { id: 'design', type: 'siteDesign', position: { x: designX, y: 0 }, width: DESIGN_W, height: DESIGN_H, data: {} },
    { id: 'nav', type: 'siteNav', position: { x: (width - gridW) / 2, y: siteY }, width: gridW, height: NAV_H, data: {} },
  ];
  const pages: Record<string, Rect> = {};
  keys.forEach((key, i) => {
    const x = (width - gridW) / 2 + (i % cols) * (CARD_W + GAP);
    const y = gridY + Math.floor(i / cols) * (CARD_H + GAP);
    nodes.push({ id: `page:${key}`, type: 'sitePage', position: { x, y }, width: CARD_W, height: CARD_H, data: { key } });
    pages[key] = { x, y, width: CARD_W, height: CARD_H };
  });
  const rows = Math.ceil(keys.length / cols);
  const siteH = NAV_H + GAP + rows * CARD_H + Math.max(0, rows - 1) * GAP;
  return {
    nodes, edges: [],
    regions: { design: { x: designX, y: 0, width: DESIGN_W, height: DESIGN_H }, site: { x: (width - gridW) / 2, y: siteY, width: gridW, height: siteH } },
    pages, width, height: siteY + siteH,
  };
}
