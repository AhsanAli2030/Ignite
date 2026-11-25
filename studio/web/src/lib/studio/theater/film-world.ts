/**
 * The interview's film in the canvas's world (./world.ts lays out the rest): the film's two scenes (the app, its people) as boxes of their own, then the
 * modules for the app: a card per part of it, its workflows and its one-step actions inside (the region keyed `workflows`, as the Build view and the
 * director know it). The numbers are the design's (docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md §5.2).
 *
 * The app's scene is 920 by 640 (taller for words that need it: every word is drawn whole, `linesOf`) and bare: one hero card (`intro`), in the middle of
 * it. The people's scene is 1040 wide, its heading (an eyebrow with its step, its title and a line saying what it shows) in a band of its own, its cards
 * 48 px in: one row of up to three, two rows for four (two a row) and for five or six (three a row), each row in the middle of its scene, rows 96 px apart
 * (room for the character standing on a card's top edge). A person's card is as tall as its words, and every card of a row has its parts at the same
 * heights (its head, its line, each of its facts: the row's tallest), so the cards of a row read across and none has a gap. The camera frames a scene
 * whole at no less than its scene floor (theater/canvas.tsx `SCENE_FLOOR`, 0.55). The world puts the two scenes in fixed places left of the modules,
 * whether they are written yet or not, so nothing moves as they arrive. On a phone (`narrow`) a scene is 600 wide, its cards one under another.
 *
 * The modules: a card per part, in the film's order, every card as wide as the widest: its head (its number, its name, its line, the people who work in
 * it: the piece `module:<key>`, drawn by itself while the card is folded) over its body (`lane:<key>`: its state machines side by side, the biggest first,
 * on a phone one under another, then its list of one-step actions: the Brief's actions, and the spec's sign-ups and procedures by the record they are on).
 * A part with nothing inside yet is its head alone. A workflow the film does not know yet goes to its record's part, else the first. A card only grows
 * (`slots['lane:<key>']`), as a workflow's slot does.
 */
import { manifestRole, workflowKey, workflowSummary, type Brief, type Machine, type RawWorkflow } from 'studio-shared';
import { STORY, hasStory, introChips, keyWords, recordKeyOf, roleFacts, understood, type Film, type FilmIntro, type FilmRole, type RoleFact } from '@/lib/studio/brief/film';
import { lc } from '@/lib/studio/brief/sentences';
import { rolesIn } from './roles';
import type { RegionKey } from './types';
import type { FlowItem, WorldNode } from './world';

/** The app's scene. */
export const SCENE_W = 920;
/** The people's scene: three cards a row, each wide enough for its words, the scene whole at its floor in a pane beside the conversation. */
export const ROLES_W = 1040;
export const SCENE_H = 640;
export const SCENE_PAD = 48;
export const CARD_GAP = 24;
/** Between two rows of cards: room for the character standing whole on a card's top edge. */
export const ROW_GAP = 96;
export const NARROW_W = 600;
export const NARROW_PAD = 32;
/** On a phone, what a scene not written yet keeps of the column (its own height once it has had one). */
export const NARROW_SLOT = 560;
/** On a phone, between two regions one under the other. */
export const NARROW_GAP = 160;
/** A module's card's head at its least (its number badge and its paddings: taller for longer words, `laneHeadH`). */
export const LANE_HEAD = 124;
/** Inside a module's card, round what its body holds. */
export const LANE_PAD = 40;
/** Between two modules' cards: room for the character standing on the next one's top edge. */
export const LANE_GAP = 96;
export const LIST_W = 420;
/** A one-step action in a card's list at its least (theater/nodes.tsx `FlowsListNode`; taller for longer words: `laneListH`). */
export const LANE_ITEM = 64;
/** The widest a person's card is (one alone, or two a row). */
const ROLE_MAX_W = 400;

/** The film's scenes drawn as scenes of their own (its modules are cards in their own region), in the film's order. */
export const SCENES = ['intro', 'roles'] as const satisfies readonly RegionKey[];
export const isScene = (k: RegionKey | 'storyboard'): k is (typeof SCENES)[number] => (SCENES as readonly string[]).includes(k);
/** A scene's width (its place in the row is fixed by them). */
export const sceneW = (k: (typeof SCENES)[number], narrow = false) => (narrow ? NARROW_W : k === 'roles' ? ROLES_W : SCENE_W);

/**
 * A region's box as the world packs it: its size, its heading (`title`, and in the film `eyebrow`, its step, and `line`, what it shows), and what puts its
 * pieces in it once it has its place.
 */
export type Box = { key: RegionKey; title: string; eyebrow?: string; line?: string; w: number; h: number; place: (x: number, y: number) => void };

/* ---------- how tall the words are ---------- */

/**
 * Every word on a film card is whole (no "…"): a card is as tall as its words wrapped in its width, estimated here from their length at the sizes the cards
 * draw them (theater/film-nodes.tsx). Each letter is taken a little wider than Kiln's sans draws it on average (its mono, its heaviest), so an estimate
 * errs toward room to spare, never toward words cut off.
 */
const EM = { text: 0.56, bold: 0.62, mono: 0.62 } as const;

/** The lines `text` wraps to in `width` px at `px` (a word longer than a line breaks anywhere: the cards' `overflow-wrap: anywhere`). */
export function linesOf(text: string, width: number, px: number, em: number = EM.text): number {
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return 0;
  const per = Math.max(1, Math.floor(width / (px * em)));
  let lines = 1, used = 0;
  for (const word of words) {
    let n = word.length;
    if (used && used + 1 + n <= per) { used += 1 + n; continue; }
    if (used) { lines++; used = 0; }
    while (n > per) { lines++; n -= per; }
    used = n;
  }
  return lines;
}

/** A row of chips that wraps onto more rows: each chip its words at `px` (`line` tall) inside `padX`/`padY`, `extra` px of icon and label beside them. */
type ChipStyle = { px: number; line: number; padX: number; padY: number; gap: number; extra?: (i: number) => number };
/** A role's chip (film-nodes.tsx `RoleChips`): 20 px words, 34 tall, 8 apart. */
const ROLE_CHIP: ChipStyle = { px: 20, line: 28, padX: 14, padY: 3, gap: 8 };
/** How tall `texts` are as chips in `width`, every chip whole: one that is wider than the row wraps its own words. */
export function chipsH(texts: string[], width: number, c: ChipStyle = ROLE_CHIP): number {
  if (!texts.length) return 0;
  let rows = 0, rowH = 0, used = 0;
  texts.forEach((t, i) => {
    const room = width - 2 * c.padX - (c.extra?.(i) ?? 0);
    const w = Math.min(width, t.length * c.px * EM.text + 2 * c.padX + (c.extra?.(i) ?? 0));
    const h = 2 * c.padY + Math.max(1, linesOf(t, room, c.px)) * c.line;
    if (used && used + c.gap + w > width) { rows += rowH + c.gap; rowH = 0; used = 0; }
    used += (used ? c.gap : 0) + w;
    rowH = Math.max(rowH, h);
  });
  return rows + rowH;
}

/** A role's name as its chip says it: its card's name in the film, else its key in words (film-nodes.tsx: the role's colour's label, the same words). */
const chipWords = (film: Film) => (r: string) => film.roles.find((x) => roleId(x.key) === roleId(r))?.label ?? keyWords(r.replace(/^@/, ''));

/* ---------- a region's heading ---------- */

/** The film's regions' headings (theater/nodes.tsx `RegionNode`): an eyebrow with the step, the title, and a line that says what the region shows. */
export const HEADINGS = {
  intro: { eyebrow: 'Step 1 · Your app' },
  roles: { eyebrow: 'Step 2', title: 'Who uses it', line: (n: number) => `${n === 1 ? 'One kind of person' : `${n} kinds of people`}: how each gets in, where they start and what they can do` },
  workflows: { eyebrow: 'Step 3', title: 'Modules for this app', line: (n: number) => `${n === 1 ? 'One module' : `${n} modules`}, each with the work that moves through it and the quick actions people take` },
} as const;
/** A heading's band in a region `w` wide: its eyebrow (22 px), its title (48 px), its line (22 px), the hairline under them and the room under that. */
export function bandOf(line: string, w: number): number {
  return 30 + 8 + 56 + (line ? 10 + linesOf(line, w, 22) * 32 : 0) + 32 + 1 + 48;
}

/* ---------- the app ---------- */

/** The app's name size (film-nodes.tsx `IntroNode`): display size, smaller for a longer name, a phone's smaller still. */
export const nameSize = (name: string, narrow: boolean) => (narrow ? 52 : name.length <= 16 ? 76 : name.length <= 24 ? 60 : 48);
/** The app's chips' label words, before their words (film-nodes.tsx `IntroNode`). */
export const CHIP_SAID = { audience: 'For', industry: 'Field', scale: 'Size' } as const;
/** The app's hero card (film-nodes.tsx `IntroNode`): its padding, its badge, the line's size, the gaps between its parts. */
export const HERO = { pad: 48, narrowPad: 32, badge: 64, line: [28, 40], chip: 22, story: 24, arrow: 40 } as const;
/**
 * The person's idea on the app's card (film-nodes.tsx `IntroNode`): a quote with an ember rule at its left (`rule` px and `indent` to its words), its label
 * over it, and under it, while Studio reads, a line that says so (`reading` tall). Quoted alone its words are the line's size (a long idea smaller); once
 * Studio's line is its own the quote is small (`small`), the label "What Studio understood" (`label`) over Studio's line under it.
 */
export const IDEA = { rule: 3, indent: 20, label: [20, 28], smallLabel: [18, 24], small: [20, 28], reading: 30, saidLabel: [20, 28] } as const;
/** The idea's words quoted alone: the line's size, smaller for a long one. */
export const ideaSize = (idea: string): readonly [number, number] => (idea.length <= 160 ? HERO.line : [24, 34]);
/** The person's words as the card quotes them. */
export const quoted = (idea: string) => `“${idea}”`;
/** What the card says over Studio's line, and while Studio reads the idea. */
export const IDEA_SAID = { idea: 'Your idea', understood: 'What Studio understood', reading: 'Studio is reading your idea…' } as const;
/** Studio's line on the app's card, in a soft ember panel with a rule at its left (film-nodes.tsx `IntroNode`). */
export const SAID_PANEL = { padX: 28, padY: 22, rule: 4 } as const;
/** A fact of the app (For, Field, Size) as a tile: an icon in a round well (40), its label (16 px, caps) and its words (22 px). */
export const FACT_TILE = { pad: 20, icon: 40, gap: 16 } as const;
const factTileH = (text: string, w: number) => 2 + 2 * FACT_TILE.pad + FACT_TILE.icon + 14 + 22 + 6 + linesOf(text, w - 2 * FACT_TILE.pad - 2, 22) * 30;

/** A story card of the app (film-nodes.tsx `Story`) in `w`: its label (20 px) and its words (22 px). */
const storyH = (title: string, text: string, w: number) => 2 + 2 * HERO.story + linesOf(title, w - 2 * HERO.story - 2, 20, EM.bold) * 28 + 8 + linesOf(text, w - 2 * HERO.story - 2, 22) * 32;

/** How tall the app's hero card is in `w`: its badge and eyebrow, its name, its line, its chips, its story. */
function introH(i: FilmIntro, w: number, narrow: boolean): number {
  const pad = narrow ? HERO.narrowPad : HERO.pad, inner = w - 2 * pad - 2, size = nameSize(i.name, narrow);
  let h = 2 + 2 * pad + HERO.badge + 24 + linesOf(i.name, inner, size, EM.bold) * (size + 8);
  const said = understood(i), quote = inner - IDEA.rule - IDEA.indent;
  if (i.idea && said) {
    // the idea a small quote (its label over it), then what Studio understood: its label, its line
    h += 24 + IDEA.smallLabel[1] + 4 + linesOf(quoted(i.idea), quote, IDEA.small[0]) * IDEA.small[1];
    // (Studio's line in its own panel: `SAID_PANEL` padding round its label and words)
    h += 24 + 2 * SAID_PANEL.padY + IDEA.saidLabel[1] + 8 + linesOf(i.line, inner - 2 * SAID_PANEL.padX - SAID_PANEL.rule, HERO.line[0]) * HERO.line[1];
  } else if (i.idea) {
    // the idea alone, its label over it, and room under it for the line that says Studio is reading
    const [px, lh] = ideaSize(i.idea);
    h += 24 + IDEA.label[1] + 8 + linesOf(quoted(i.idea), quote, px) * lh + 12 + IDEA.reading;
  } else if (i.line) h += 16 + linesOf(i.line, inner, HERO.line[0]) * HERO.line[1];
  const chips = introChips(i);
  if (chips.length) {
    // the facts as tiles side by side, as tall as the tallest (a phone's one under another)
    const cols = narrow ? 1 : chips.length, tw = (inner - (cols - 1) * FACT_TILE.gap) / cols;
    const hs = chips.map((c) => factTileH(c.text, tw));
    h += 28 + (narrow ? hs.reduce((n, x, k) => n + x + (k ? FACT_TILE.gap : 0), 0) : Math.max(...hs));
  }
  if (hasStory(i)) {
    const parts = [...(i.today ? [[STORY.today, i.today]] : []), ...(i.goals ? [[STORY.goals(i.name), i.goals]] : [])];
    // side by side with an arrow between them (a phone's one under another, the arrow pointing down)
    const two = parts.length === 2, cw = narrow || !two ? inner : (inner - HERO.arrow - 32) / 2;
    const hs = parts.map(([t, x]) => storyH(t, x, cw));
    h += 32 + (narrow ? hs.reduce((n, x) => n + x, 0) + (two ? HERO.arrow + 24 : 0) : Math.max(...hs));
  }
  return Math.ceil(h);
}

/* ---------- the people ---------- */

/** A person's card (film-nodes.tsx `RoleNode`): its top edge, its padding, its avatar, the sizes of its words. */
export const ROLE_CARD = { edge: 4, pad: 28, avatar: 56, gap: 16, badge: 28, factGap: 18, label: 26 } as const;
/** What a person can do, as chips (film-nodes.tsx `RoleNode`): 20 px words, 32 tall, 8 apart. */
const CAN_CHIP: ChipStyle = { px: 20, line: 28, padX: 12, padY: 2, gap: 8 };
/** What a card says where a fact of the others in its row is not decided for it yet. */
export const NOT_YET = 'Not decided yet';
/** The heights of a person's card's parts in `inner` (its head, its line, each of its facts). */
function roleParts(r: FilmRole, inner: number): { head: number; desc: number; facts: Map<RoleFact['kind'], number> } {
  const head = Math.max(ROLE_CARD.avatar, linesOf(r.label, inner - ROLE_CARD.avatar - ROLE_CARD.gap, 28, EM.bold) * 34 + 6 + ROLE_CARD.badge);
  const desc = r.description ? 16 + linesOf(r.description, inner, 22) * 32 : 0;
  const facts = new Map(roleFacts(r).map((f) => [f.kind, ROLE_CARD.label + 6 + (f.kind === 'can' ? chipsH(f.items, inner, CAN_CHIP) : linesOf(f.text, inner, 22) * 30)] as const));
  return { head, desc, facts };
}
/** The parts of a row of people's cards at the same heights: each the row's tallest; a fact any card of the row has, every card has (`NOT_YET` where it is not decided). */
export type RoleSlots = { head: number; desc: number; facts: [RoleFact['kind'], number][] };
const KINDS: RoleFact['kind'][] = ['gets', 'opens', 'can'];
function rowSlots(rs: FilmRole[], inner: number): RoleSlots {
  const parts = rs.map((r) => roleParts(r, inner));
  const facts = KINDS.filter((k) => parts.some((p) => p.facts.has(k))).map((k) => [k, Math.max(...parts.map((p) => p.facts.get(k) ?? ROLE_CARD.label + 6 + 30))] as [RoleFact['kind'], number]);
  return { head: Math.max(...parts.map((p) => p.head)), desc: Math.max(...parts.map((p) => p.desc)), facts };
}
/** How tall a card is with its row's parts. */
const slotsH = (s: RoleSlots) => ROLE_CARD.edge + 2 * ROLE_CARD.pad + s.head + s.desc + (s.facts.length ? 20 + 1 + 20 + s.facts.reduce((n, [, h]) => n + h, 0) + (s.facts.length - 1) * ROLE_CARD.factGap : 0);

/**
 * `n` cards in a scene `W` wide, at most `maxW` each, each row in the middle of the scene, as tall as `rowH` says for the cards in it: each card's size,
 * its place from the scene's top left (`at`), its row, and the scene's size.
 */
function grid(n: number, narrow: boolean, W: number, band: number, maxW: number, rowH: (cards: number[], w: number) => number) {
  const cols = narrow ? 1 : n <= 3 ? n : n === 4 ? 2 : 3, rows = Math.ceil(n / cols);
  const pad = narrow ? NARROW_PAD : SCENE_PAD, gap = narrow ? CARD_GAP : ROW_GAP;
  const w = Math.min(narrow ? W : maxW, (W - 2 * pad - (cols - 1) * CARD_GAP) / cols);
  const rowOf = (i: number) => Math.floor(i / cols);
  const cards = (r: number) => Array.from({ length: Math.min(cols, n - r * cols) }, (_, c) => r * cols + c);
  const hs = Array.from({ length: rows }, (_, r) => rowH(cards(r), w));
  const rowY = hs.map((_, r) => hs.slice(0, r).reduce((s, h) => s + h + gap, 0));
  const content = hs.reduce((s, h) => s + h, 0) + (rows - 1) * gap;
  const H = narrow ? band + content + pad : Math.max(SCENE_H, band + content + pad);
  // a row on its own sits in the middle of the scene's room under its heading
  const top = band + (rows === 1 && !narrow ? (H - band - pad - hs[0]) / 2 : 0);
  return {
    W, H, w, row: rowOf, h: (i: number) => hs[rowOf(i)],
    at: (i: number) => {
      const r = rowOf(i), k = cards(r).length, left = (W - k * w - (k - 1) * CARD_GAP) / 2;
      return { x: left + (i - r * cols) * (w + CARD_GAP), y: top + rowY[r] };
    },
    cols,
  };
}

/** On a phone, the least the app's scene is. */
const NARROW_INTRO_MIN = 600;

/** The film's scenes that have something to show (the app once it has a name, the people once there is one), as boxes; `push` adds a piece to the world. */
export function sceneBoxes(film: Film, narrow: boolean, push: (n: WorldNode) => void): Box[] {
  const out: Box[] = [];
  if (film.intro.name) {
    const W = sceneW('intro', narrow), pad = narrow ? NARROW_PAD : SCENE_PAD, cw = W - 2 * pad;
    const ch = introH(film.intro, cw, narrow);
    const box: Box = {
      key: 'intro', title: '', w: W, h: Math.max(narrow ? NARROW_INTRO_MIN : SCENE_H, ch + 2 * pad),
      // (the hero card in the middle of the scene: of its box as it is packed, which only grows; a phone's at its top)
      place: (x, y) => push({ id: 'intro', type: 'intro', position: { x: x + pad, y: y + (narrow ? pad : Math.max(pad, Math.round((box.h - ch) / 2))) }, width: cw, height: ch, data: { key: 'intro', intro: film.intro, narrow } }),
    };
    out.push(box);
  }
  if (film.roles.length) {
    const W = sceneW('roles', narrow), pad = narrow ? NARROW_PAD : SCENE_PAD, line = HEADINGS.roles.line(film.roles.length);
    const band = bandOf(line, W - 2 * pad);
    const slots = new Map<number, RoleSlots>();
    const g = grid(film.roles.length, narrow, W, band, ROLE_MAX_W, (cards, w) => {
      const s = rowSlots(cards.map((i) => film.roles[i]), w - 2 * ROLE_CARD.pad);
      for (const i of cards) slots.set(i, s);
      return slotsH(s);
    });
    out.push({
      key: 'roles', title: HEADINGS.roles.title, eyebrow: HEADINGS.roles.eyebrow, line, w: g.W, h: g.H,
      place: (x, y) => film.roles.forEach((r, i) => {
        const p = g.at(i);
        push({ id: `r:${r.key}`, type: 'role', position: { x: x + p.x, y: y + p.y }, width: g.w, height: g.h(i), data: { key: `role:${r.key}`, role: r, n: i + 1, narrow, row: `${narrow ? 'n' : 'w'}${g.row(i)}`, slots: slots.get(i)! } });
      }),
    });
  }
  return out;
}

/* ---------- the modules ---------- */

/** A module's card's head (film-nodes.tsx `ModuleNode`): its paddings, its number badge, its people's column (a share of the head) and its label. */
export const MODULE_HEAD = { padX: 40, padTop: 36, padBottom: 32, badge: 56, gap: 24, side: 0.34, label: 'Who works here' } as const;
/** A module's card's head in a card `laneW` wide: its number, its name and its line, its people's chips in a column at the right (a phone's under them). */
export function laneHeadH(label: string, summary: string, chips: string[], laneW: number, narrow = false): number {
  const H = MODULE_HEAD, inner = laneW - 2 * H.padX;
  const side = chips.length && !narrow ? Math.round(inner * H.side) : 0;
  const textW = inner - H.badge - H.gap - (side ? side + 32 : 0);
  const text = linesOf(label, textW, 36, EM.bold) * 44 + (summary ? 8 + linesOf(summary, textW, 22) * 32 : 0);
  const people = chips.length ? 26 + 10 + chipsH(chips, narrow ? inner : side) : 0;
  const body = narrow ? Math.max(H.badge, text) + (people ? 20 + people : 0) : Math.max(H.badge, text, people);
  return Math.max(LANE_HEAD, Math.ceil(H.padTop + body + H.padBottom));
}

/** A card's list of one-step actions: its heading and its line (theater/nodes.tsx `FlowsListNode`). */
export const LANE_LIST = { title: 'Quick actions', line: 'Things people do in one click' };
/** A role's tag in a card's list (theater/nodes.tsx `RoleTag`, large): its dot and its name at 15 px, 12 apart. */
const ROLE_TAG: ChipStyle = { px: 15, line: 22, padX: 0, padY: 0, gap: 12, extra: () => 18 };
/** A card's list of one-step actions (theater/nodes.tsx `FlowsListNode`, the film's): its paddings, its icons, its words' room. */
export const LIST = { padX: 28, padTop: 24, padBottom: 16, icon: 36, dot: 28, gap: 12 } as const;

/**
 * How tall a card's list is (theater/nodes.tsx `FlowsListNode`, the film's): its heading and line beside their icon, then each action (never less than
 * `least`) as tall as its name, what it is done on and who does it wrapped beside its own icon, every word whole.
 */
export function laneListH(items: FlowItem[], chip: (r: string) => string, least: number): number {
  const inner = LIST_W - 2 * LIST.padX, words = inner - LIST.dot - LIST.gap;
  const head = LIST.padTop + Math.max(LIST.icon, linesOf(LANE_LIST.title, inner - LIST.icon - LIST.gap, 22, EM.bold) * 30 + linesOf(LANE_LIST.line, inner - LIST.icon - LIST.gap, 15) * 22) + 16;
  const item = (it: FlowItem) => Math.max(least, Math.ceil(24 + 1 + Math.max(LIST.dot, linesOf(it.label, words, 16, EM.bold) * 24 + linesOf(it.summary, words, 15) * 22 + (it.roles.length ? 6 + chipsH(it.roles.map(chip), words, ROLE_TAG) : 0))));
  return Math.ceil(head + items.reduce((n, it) => n + item(it), 0) + LIST.padBottom);
}

/** A state on a workflow's card's way through (theater/nodes.tsx `MachineNode`, the film's): 15 px words in a chip 28 tall, an arrow before each but the first. */
const STATE_CHIP: ChipStyle = { px: 15, line: 22, padX: 10, padY: 3, gap: 6, extra: (i) => (i ? 22 : 0) };
/**
 * A workflow card's head in the film (theater/nodes.tsx `MachineNode`, `film`): `base` (its title and its line on a line each, its roles, room for what they
 * can do), taller by each line more its title (28 px) or its line (15 px: the film's in Simple, its count in Technical, the longer) wraps to in `w`, and by
 * its way through as chips (`path`).
 */
export function machineHeadH(base: number, title: string, lines: string[], w: number, path: string[] = []): number {
  const inner = w - 56;
  const more = (linesOf(title, inner, 28, EM.bold) - 1) * 34 + (Math.max(1, ...lines.map((l) => linesOf(l, inner, 15))) - 1) * 22;
  return base + Math.max(0, more) + (path.length ? 8 + chipsH(path, inner, STATE_CHIP) : 0);
}

/** A role named anywhere (a Brief key, a Spec name, `@owner`) as one name. */
const roleId = (r: string) => manifestRole(r.replace(/^@/, ''));
const aOrAn = (s: string) => `${/^[aeiou]/i.test(s) ? 'an' : 'a'} ${s}`;

/**
 * Each part's one-step actions (by part key): the Brief's actions (done on a record, making one, or a form of their own), then what else the spec does in one
 * step: its sign-ups, and the procedures that are not the Brief's actions (a plan's, a run's without a skeleton), by the record they are on, else in the part
 * of the people who do them, else the first. `others`: the spec's workflows that are not state machines.
 */
export function laneItems(film: Film, b: Brief, others: RawWorkflow[]): Map<string, FlowItem[]> {
  const out = new Map<string, FlowItem[]>();
  const known = new Set(film.modules.map((m) => m.key)), first = film.modules[0]?.key;
  const home = (k: string | null | undefined) => (k && known.has(k) ? k : first);
  const add = (k: string | undefined, item: FlowItem) => { if (k) out.set(k, [...(out.get(k) ?? []), item]); };
  const thing = (k: string) => aOrAn(lc(b.records.find((r) => r.key === k)?.label ?? keyWords(k)));
  const byRoles = (roles: string[]) => film.modules.find((m) => m.roles.some((r) => roles.some((x) => roleId(x) === roleId(r))))?.key;
  for (const fa of film.actions) {
    const a = (b.actions ?? []).find((x) => x.key === fa.key);
    const summary = a?.record ? `Done on ${thing(a.record)}` : a?.creates ? `Adds ${thing(a.creates.record)}` : 'Done in one click';
    add(home(fa.module), { label: fa.label, summary, roles: fa.roles });
  }
  const told = new Set(film.actions.map((a) => a.key));
  for (const w of others) {
    if (w.kind === 'procedures') {
      for (const p of w.procedures ?? []) {
        if (told.has(p.name)) continue;
        const rec = p.subject ? recordKeyOf(b, p.subject) : null, roles = rolesIn(p.roles);
        add(home((rec && film.recordModule[rec]) || byRoles(roles)), { label: p.label || keyWords(p.name), summary: rec ? `Done on ${thing(rec)}` : 'Done in one click', roles });
      }
    } else if (w.kind === 'registration') {
      const roles = rolesIn(String(w.role ?? '')), rec = typeof w.principal === 'string' ? recordKeyOf(b, w.principal) : null;
      add(home((rec && film.recordModule[rec]) || byRoles(roles)), { label: 'Sign up', summary: 'Makes an account on their own', roles });
    } else {
      add(first, { label: typeof w.label === 'string' ? w.label : keyWords(workflowKey(w)), summary: workflowSummary(w), roles: [] });
    }
  }
  return out;
}

/** How the world lays the modules out: a phone's or not, the workflows' slots (the cards' kept there too), its region's padding, the gap between workflows, a list item's height, and whether a workflow's card says the film's line for it. */
export type LaneOptions = { narrow: boolean; slots: Record<string, { w: number; h: number }>; pad: number; gap: number; /** the least a list's action is */ item: number; captions: boolean };

/**
 * The modules for the app, a card each (null when the film has no part to put the workflows in: the world draws them in a row then). `laid`: the state
 * machines laid out, the biggest first; `place` puts one's pieces at a place (its card's top left) with the film's line for it; `push` adds a piece to the
 * world. Every part has its card, one with nothing inside yet its head alone.
 */
export function laneBox<T extends { w: RawWorkflow; m: Machine; slot: { w: number; h: number } }>(
  film: Film, b: Brief, laid: T[], items: Map<string, FlowItem[]>, o: LaneOptions,
  place: (x: T, cx: number, cy: number, caption?: string) => void, push: (n: WorldNode) => void,
): Box | null {
  const known = new Set(film.modules.map((m) => m.key)), first = film.modules[0]?.key;
  if (!first) return null;
  // its part: as the film tells it, else its record's, else the first
  const partOf = (x: T) => {
    const told = film.flows[workflowKey(x.w)]?.module, own = film.recordModule[recordKeyOf(b, x.m.subject)];
    return told && known.has(told) ? told : own && known.has(own) ? own : first;
  };
  const chip = chipWords(film);
  const listH = (items: FlowItem[]) => laneListH(items, chip, o.item);
  const lanes = film.modules
    .map((m, i) => ({ m, n: i + 1, ms: laid.filter((x) => partOf(x) === m.key), list: items.get(m.key) ?? [] }))
    .map((l) => {
      const list = l.list.length ? listH(l.list) : 0;
      // what it holds: its workflows side by side then its list (a phone: one under another)
      const w = o.narrow ? Math.max(0, ...l.ms.map((x) => x.slot.w), list ? LIST_W : 0)
        : l.ms.reduce((n, x) => n + x.slot.w, 0) + Math.max(0, l.ms.length - 1) * o.gap + (list ? (l.ms.length ? o.gap : 0) + LIST_W : 0);
      const h = o.narrow ? l.ms.reduce((n, x) => n + x.slot.h, 0) + Math.max(0, l.ms.length - 1) * LANE_PAD + (list ? (l.ms.length ? LANE_PAD : 0) + list : 0)
        : Math.max(0, ...l.ms.map((x) => x.slot.h), list);
      return { ...l, w, h, listH: list, open: l.ms.length > 0 || list > 0 };
    });
  const pad = o.narrow ? NARROW_PAD : o.pad;
  // every card as wide as the widest (and never narrower than the people's scene's room), and each only grows
  const laneW = Math.max(...lanes.map((l) => l.w + 2 * LANE_PAD), (o.narrow ? NARROW_W : ROLES_W) - 2 * pad, ...lanes.map((l) => o.slots[`lane:${l.m.key}`]?.w ?? 0));
  // each card's head as tall as its words (the same sum film-nodes.tsx `ModuleNode` draws them by), its body round what it holds
  const head = new Map(lanes.map((l) => [l.m.key, laneHeadH(l.m.label, l.m.summary, l.m.roles.map(chip), laneW, o.narrow)]));
  for (const l of lanes) {
    const k = `lane:${l.m.key}`;
    o.slots[k] = { w: laneW, h: Math.max(head.get(l.m.key)! + (l.open ? 2 * LANE_PAD + l.h : 0), o.slots[k]?.h ?? 0) };
  }
  const line = HEADINGS.workflows.line(lanes.length), band = bandOf(line, laneW);
  const H = band + lanes.reduce((n, l) => n + o.slots[`lane:${l.m.key}`].h, 0) + (lanes.length - 1) * LANE_GAP + pad;
  return {
    key: 'workflows', title: HEADINGS.workflows.title, eyebrow: HEADINGS.workflows.eyebrow, line, w: laneW + 2 * pad, h: H,
    place: (x, y) => {
      let top = y + band;
      for (const l of lanes) {
        const lh = o.slots[`lane:${l.m.key}`].h, hh = head.get(l.m.key)!;
        // the card's body (pushed after its region, so it is drawn over it: both are backdrops at -2, the workflows' cards over them at -1), then its head
        push({ id: `ln:${l.m.key}`, type: 'lane', position: { x: x + pad, y: top }, width: laneW, height: lh, zIndex: -2, data: { key: `lane:${l.m.key}`, label: l.m.label, summary: l.m.summary, roles: l.m.roles, w: laneW, h: lh, head: hh } });
        push({ id: `m:${l.m.key}`, type: 'module', position: { x: x + pad, y: top }, width: laneW, height: hh, data: { key: `module:${l.m.key}`, module: l.m, n: l.n, narrow: o.narrow, lane: `lane:${l.m.key}`, open: l.open } });
        let cx = x + pad + LANE_PAD, cy = top + hh + LANE_PAD;
        for (const it of l.ms) {
          place(it, cx, cy, o.captions ? film.flows[workflowKey(it.w)]?.caption : undefined);
          if (o.narrow) cy += it.slot.h + LANE_PAD; else cx += it.slot.w + o.gap;
        }
        if (l.list.length) {
          push({ id: `wf:list:${l.m.key}`, type: 'flowsList', position: { x: cx, y: cy }, width: LIST_W, height: l.listH, data: { key: `flows:${l.m.key}`, items: l.list, title: LANE_LIST.title, line: LANE_LIST.line, film: true } });
        }
        top += lh + LANE_GAP;
      }
    },
  };
}
