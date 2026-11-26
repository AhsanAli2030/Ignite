/**
 * The world of a website's interview film (lib/studio/brief/site-film.ts; 2026-11-26, docs/superpowers/specs/2026-11-26-websites-plan-mode-and-film-design.md):
 * its four scenes in fixed places, left to right in the order they play, a phone's one under another, each scene as tall as its words (the film's reading
 * rule: every word at least 20 px, so a scene framed whole at the camera's scene floor still reads). `world.ts` hands a website's stage here
 * (`layoutWorld` with `site` set), and the canvas draws what comes back with theater/site-film-nodes.tsx.
 *   - `intro` (Step 1 · Your site): the site's poster, one card the scene's size (`siteIntro`, key `intro`): bare, its step on the card.
 *   - `sitepages` (Step 2 · The pages): a small browser window a page (`sitePage`, key `spage:<page>`), home first, up to three a row.
 *   - `visitors` (Step 3 · What visitors do): the main action and how to reach the organisation (`siteVisitors`, key `visitors`), then a card a form
 *     (`siteForm`, key `sform:<form>`), two a row.
 *   - `feel` (Step 4 · How it feels): one card (`siteFeel`, key `feel`): the voice, the movement, film, depth or live 3D, the look's wishes, and the design once
 *     it has landed.
 * A scene not written yet keeps its place (its slot's width; on a phone its last height), so what is drawn never jumps; a region's box only grows while the
 * layout is made the same way (`Reserve`).
 */
import type { SiteFilm, SiteFilmFeel, SiteFilmForm, SiteFilmIntro, SiteFilmPage, SiteFilmVisitors } from '@/lib/studio/brief/site-film';
import { contactRows, feelShown, hasVisitorsCard, siteChips, siteIntroSig, sitePageSig, siteFormSig, visitorsSig, feelSig } from '@/lib/studio/brief/site-film';
import { CARD_GAP, HERO, NARROW_GAP, NARROW_PAD, NARROW_SLOT, NARROW_W, ROW_GAP, SCENE_H, SCENE_PAD, SCENE_W, bandOf, linesOf } from './film-world';
import type { RegionKey } from './types';
import type { Rect, Reserve, World, WorldInput, WorldNode } from './world';

/** The website film's scenes, in the order they play (and the regions they are drawn in). */
export const SITE_SCENES = ['intro', 'sitepages', 'visitors', 'feel'] as const satisfies readonly RegionKey[];
export type SiteScene = (typeof SITE_SCENES)[number];
export const isSiteScene = (k: string): k is SiteScene => (SITE_SCENES as readonly string[]).includes(k);

/** A page's card (three a row), the pages' scene as wide as three of them; between two scenes, the room the app's world keeps. */
export const PAGE_W = 340;
const PAGES_W = 3 * PAGE_W + 2 * CARD_GAP + 2 * SCENE_PAD;
const GAP_X = 260;
/** A scene's width in its fixed place. */
const sceneWidth = (k: SiteScene, narrow: boolean) => (narrow ? NARROW_W : k === 'sitepages' ? PAGES_W : SCENE_W);

/** The scenes' headings (theater/nodes.tsx `RegionNode`): the step, the title, and a line that says what the scene shows. The site's own is on its poster. */
export const SITE_HEADINGS = {
  intro: { eyebrow: 'Step 1 · Your site' },
  sitepages: { eyebrow: 'Step 2', title: 'The pages', line: (n: number) => `${n === 1 ? 'One page' : `${n} pages`}, home first: what each is for and what it shows` },
  visitors: { eyebrow: 'Step 3', title: 'What visitors do', line: () => 'The one thing to do, the forms and where their messages go, and how to reach you' },
  feel: { eyebrow: 'Step 4', title: 'How it feels', line: () => 'How it sounds, how it moves, and the look made for it' },
} as const;

/* ---------- what each node carries (theater/site-film-nodes.tsx) ---------- */

export type SiteIntroData = { key: 'intro'; intro: SiteFilmIntro; look: SiteFilm['feel']['look']; narrow: boolean };
export type SitePageData = { key: string; page: SiteFilmPage; n: number; look: SiteFilm['feel']['look']; narrow: boolean };
export type SiteVisitorsData = { key: 'visitors'; visitors: SiteFilmVisitors; narrow: boolean };
export type SiteFormData = { key: string; form: SiteFilmForm; narrow: boolean };
export type SiteFeelData = { key: 'feel'; feel: SiteFilmFeel; narrow: boolean };

/* ---------- how tall the words are (theater/site-film-nodes.tsx draws them at these sizes) ---------- */

/**
 * The site's name on its poster, at display size by its length, and the poster's initial tile (its step row's badge): the poster's own, apart from the app's
 * card (film-world.ts `nameSize`, which fits a name beside a brand band), so the app's card can change without moving the site's.
 */
export const siteNameSize = (name: string, narrow: boolean) => (narrow ? 52 : name.length <= 16 ? 76 : name.length <= 24 ? 60 : 48);
export const SITE_BADGE = 64;

/** The poster: its step row, its name at display size, Studio's line (or the person's idea), the chips, the main button. */
function introH(i: SiteFilmIntro, w: number, narrow: boolean): number {
  const pad = narrow ? HERO.narrowPad : HERO.pad, inner = w - 2 * pad, size = siteNameSize(i.name, narrow);
  let h = pad + SITE_BADGE + 24 + Math.max(1, linesOf(i.name, inner, size, 0.62)) * (size + 8);
  const line = i.line || i.idea;
  if (line) h += 28 + 30 + 8 + Math.max(1, linesOf(line, inner - 40, 28)) * 40 + 40;
  if (i.idea && i.line) h += 20 + Math.min(3, linesOf(i.idea, inner - 30, 20)) * 28;
  const chips = siteChips(i);
  if (chips.length) h += 28 + (narrow ? chips.length * 126 + (chips.length - 1) * 12 : Math.max(...chips.map((c) => 70 + Math.max(1, linesOf(c.text, (inner - 24 * (chips.length - 1)) / chips.length - 40, 22)) * 30)));
  if (i.action) h += 32 + 76;
  return Math.max(narrow ? 420 : SCENE_H - 2 * SCENE_PAD, h + pad + 24);
}

/** A page's card: its window bar, its title, its address, what it is for, its sections a row each, its forms. */
function pageH(p: SiteFilmPage, w: number): number {
  const inner = w - 48;
  let h = 44 + 24 + Math.max(1, linesOf(p.title, inner, 28, 0.62)) * 34 + 6 + 26;
  if (p.purpose) h += 12 + Math.min(4, linesOf(p.purpose, inner, 20)) * 28;
  if (p.sections.length) h += 18 + p.sections.slice(0, 8).reduce((n, s) => n + 12 + Math.max(1, Math.min(2, linesOf(s, inner - 44, 20))) * 28, 0) + (p.sections.length > 8 ? 34 : 0);
  if (p.forms.length) h += 16 + p.forms.length * 44;
  return h + 24;
}

/** What visitors do: the main button and its goal, then how to reach the organisation, a row each. */
function visitorsH(v: SiteFilmVisitors, w: number): number {
  const inner = w - 2 * 40;
  let h = 40 + 30 + 10;
  if (v.action) h += 80 + (v.goal ? 10 + Math.min(3, linesOf(v.goal, inner, 22)) * 32 : 0);
  const rows = contactRows(v.contact);
  if (rows.length) h += 24 + rows.reduce((n, r) => n + 10 + Math.max(1, linesOf(r.text, inner - 56, 22)) * 32, 0);
  return h + 40;
}

/** A form's card: its title, what it is for, its fields as chips, where its messages go, the page it is on. */
function formH(f: SiteFilmForm, w: number): number {
  const inner = w - 2 * 32;
  let h = 32 + Math.max(1, linesOf(f.title, inner - 52, 26, 0.62)) * 34;
  if (f.purpose) h += 8 + Math.min(3, linesOf(f.purpose, inner, 20)) * 28;
  if (f.fields.length) { let rows = 1, used = 0; for (const x of f.fields) { const cw = Math.min(inner, x.length * 20 * 0.56 + 32); if (used && used + 8 + cw > inner) { rows++; used = 0; } used += (used ? 8 : 0) + cw; } h += 16 + rows * 44 - 8; }
  h += 16 + Math.max(1, linesOf(`Messages go to ${f.sendTo || 'your account’s email'}`, inner - 34, 20)) * 28;
  if (f.where) h += 8 + 28;
  return h + 32;
}

/** How it feels: the voice, the movement, the kit's parts a row each, the look's wishes, and the design once it has landed (its colours, its type, its source). */
function feelH(f: SiteFilmFeel, w: number): number {
  const inner = w - 2 * 40;
  let h = 40;
  if (f.voice) h += 30 + 8 + Math.max(1, linesOf(f.voice, inner, 24)) * 34 + 20;
  h += 30 + 8 + 34 + 20;
  if (f.kit.length) h += 30 + 8 + f.kit.reduce((n, k) => n + 12 + 32 + Math.max(1, linesOf(k.does, inner - 70, 20)) * 28, 0) + 20;
  else if (f.plain) h += 30 + 8 + 34 + 20;
  if (f.direction) h += 30 + 8 + Math.min(4, linesOf(f.direction, inner, 22)) * 32 + 20;
  if (f.look) h += 24 + 30 + 8 + 96 + 20 + 110 + 20 + Math.max(1, linesOf('Reusing the saved design', inner, 20)) * 28 + 20;
  else if (f.designing) h += 24 + 48;
  return h + 40;
}

/* ---------- the world ---------- */

type Box = { key: SiteScene; title: string; eyebrow?: string; line?: string; w: number; h: number; nodes: (x: number, y: number) => WorldNode[] };

/** What the website film draws of `i.site`, and where: the boxes of the scenes it has, each placing its pieces once it has its place. */
function boxesOf(f: SiteFilm, narrow: boolean): Box[] {
  const pad = narrow ? NARROW_PAD : SCENE_PAD, boxes: Box[] = [];
  const look = f.feel.look;
  // 1. the site's poster: a bare scene (its step on the card), one card the scene's size
  if (f.intro.name) {
    const w = sceneWidth('intro', narrow), cw = w - 2 * pad, ch = introH(f.intro, cw, narrow);
    boxes.push({
      key: 'intro', title: '', w, h: ch + 2 * pad,
      nodes: (x, y) => [{ id: 'intro', type: 'siteIntro', position: { x: x + pad, y: y + pad }, width: cw, height: ch, data: { key: 'intro', intro: f.intro, look, narrow } }],
    });
  }
  // 2. the pages: a window a page, home first, three a row (one on a phone), every card of a row as tall as its tallest
  if (f.pages.length) {
    const w = sceneWidth('sitepages', narrow), line = SITE_HEADINGS.sitepages.line(f.pages.length), band = bandOf(line, w - 2 * pad);
    const cols = narrow ? 1 : Math.min(3, f.pages.length), cw = narrow ? w - 2 * pad : PAGE_W;
    const rows: SiteFilmPage[][] = [];
    f.pages.forEach((p, i) => { (rows[Math.floor(i / cols)] ??= []).push(p); });
    const rowH = rows.map((r) => Math.max(...r.map((p) => pageH(p, cw))));
    const gap = narrow ? CARD_GAP : ROW_GAP;
    const h = band + rowH.reduce((n, x) => n + x, 0) + (rows.length - 1) * gap + pad;
    boxes.push({
      key: 'sitepages', title: SITE_HEADINGS.sitepages.title, eyebrow: SITE_HEADINGS.sitepages.eyebrow, line, w, h,
      nodes: (x, y) => {
        let top = y + band;
        return rows.flatMap((r, ri) => {
          const out = r.map((p, ci): WorldNode => ({
            id: `sp:${p.key}`, type: 'sitePage', position: { x: x + pad + ci * (cw + CARD_GAP), y: top }, width: cw, height: rowH[ri],
            data: { key: `spage:${p.key}`, page: p, n: ri * cols + ci + 1, look, narrow },
          }));
          top += rowH[ri] + gap;
          return out;
        });
      },
    });
  }
  // 3. what visitors do: its own card (the main button, how to reach them) across the scene, then the forms, two a row
  const v = f.visitors, card = hasVisitorsCard(v);
  if (card || v.forms.length) {
    const w = sceneWidth('visitors', narrow), line = SITE_HEADINGS.visitors.line(), band = bandOf(line, w - 2 * pad), inner = w - 2 * pad;
    const vh = card ? visitorsH(v, inner) : 0;
    const cols = narrow ? 1 : 2, fw = narrow ? inner : (inner - CARD_GAP) / 2;
    const rows: SiteFilmForm[][] = [];
    v.forms.forEach((x, i) => { (rows[Math.floor(i / cols)] ??= []).push(x); });
    const rowH = rows.map((r) => Math.max(...r.map((x) => formH(x, fw))));
    const h = band + vh + (card && rows.length ? CARD_GAP * 2 : 0) + rowH.reduce((n, x) => n + x, 0) + Math.max(0, rows.length - 1) * CARD_GAP + pad;
    boxes.push({
      key: 'visitors', title: SITE_HEADINGS.visitors.title, eyebrow: SITE_HEADINGS.visitors.eyebrow, line, w, h,
      nodes: (x, y) => {
        const out: WorldNode[] = [];
        let top = y + band;
        if (card) { out.push({ id: 'visitors', type: 'siteVisitors', position: { x: x + pad, y: top }, width: inner, height: vh, data: { key: 'visitors', visitors: v, narrow } }); top += vh + (rows.length ? CARD_GAP * 2 : 0); }
        rows.forEach((r, ri) => {
          r.forEach((fm, ci) => out.push({ id: `sf:${fm.key}`, type: 'siteForm', position: { x: x + pad + ci * (fw + CARD_GAP), y: top }, width: fw, height: rowH[ri], data: { key: `sform:${fm.key}`, form: fm, narrow } }));
          top += rowH[ri] + CARD_GAP;
        });
        return out;
      },
    });
  }
  // 4. how it feels: one card across the scene
  if (feelShown(f.feel)) {
    const w = sceneWidth('feel', narrow), line = SITE_HEADINGS.feel.line(), band = bandOf(line, w - 2 * pad), inner = w - 2 * pad, fh = feelH(f.feel, inner);
    boxes.push({
      key: 'feel', title: SITE_HEADINGS.feel.title, eyebrow: SITE_HEADINGS.feel.eyebrow, line, w, h: band + fh + pad,
      nodes: (x, y) => [{ id: 'feel', type: 'siteFeel', position: { x: x + pad, y: y + band }, width: inner, height: fh, data: { key: 'feel', feel: f.feel, narrow } }],
    });
  }
  return boxes;
}

/** What makes the website film be laid out again: its words, its pages and forms, how it feels, the design once landed, and the phone's way or the wide one. */
export function siteShape(f: SiteFilm, narrow: boolean): string {
  return ['site', siteIntroSig(f.intro), f.pages.map(sitePageSig).join('|'), visitorsSig(f.visitors), f.visitors.forms.map(siteFormSig).join('|'), feelSig(f.feel), f.feel.look?.key ?? '', f.feel.designing ? 'designing' : '', narrow ? 'narrow' : ''].join('#');
}

/**
 * The website film's world: its scenes in their fixed places (a phone's one under another, a scene not written yet keeping its room), each region's box
 * growing only (`reserve`, kept while the layout is made the same way).
 */
export function layoutSiteFilm(i: WorldInput, reserve: Reserve): World {
  const f = i.site!, narrow = !!i.narrow;
  const same = !!reserve.narrow === narrow;
  const kept: Reserve['regions'] = same ? { ...reserve.regions } : {};
  const boxes = boxesOf(f, narrow);
  for (const b of boxes) {
    const r = kept[b.key];
    b.w = Math.max(b.w, r?.w ?? 0);
    b.h = Math.max(b.h, r?.h ?? 0);
    kept[b.key] = { w: b.w, h: b.h };
  }
  const regions: Partial<Record<RegionKey, Rect>> = {};
  const nodes: WorldNode[] = [];
  const put = (b: Box, x: number, y: number) => {
    regions[b.key] = { x, y, width: b.w, height: b.h };
    nodes.push({ id: `region:${b.key}`, type: 'region', position: { x, y }, width: b.w, height: b.h, zIndex: -2, selectable: false, draggable: false, data: { region: b.key, title: b.title, ...(b.eyebrow ? { eyebrow: b.eyebrow } : {}), ...(b.line ? { line: b.line } : {}), w: b.w, h: b.h } });
    nodes.push(...b.nodes(x, y));
  };
  const box = (k: SiteScene) => boxes.find((b) => b.key === k);
  if (narrow) {
    let y = 0;
    for (const k of SITE_SCENES) {
      const b = box(k);
      if (b) { put(b, 0, y); y += b.h + NARROW_GAP; } else y += (kept[k]?.h ?? NARROW_SLOT) + NARROW_GAP;
    }
  } else {
    let x = 0;
    for (const k of SITE_SCENES) { const b = box(k); if (b) put(b, x, 0); x += sceneWidth(k, false) + GAP_X; }
  }
  const all = Object.values(regions);
  const storyboard = all.length
    ? { x: Math.min(...all.map((r) => r.x)), y: Math.min(...all.map((r) => r.y)), width: Math.max(...all.map((r) => r.x + r.width)) - Math.min(...all.map((r) => r.x)), height: Math.max(...all.map((r) => r.y + r.height)) - Math.min(...all.map((r) => r.y)) }
    : { x: 0, y: 0, width: 1200, height: 800 };
  return { regions, storyboard, nodes, edges: [], shape: siteShape(f, narrow), reserve: { regions: kept, slots: {}, narrow } };
}
