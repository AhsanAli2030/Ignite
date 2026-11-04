/**
 * The design direction drawn for a website, axis by axis, so two sites never start from the same idea: character,
 * how colour is used, a hue family, a type pairing, how the home page opens, the header, the rhythm of sections.
 * Recent draws (site-specs/*\/direction.json, sites only) are avoided. The look agent interprets it; the writers
 * follow its composition lines. Colours or a logo the person gave win over the drawn colour.
 */
import { randomInt } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import type { SiteBrief } from 'studio-shared';
import { supportedFonts } from '../fonts.ts';
import { ROOT, specDir, writeAtomic } from './common.ts';

type Option = { id: string; text: string };
type Axis = 'character' | 'colour' | 'hue' | 'type' | 'hero' | 'header' | 'rhythm';

const AXES: Record<Axis, Option[]> = {
  character: [
    { id: 'monograph', text: 'A printed monograph: wide margins, quiet confidence, photographs given room' },
    { id: 'gallery', text: 'A contemporary gallery: white walls, one work at a time, captions set small and exact' },
    { id: 'broadsheet', text: 'A broadsheet newspaper: a strong grid, ruled columns, headlines that mean business' },
    { id: 'poster', text: 'A Swiss poster: huge type, tight grid, one loud colour, nothing decorative' },
    { id: 'atelier', text: 'A maker\'s workshop: tactile, warm, honest materials, details you want to touch' },
    { id: 'almanac', text: 'An old almanac reborn: small caps, numbered parts, a scholarly pleasure in order' },
    { id: 'studio-night', text: 'A studio at night: dark canvas, one glowing colour, type that feels lit from within' },
    { id: 'seaside', text: 'A seaside postcard: sun-bleached colour, relaxed composition, generous air' },
    { id: 'manifesto', text: 'A manifesto: blunt statements, oversized numerals, strong opinions set large' },
    { id: 'field-notes', text: 'Field notes: pencil-grey rules, annotations in the margin, curiosity on every page' },
  ],
  colour: [
    { id: 'paper-one-accent', text: 'Tinted paper, near-black ink, one saturated accent used sparingly' },
    { id: 'white-bold', text: 'Clean white, true black, one bold colour used in large confident fields' },
    { id: 'dark-canvas', text: 'A dark canvas with warm off-white text and one luminous accent' },
    { id: 'colour-field', text: 'A coloured canvas: the whole page sits in a muted mid-tone, with deep ink' },
    { id: 'duotone', text: 'Two close tones doing all the work, with a sharp complementary accent for actions' },
    { id: 'earth', text: 'Earth pigments: clay, ochre, moss, soot; nothing synthetic' },
    { id: 'sorbet', text: 'A pale, soft ground with one unexpected, candied accent' },
    { id: 'ink-blue', text: 'Ink-washed neutrals, with the accent drawn from the imagery itself' },
  ],
  hue: [
    { id: 'red', text: 'Accent family: reds and vermilions' }, { id: 'orange', text: 'Accent family: oranges and terracottas' },
    { id: 'yellow', text: 'Accent family: yellows and ochres' }, { id: 'green', text: 'Accent family: greens, from moss to bottle' },
    { id: 'teal', text: 'Accent family: teals and sea greens' }, { id: 'blue', text: 'Accent family: blues, from ultramarine to ink' },
    { id: 'violet', text: 'Accent family: violets and aubergines' }, { id: 'pink', text: 'Accent family: pinks and magentas' },
  ],
  type: [
    { id: 'fraunces-manrope', text: 'Headings fraunces, text manrope' }, { id: 'newsreader-inter', text: 'Headings newsreader, text inter' },
    { id: 'cormorant-jost', text: 'Headings cormorant, text jost' }, { id: 'playfair-dm', text: 'Headings playfair, text dm-sans' },
    { id: 'gloock-figtree', text: 'Headings gloock, text figtree' }, { id: 'bodoni-work', text: 'Headings bodoni, text work-sans' },
    { id: 'bricolage-figtree', text: 'Headings bricolage, text figtree' }, { id: 'syne-manrope', text: 'Headings syne, text manrope' },
    { id: 'unbounded-sora', text: 'Headings unbounded, text sora' }, { id: 'space-outfit', text: 'Headings space-grotesk, text outfit' },
    { id: 'anton-karla', text: 'Headings anton, text karla' }, { id: 'archivo-lora', text: 'Headings archivo, text lora' },
    { id: 'marcellus-mulish', text: 'Headings marcellus, text mulish' }, { id: 'prata-lexend', text: 'Headings prata, text lexend' },
    { id: 'chivo-literata', text: 'Headings chivo, text literata' }, { id: 'epilogue-bitter', text: 'Headings epilogue, text bitter' },
  ],
  hero: [
    { id: 'full-bleed-bottom', text: 'Home opens with a full-bleed image; the headline sits low and large over it' },
    { id: 'type-first', text: 'Home opens with type alone: an enormous headline filling the first screen, the image arriving as you scroll' },
    { id: 'asymmetric', text: 'Home opens asymmetrically: the headline on a narrow left column, a tall image bleeding off the right edge' },
    { id: 'stacked-collage', text: 'Home opens with a collage: three images at different sizes overlapping, the headline threaded between them' },
    { id: 'statement-index', text: 'Home opens with one statement above an index list of what the place offers, each row revealing its picture on hover' },
    { id: 'split-scroll', text: 'Home opens split in two: fixed words on one side, images scrolling past on the other' },
    { id: 'marquee-headline', text: 'Home opens with the headline running as a giant slow marquee across a still image' },
    { id: 'framed-window', text: 'Home opens with the image in a small window that grows to fill the screen as you scroll' },
  ],
  header: [
    { id: 'quiet-line', text: 'Header: a thin line of type, wordmark left, links right, no background until you scroll' },
    { id: 'centred-mark', text: 'Header: the mark centred, links split either side' },
    { id: 'pill-island', text: 'Header: a floating pill that sits over the page and shrinks when you scroll' },
    { id: 'hiding-bar', text: 'Header: a solid bar that hides as you read down and returns as you scroll up' },
    { id: 'menu-only', text: 'Header: only the mark and a large "Menu" that opens a full-screen index, on every screen size' },
  ],
  rhythm: [
    { id: 'wide-narrow', text: 'Rhythm: alternate wide image-led sections with narrow text-led ones' },
    { id: 'ruled-rows', text: 'Rhythm: everything sits in ruled rows, like a catalogue' },
    { id: 'tone-shifts', text: 'Rhythm: whole sections change tone (canvas, surface, ink, accent) as you scroll' },
    { id: 'big-numbers', text: 'Rhythm: numbered parts with very large numerals pace the page' },
    { id: 'staggered-columns', text: 'Rhythm: content steps across columns on a 12-column grid, never centred' },
    { id: 'long-pauses', text: 'Rhythm: long pauses of empty space between short, confident sections' },
  ],
};

const ORDER: Axis[] = ['character', 'colour', 'hue', 'type', 'hero', 'header', 'rhythm'];
/** How many recent sites each axis keeps clear of: as many as its options can bear. */
const windowOf = (axis: Axis) => Math.min(AXES[axis].length - 2, 4);
const MOTION = { calm: 'Motion: calm. Slow reveals and image wipes; nothing moves by itself', lively: 'Motion: lively. Sections and pictures move in as you scroll, with staggered lists and a little parallax', bold: 'Motion: bold. Things respond to the pointer, type moves in, tickers run; still never in the way of reading' } as const;

export type Direction = { drawnAt: number; ids: Partial<Record<Axis, string>>; summary: string; lines: string[] };

function history(exclude: string): Direction[] {
  const root = path.join(ROOT, 'site-specs');
  if (!existsSync(root)) return [];
  const out: { at: number; d: Direction }[] = [];
  for (const s of readdirSync(root)) {
    if (s === exclude) continue;
    const f = path.join(root, s, 'direction.json');
    try {
      if (existsSync(f)) out.push({ at: statSync(f).mtimeMs, d: JSON.parse(readFileSync(f, 'utf8')) });
    } catch { /* a broken file */ }
  }
  return out.sort((a, b) => b.at - a.at).map((x) => x.d);
}

/** Draws a direction clear of recent sites (`avoid`: also this site's own last draw, for "another look"). */
export function drawDirection(slug: string, brief: SiteBrief, avoid?: Direction | null): Direction {
  const past = history(slug);
  const fonts = new Set(supportedFonts(ROOT));
  const ids: Partial<Record<Axis, string>> = {};
  const lines: string[] = [];
  for (const axis of ORDER) {
    const recent = new Set(past.slice(0, windowOf(axis)).map((d) => d.ids[axis]));
    if (avoid?.ids[axis]) recent.add(avoid.ids[axis]);
    let options = AXES[axis];
    if (axis === 'type') options = options.filter((o) => { const m = /headings (\S+), text (\S+)/.exec(o.text.toLowerCase()); return !!m && fonts.has(m[1]) && fonts.has(m[2]); });
    const free = options.filter((o) => !recent.has(o.id));
    const pool = free.length ? free : options;
    const pick = pool[randomInt(pool.length)];
    ids[axis] = pick.id;
    lines.push(pick.text);
  }
  lines.push(MOTION[brief.motion.level]);
  const summary = lines[0];
  return { drawnAt: Date.now(), ids, summary, lines };
}

export const writeDirection = (slug: string, d: Direction) => writeAtomic(path.join(specDir(slug), 'direction.json'), JSON.stringify(d, null, 2));

/** The direction as a prompt reads it. */
export function directionText(d: Direction, brief: SiteBrief): string {
  const person = brief.design.fromPerson ? `\nThe person described the look themselves: "${brief.design.direction}". Their words come first; this direction fills only what they left open.` : '';
  return `<design_direction>\n${d.lines.map((l) => `- ${l}`).join('\n')}${person}\n</design_direction>`;
}
