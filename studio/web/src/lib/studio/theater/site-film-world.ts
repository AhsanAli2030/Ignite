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
import { SITE_MOTION, contactRows, feelShown, hasVisitorsCard, siteChips, siteIntroSig, sitePageSig, siteFormSig, visitorsSig, feelSig } from '@/lib/studio/brief/site-film';
import { understood } from '@/lib/studio/brief/film';
import { CARD_GAP, NARROW_GAP, NARROW_INTRO_MIN, NARROW_PAD, NARROW_SLOT, NARROW_W, ROW_GAP, SCENE_H, SCENE_PAD, SCENE_W, bandOf, countWords, linesOf, posterH, stepWords, type PosterParts } from './film-world';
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

/**
 * The scenes' headings (theater/nodes.tsx `RegionNode`), in the app film's grammar (./film-world.ts `HEADINGS`): the band (its step and its name), the title
 * at display size, a line that says what the scene shows. The site's own band is on its poster.
 */
export const SITE_SAID = { intro: 'Your site', sitepages: 'The pages', visitors: 'What visitors do', feel: 'How it feels' } as const;
const SITE_STEPS = 4;
export const SITE_HEADINGS = {
  intro: { eyebrow: stepWords(1, SITE_STEPS, SITE_SAID.intro) },
  sitepages: { eyebrow: stepWords(2, SITE_STEPS, SITE_SAID.sitepages), title: (n: number) => countWords(n, 'page', 'pages'), line: () => 'Home first: what each page is for and what it shows' },
  visitors: {
    eyebrow: stepWords(3, SITE_STEPS, SITE_SAID.visitors),
    /** Its forms counted ("Two forms"; its card says the one thing to do), else what its card shows. */
    title: (v: SiteFilmVisitors) => (v.forms.length ? countWords(v.forms.length, 'form', 'forms') : v.action ? 'One thing to do' : 'How to reach you'),
    line: () => 'The one thing to do, the forms and where their messages go, and how to reach you',
  },
  feel: { eyebrow: stepWords(4, SITE_STEPS, SITE_SAID.feel), title: () => 'The voice and the look', line: () => 'How it sounds, how it moves, and the look made for it' },
} as const;
/** A website's facts' labels on its poster (theater/poster.tsx), in sentence case. */
export const SITE_CHIP_SAID = { audience: 'Who it’s for', industry: 'Trade', kind: 'Kind of site' } as const;

/* ---------- what each node carries (theater/site-film-nodes.tsx) ---------- */

export type SiteIntroData = { key: 'intro'; intro: SiteFilmIntro; look: SiteFilm['feel']['look']; designing: boolean; narrow: boolean };
export type SitePageData = { key: string; page: SiteFilmPage; n: number; look: SiteFilm['feel']['look']; narrow: boolean };
export type SiteVisitorsData = { key: 'visitors'; visitors: SiteFilmVisitors; look: SiteFilm['feel']['look']; narrow: boolean };
export type SiteFormData = { key: string; form: SiteFilmForm; narrow: boolean };
export type SiteFeelData = { key: 'feel'; feel: SiteFilmFeel; narrow: boolean };

/* ---------- how tall the words are (theater/site-film-nodes.tsx draws them at these sizes) ---------- */

/** A website's poster in words (theater/poster.tsx draws it as it draws an app's: only the words differ). */
export const sitePoster = (i: SiteFilmIntro, look: boolean, designing: boolean): PosterParts => ({
  name: i.name, look, designing: !look && designing, idea: i.idea, line: i.line, said: understood(i), facts: siteChips(i).map((c) => c.text),
  closing: i.action ? { kind: 'action', label: i.action, goal: i.goal } : null,
});

/**
 * A page's card (theater/site-film-nodes.tsx `SitePageNode`, by its own numbers): its window bar (44 and its hairline), its paddings (24), its number and
 * title (28 px on 34, beside the number), what it is for (20 on 28), its sections a row each (20 on 28 beside their bar, 6 over and under, 12 apart), its
 * forms at its foot (18 on 26, 6 over and under, 8 apart). Every word whole; a little to spare, so a card is never taller than its row.
 */
function pageH(p: SiteFilmPage, w: number): number {
  const inner = w - 48, shown = p.sections.slice(0, 8);
  let h = 45 + 24 + Math.max(1, linesOf(p.title, inner - 24, 28, 0.62)) * 34;
  if (p.purpose) h += 12 + linesOf(p.purpose, inner, 20) * 28;
  if (shown.length) h += 16 + shown.reduce((n, x, i) => n + (i ? 12 : 0) + 14 + Math.max(1, linesOf(x, inner - 60, 20)) * 28, 0) + (p.sections.length > 8 ? 12 + 26 : 0);
  if (p.forms.length) h += 16 + p.forms.reduce((n, f, i) => n + (i ? 8 : 0) + 14 + Math.max(1, linesOf(`Form: ${f}`, inner - 52, 18, 0.62)) * 26, 0);
  return h + 24 + 8;
}

/**
 * What visitors do (theater/site-film-nodes.tsx `SiteVisitorsNode`, by its own numbers): its paddings (40), its label (26), the main button (its words on a
 * 32 px line, 16 over and under, the line it stands on a little taller) and its goal (22 px on 32), then "How to reach you" (28 over it, 26, 12 under) and a
 * row each (its 40 px icon beside its words, 12 apart), every word whole.
 */
function visitorsH(v: SiteFilmVisitors, w: number): number {
  const inner = w - 2 * 40;
  let h = 40 + 26;
  if (v.action) {
    h += 16 + Math.max(1, linesOf(v.action, inner - 2 * 28 - 36, 24, 0.62)) * 32 + 2 * 16 + 6;
    if (v.goal) h += 16 + Math.max(1, linesOf(v.goal, inner, 22)) * 32;
  }
  const rows = contactRows(v.contact);
  if (rows.length) h += 28 + 26 + 12 + rows.reduce((n, r, i) => n + (i ? 12 : 0) + Math.max(40, 4 + Math.max(1, linesOf(r.text, inner - 56, 22)) * 32), 0);
  return h + 40;
}

/**
 * A form's card (theater/site-film-nodes.tsx `SiteFormNode`, by its own numbers): its paddings (32), its title beside its icon (26 on 34, the icon 40), what it
 * is for (20 on 28), its fields as chips (20 on 28 inside 6 over and under, 8 apart, wrapping), where its messages go, the page it is on.
 */
function formH(f: SiteFilmForm, w: number): number {
  const inner = w - 2 * 32;
  let h = 32 + Math.max(40, Math.max(1, linesOf(f.title, inner - 52, 26, 0.62)) * 34);
  if (f.purpose) h += 8 + linesOf(f.purpose, inner, 20) * 28;
  if (f.fields.length) {
    let rows = 1, used = 0;
    for (const x of f.fields) { const cw = Math.min(inner, x.length * 20 * 0.56 + 34); if (used && used + 8 + cw > inner) { rows++; used = 0; } used += (used ? 8 : 0) + cw; }
    h += 16 + rows * 42 + (rows - 1) * 8;
  }
  h += 16 + Math.max(1, linesOf(`Messages go to ${f.sendTo || 'your account’s email'}`, inner - 34, 20)) * 28;
  if (f.where) h += 8 + 28;
  return h + 32 + 8;
}

/**
 * How it feels (theater/site-film-nodes.tsx `SiteFeelNode`, by its own numbers): its paddings (40), its parts 24 apart, each a label (18 on 26, 8 under it):
 * the voice (24 on 34), the movement (24 on 34), the kit's parts a row each (an icon of 44 beside its name and what it is for, 12 inside, 12 apart), the
 * look's wishes (22 on 32) and its imagery, then the design once it has landed (its colours, its type, where it came from) or a line while it is made.
 */
function feelH(f: SiteFilmFeel, w: number): number {
  const inner = w - 2 * 40, part = (content: number) => 26 + 8 + content;
  const parts: number[] = [];
  if (f.voice) parts.push(part(Math.max(1, linesOf(f.voice, inner, 24)) * 34));
  parts.push(part(Math.max(1, linesOf(SITE_MOTION[f.motion].join(' · '), inner, 24)) * 34));
  if (f.kit.length) parts.push(part(f.kit.reduce((n, k, i) => n + (i ? 12 : 0) + 26 + Math.max(44, 30 + Math.max(1, linesOf(k.does, inner - 24 - 60, 20)) * 28), 0)));
  else if (f.plain) parts.push(part(32));
  if (f.direction) parts.push(part(Math.max(1, linesOf(f.direction, inner, 22)) * 32 + (f.imagery ? 4 + 28 : 0)));
  if (f.look) parts.push(2 + 2 * 24 + 26 + 12 + 80 + 16 + 80 + 16 + Math.max(1, linesOf('Reusing the saved design and its score, or a new design and its idea', inner - 48 - 28, 20)) * 28);
  else if (f.designing) parts.push(48);
  return 40 + parts.reduce((n, x) => n + x, 0) + Math.max(0, parts.length - 1) * 24 + 40 + 8;
}

/* ---------- the world ---------- */

type Box = { key: SiteScene; title: string; eyebrow?: string; line?: string; w: number; h: number; nodes: (x: number, y: number) => WorldNode[] };

/** What the website film draws of `i.site`, and where: the boxes of the scenes it has, each placing its pieces once it has its place. */
function boxesOf(f: SiteFilm, narrow: boolean): Box[] {
  const pad = narrow ? NARROW_PAD : SCENE_PAD, boxes: Box[] = [];
  const look = f.feel.look;
  // 1. the site's poster: a bare scene (its step on the card), the card in the middle of it, placed as an app's is (./film-world.ts `sceneBoxes`)
  if (f.intro.name) {
    const w = sceneWidth('intro', narrow), cw = w - 2 * pad, ch = posterH(sitePoster(f.intro, !!look, f.feel.designing), cw, narrow);
    const h = Math.max(narrow ? NARROW_INTRO_MIN : SCENE_H, ch + 2 * pad);
    boxes.push({
      key: 'intro', title: '', w, h,
      nodes: (x, y) => [{ id: 'intro', type: 'siteIntro', position: { x: x + pad, y: y + (narrow ? pad : Math.max(pad, Math.round((h - ch) / 2))) }, width: cw, height: ch, data: { key: 'intro', intro: f.intro, look, designing: f.feel.designing, narrow } }],
    });
  }
  // 2. the pages: a window a page, home first, three a row (one on a phone), every card of a row as tall as its tallest
  if (f.pages.length) {
    const w = sceneWidth('sitepages', narrow), line = SITE_HEADINGS.sitepages.line(), title = SITE_HEADINGS.sitepages.title(f.pages.length), band = bandOf(line, w - 2 * pad, title);
    const cols = narrow ? 1 : Math.min(3, f.pages.length), cw = narrow ? w - 2 * pad : PAGE_W;
    const rows: SiteFilmPage[][] = [];
    f.pages.forEach((p, i) => { (rows[Math.floor(i / cols)] ??= []).push(p); });
    const rowH = rows.map((r) => Math.max(...r.map((p) => pageH(p, cw))));
    const gap = narrow ? CARD_GAP : ROW_GAP;
    const h = band + rowH.reduce((n, x) => n + x, 0) + (rows.length - 1) * gap + pad;
    boxes.push({
      key: 'sitepages', title, eyebrow: SITE_HEADINGS.sitepages.eyebrow, line, w, h,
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
    const w = sceneWidth('visitors', narrow), line = SITE_HEADINGS.visitors.line(), title = SITE_HEADINGS.visitors.title(v), band = bandOf(line, w - 2 * pad, title), inner = w - 2 * pad;
    const vh = card ? visitorsH(v, inner) : 0;
    const cols = narrow ? 1 : 2, fw = narrow ? inner : (inner - CARD_GAP) / 2;
    const rows: SiteFilmForm[][] = [];
    v.forms.forEach((x, i) => { (rows[Math.floor(i / cols)] ??= []).push(x); });
    const rowH = rows.map((r) => Math.max(...r.map((x) => formH(x, fw))));
    const h = band + vh + (card && rows.length ? CARD_GAP * 2 : 0) + rowH.reduce((n, x) => n + x, 0) + Math.max(0, rows.length - 1) * CARD_GAP + pad;
    boxes.push({
      key: 'visitors', title, eyebrow: SITE_HEADINGS.visitors.eyebrow, line, w, h,
      nodes: (x, y) => {
        const out: WorldNode[] = [];
        let top = y + band;
        if (card) { out.push({ id: 'visitors', type: 'siteVisitors', position: { x: x + pad, y: top }, width: inner, height: vh, data: { key: 'visitors', visitors: v, look, narrow } }); top += vh + (rows.length ? CARD_GAP * 2 : 0); }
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
    const w = sceneWidth('feel', narrow), line = SITE_HEADINGS.feel.line(), title = SITE_HEADINGS.feel.title(), band = bandOf(line, w - 2 * pad, title), inner = w - 2 * pad, fh = feelH(f.feel, inner);
    boxes.push({
      key: 'feel', title, eyebrow: SITE_HEADINGS.feel.eyebrow, line, w, h: band + fh + pad,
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
