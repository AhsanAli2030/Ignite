/**
 * The interview's film in the canvas's world (./world.ts lays out the rest): the film's two scenes (the app, its people) as boxes of their own, then the
 * modules for the app: a card per part of it, its workflows and its one-step actions inside (the region keyed `workflows`, as the Build view and the
 * director know it). The numbers are the design's (docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md §5.2).
 *
 * The app's scene is 1000 by 640 (taller for words that need it: every word is drawn whole, `linesOf`) and bare: one card (`intro`), a poster of the app
 * (its brand band over Studio's understanding of it), in the middle of it. The people's scene is 1200 wide, its heading ("Who uses <the app>", its step, who
 * it is for) in a band of its own, its profile cards 48 px in: one row of up to three (about 350 wide each), two rows for four (two a row) and for five or
 * six (three a row), each row in the middle of its scene, rows 96 px apart (room for the character standing on a card's top edge). A person's card is as
 * tall as its words, and every card of a row has its parts at the same heights (its head, its line, each of its facts: the row's tallest), so the cards of
 * a row read across and none has a gap. The camera frames a scene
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
import { STORY, hasStory, introChips, keyWords, moreOf, morePages, recordKeyOf, roleFacts, roleKind, understood, type Film, type FilmIntro, type FilmRole, type RoleFact } from '@/lib/studio/brief/film';
import { lc } from '@/lib/studio/brief/sentences';
import { rolesIn } from './roles';
import type { RegionKey } from './types';
import type { FlowItem, WorldNode } from './world';

/** The app's scene: its poster wide enough that its words take few lines, the scene whole at its floor in a pane beside the conversation. */
export const SCENE_W = 1000;
/** The people's scene: three profile cards a row, each about 350 wide (room for its facts' chips), the scene whole at its floor in a pane beside the conversation. */
export const ROLES_W = 1200;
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
const ROLE_MAX_W = 440;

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
/**
 * The same for the app's own faces (its look's heading and body, theater/canvas.tsx `--app-font-*`), which may be far wider than Kiln's (a display serif, a
 * geometric sans) and arrive after the layout: taken wider still, so the brand's words always have room.
 */
const APP_EM = { display: 0.7, text: 0.62 } as const;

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

/* ---------- a scene's heading ---------- */

/**
 * Every scene of both films has one grammar (docs/superpowers/specs/2026-11-27-studio-motion-and-variety-design.md §3.4): a band with its step and its name
 * ("Step 2 of 3 · Who uses it", 20 px), then its title at display size (48 px), a line that says what it shows (22 px), then its cards, in that order. Only
 * the words change between an app and a website, and between projects. An app's film has three scenes (its modules are cards with their workflows inside),
 * a website's four (./site-film-world.ts `SITE_HEADINGS`).
 */
export const SCENE_SAID = { intro: 'Your app', roles: 'Who uses it', workflows: 'What it covers' } as const;
/** How many scenes an app's film has. */
export const APP_STEPS = 3;
/** A scene's band: its step and its name ("Step 2 of 3 · Who uses it"), the motion contract's words, as the conversation's plan line says its steps. */
export const stepWords = (n: number, of: number, scene: string) => `Step ${n} of ${of} · ${scene}`;
/** A count at display size, in words to twelve ("Four kinds of people"), in figures past it. */
const COUNT = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
export const countWords = (n: number, one: string, many: string) => `${COUNT[n] ?? String(n)} ${n === 1 ? one : many}`;
/** The film's regions' headings (theater/nodes.tsx `RegionNode`): the band (`eyebrow`: its step and its name), the title, a line that says what it shows. */
export const HEADINGS = {
  intro: { eyebrow: stepWords(1, APP_STEPS, SCENE_SAID.intro) },
  roles: {
    eyebrow: stepWords(2, APP_STEPS, SCENE_SAID.roles),
    /** "Four kinds of people". */
    title: (n: number) => countWords(n, 'kind of person', 'kinds of people'),
    /** Who the app is for, in the Brief's words, else what each card says. */
    line: (audience = '') => audience || 'How each gets in, where they start and what they can do',
  },
  workflows: {
    eyebrow: stepWords(3, APP_STEPS, SCENE_SAID.workflows),
    /** "Three modules". */
    title: (n: number) => countWords(n, 'module', 'modules'),
    line: () => 'Each with the work that moves through it and the quick actions people take',
  },
} as const;
/**
 * A heading's band in a region `w` wide: its step (20 px on a 28 px line, 10 under it), its title (48 px, as many lines as it wraps to: one when not given),
 * its line (22 px), the hairline under them and the room under that.
 */
export function bandOf(line: string, w: number, title = ''): number {
  return 28 + 10 + Math.max(1, linesOf(title, w, 48, EM.bold)) * 56 + (line ? 10 + linesOf(line, w, 22) * 32 : 0) + 32 + 1 + 48;
}

/* ---------- the poster: every project's first scene ---------- */

/**
 * The poster (theater/poster.tsx), the same for an app and a website, only its words different: a band (its step, the mark on a tile beside the name at
 * display size, a line while Studio designs the look, a thin rule of the look's swatches along its foot), washed into the project's own look once it is
 * made, over a body in Studio's glass and voice: the person's idea, what Studio understood (two skeleton lines while Studio writes it), the facts as tiles,
 * then the closing part (an app's story, Today then With <name>; a website's main action, drawn as its button).
 */
export const BAND = { padTop: 32, padBottom: 40, kicker: [20, 28], kickerGap: 22, mark: 104, narrowMark: 80, gap: 28, narrowGap: 20, designing: [22, 34], designingGap: 10, rule: 6 } as const;
/** What the band says under the name while Studio makes the look (its colours and faces wash in when it lands). */
export const DESIGNING_SAID = 'Studio is designing the look…';
/** The card's body under its band: its paddings (its sides the card's), the gap between its parts. */
export const BODY = { padTop: 32, padBottom: 40, gap: 22 } as const;
/** The poster's sides (the band's and the body's). */
export const introPad = (narrow: boolean) => (narrow ? HERO.narrowPad : HERO.pad);
/** The name's column on the band in a card `w` wide: beside the mark (a phone's under it). */
export const nameColumn = (w: number, narrow: boolean) => w - 2 * introPad(narrow) - 2 - (narrow ? 0 : BAND.mark + BAND.gap);
/**
 * The name's size: the largest display size at which it fits its column on one line, in the face it is drawn in (the project's own once its look is made,
 * `look`: taken wider), else the least, wrapping.
 */
export function nameSize(name: string, look: boolean, column: number, narrow: boolean): number {
  const sizes = narrow ? [56, 48, 42] : [76, 68, 60, 52, 46];
  return sizes.find((px) => linesOf(name, column, px, look ? APP_EM.display : EM.bold) <= 1) ?? sizes[sizes.length - 1];
}
/** The name's line height at a size. */
export const nameLine = (px: number) => px + 6;
/** An app's facts' labels (a website's: ./site-film-world.ts `SITE_CHIP_SAID`), in sentence case. */
export const CHIP_SAID = { audience: 'For', industry: 'Field', scale: 'Size' } as const;
/** The poster's paddings, its line's size, its story's padding and the arrow between its two halves. */
export const HERO = { pad: 48, narrowPad: 32, line: [28, 40], chip: 22, story: 24, arrow: 40 } as const;
/**
 * The person's idea on the poster: a quote with an ember rule at its left (`rule` px and `indent` to its words), its label over it. Quoted alone its words are
 * the line's size (a long idea smaller); once Studio's line is its own the quote is small (`small`), "What Studio understood" over Studio's line under it.
 */
export const IDEA = { rule: 3, indent: 20, label: [20, 28], smallLabel: [18, 24], small: [20, 28], saidLabel: [20, 28] } as const;
/** The idea's words quoted alone: the line's size, smaller for a long one. */
export const ideaSize = (idea: string): readonly [number, number] => (idea.length <= 160 ? HERO.line : [24, 34]);
/** The person's words as the card quotes them. */
export const quoted = (idea: string) => `“${idea}”`;
/** What the poster says over the person's words and over Studio's line. */
export const IDEA_SAID = { idea: 'Your idea', understood: 'What Studio understood' } as const;
/** Studio's line on the poster, in a soft ember panel with a rule at its left; while Studio writes it, `skel` skeleton lines in its place. */
export const SAID_PANEL = { padX: 28, padY: 22, rule: 4, skel: 2 } as const;
/** A fact as a tile: an icon in a round well (34, tinted in the project's accent) beside its label (18 px), its words (22 px) under them. */
export const FACT_TILE = { pad: 18, icon: 34, gap: 16, textTop: 10, label: [18, 24] } as const;
const factTileH = (text: string, w: number) => 2 + 2 * FACT_TILE.pad + FACT_TILE.icon + FACT_TILE.textTop + linesOf(text, w - 2 * FACT_TILE.pad - 2, 22) * 30;
/** A website's main action as its button (24 px words, `h` tall) beside what it is for (20 px). */
export const ACTION = { h: 72, gap: 20, caption: [20, 28] } as const;
/** A half of an app's story (theater/poster.tsx) in `w`: its label (20 px) and its words (22 px). */
const storyH = (title: string, text: string, w: number) => 2 + 2 * HERO.story + linesOf(title, w - 2 * HERO.story - 2, 20, EM.bold) * 28 + 8 + linesOf(text, w - 2 * HERO.story - 2, 22) * 32;

/** What the poster draws, in words (what sizes it): the same parts for an app and a website. */
export type PosterParts = {
  name: string; look: boolean; designing: boolean; idea: string; line: string; said: boolean; facts: string[];
  closing: { kind: 'story'; today: string; goals: string; name: string } | { kind: 'action'; label: string; goal: string } | null;
};
/** An app's poster in words. */
export const appPoster = (i: FilmIntro): PosterParts => ({
  name: i.name, look: !!i.brand, designing: !i.brand && i.designing, idea: i.idea, line: i.line, said: understood(i), facts: introChips(i).map((c) => c.text),
  closing: hasStory(i) ? { kind: 'story', today: i.today, goals: i.goals, name: i.name } : null,
});

/** How tall the poster's band is in a card `w` wide: its step, its mark beside its name (a phone's: over it) and the designing line, its paddings. */
export function posterBandH(p: PosterParts, w: number, narrow: boolean): number {
  const col = nameColumn(w, narrow), size = nameSize(p.name, p.look, col, narrow);
  const name = linesOf(p.name, col, size, p.look ? APP_EM.display : EM.bold) * nameLine(size);
  const designing = p.designing ? BAND.designingGap + linesOf(DESIGNING_SAID, col, BAND.designing[0]) * BAND.designing[1] : 0;
  const lockup = narrow ? BAND.narrowMark + BAND.narrowGap + name + designing : Math.max(BAND.mark, name + designing);
  return BAND.padTop + BAND.kicker[1] + BAND.kickerGap + lockup + BAND.padBottom;
}

/** How tall the poster is in `w`: its band, then its body (the idea and Studio's line, the facts, the closing part). */
export function posterH(p: PosterParts, w: number, narrow: boolean): number {
  const pad = introPad(narrow), inner = w - 2 * pad - 2;
  const parts: number[] = [];
  const quote = inner - IDEA.rule - IDEA.indent;
  const panel = (lines: number) => 2 * SAID_PANEL.padY + IDEA.saidLabel[1] + 8 + lines * HERO.line[1];
  if (p.idea && p.said) {
    // the idea a small quote (its label over it), then what Studio understood in its own panel: its label, its line
    parts.push(IDEA.smallLabel[1] + 4 + linesOf(quoted(p.idea), quote, IDEA.small[0]) * IDEA.small[1]);
    parts.push(panel(linesOf(p.line, inner - 2 * SAID_PANEL.padX - SAID_PANEL.rule, HERO.line[0])));
  } else if (p.idea) {
    // the idea alone, its label over it, and room under it for what Studio understood, written as skeleton lines while Studio reads
    const [px, lh] = ideaSize(p.idea);
    parts.push(IDEA.label[1] + 8 + linesOf(quoted(p.idea), quote, px) * lh);
    parts.push(panel(SAID_PANEL.skel));
  } else if (p.line) parts.push(linesOf(p.line, inner, HERO.line[0]) * HERO.line[1]);
  if (p.facts.length) {
    // the facts as tiles side by side, as tall as the tallest (a phone's one under another)
    const cols = narrow ? 1 : p.facts.length, tw = (inner - (cols - 1) * FACT_TILE.gap) / cols;
    const hs = p.facts.map((t) => factTileH(t, tw));
    parts.push(narrow ? hs.reduce((n, x, k) => n + x + (k ? FACT_TILE.gap : 0), 0) : Math.max(...hs));
  }
  const c = p.closing;
  if (c?.kind === 'story') {
    const story = [...(c.today ? [[STORY.today, c.today]] : []), ...(c.goals ? [[STORY.goals(c.name), c.goals]] : [])];
    // side by side with an arrow between them (a phone's one under another, the arrow pointing down)
    const two = story.length === 2, cw = narrow || !two ? inner : (inner - HERO.arrow - 32) / 2;
    const hs = story.map(([t, x]) => storyH(t, x, cw));
    parts.push(narrow ? hs.reduce((n, x) => n + x, 0) + (two ? HERO.arrow + 24 : 0) : Math.max(...hs));
  } else if (c?.kind === 'action') {
    // the button (its words on one line, or wrapping), then what it is for beside it (a phone's under it)
    const button = Math.max(ACTION.h, 2 * 20 + linesOf(c.label, Math.min(inner, 560) - 2 * 28 - 40, 24, EM.bold) * 32);
    const goal = c.goal ? linesOf(c.goal, narrow ? inner : inner - 320, ACTION.caption[0]) * ACTION.caption[1] : 0;
    parts.push(narrow ? button + (goal ? 12 + goal : 0) : Math.max(button, goal));
  }
  const body = parts.length ? BODY.padTop + parts.reduce((n, x) => n + x, 0) + (parts.length - 1) * BODY.gap + BODY.padBottom : 0;
  return Math.ceil(2 + posterBandH(p, w, narrow) + body);
}

/** How tall an app's poster is in `w`. */
const introH = (i: FilmIntro, w: number, narrow: boolean) => posterH(appPoster(i), w, narrow);

/* ---------- the people ---------- */

/**
 * A person's card (film-nodes.tsx `RoleNode`), the same look as the chat's role chips: its head (an avatar of the role's initials in its colour, the name at
 * 30 px, a badge "On the team" or "From outside"; in Technical the role's key beside it), its one-line description, then three aligned rows, each a small
 * label with its icon over its words: Gets in · Starts on · Can (at most four things, the rest counted). The rows of a row of cards are at the same heights.
 */
export const ROLE_CARD = {
  pad: 24, headTop: 26, avatar: 56, gap: 16, label: [30, 36], badge: 28, badgePx: 16, badgeTop: 8, keyPx: 16,
  descTop: 16, desc: [22, 32], factsTop: 18, factGap: 14, factLabel: [18, 24], factTextTop: 4, factText: [22, 30], bodyBottom: 24,
} as const;
/** The rows of a person's card, in the order it shows them. */
export const ROLE_ROWS = ['gets', 'starts', 'can'] as const satisfies readonly RoleFact['kind'][];
export type RoleRow = (typeof ROLE_ROWS)[number];
/** A row's words as the card says them: what their sign-in asks besides after how they get in, how many more pages after where they start, what they can do. */
export const factWords = (f: RoleFact) =>
  f.kind === 'can' ? [...f.items, ...(f.more ? [moreOf(f.more)] : [])].join(' · ') : f.kind === 'starts' ? `${f.text}${f.more ? ` · ${morePages(f.more)}` : ''}` : [f.text, ...f.items].join(' · ');
/** What a card says where a fact of the others in its row is not decided for it yet. */
export const NOT_YET = 'Not decided yet';
/** In Technical, what the card's head says beside its badge: the role's key and how they get in. */
export const techWords = (r: FilmRole) => `${r.key}${r.gets ? ` · ${r.gets}` : ''}`;
/** A row's height in `inner`: its label, its words. */
const factH = (words: string, inner: number) => ROLE_CARD.factLabel[1] + ROLE_CARD.factTextTop + Math.max(1, linesOf(words, inner, ROLE_CARD.factText[0])) * ROLE_CARD.factText[1];
/** The heights of a person's card's parts in `inner` (its head, its line, each of its rows). */
function roleParts(r: FilmRole, inner: number): { head: number; desc: number; facts: Map<RoleRow, number> } {
  const C = ROLE_CARD, col = inner - C.avatar - C.gap;
  // the badge, and in Technical the key beside it (under it where it does not fit)
  const badge = roleKind(r).length * C.badgePx * EM.bold + 28, key = techWords(r).length * C.keyPx * EM.mono;
  const row = badge + 10 + key <= col ? C.badge : C.badge + 6 + Math.max(1, linesOf(techWords(r), col, C.keyPx, EM.mono)) * 24;
  const head = Math.max(C.avatar, linesOf(r.label, col, C.label[0], EM.bold) * C.label[1] + C.badgeTop + row);
  const desc = r.description ? C.descTop + linesOf(r.description, inner, C.desc[0]) * C.desc[1] : 0;
  return { head, desc, facts: new Map(roleFacts(r).flatMap((f) => ((ROLE_ROWS as readonly string[]).includes(f.kind) ? [[f.kind as RoleRow, factH(factWords(f), inner)] as const] : []))) };
}
/** The parts of a row of people's cards at the same heights: each the row's tallest; a row any card of the row has, every card has (`NOT_YET` where it is not decided). */
export type RoleSlots = { head: number; desc: number; facts: [RoleRow, number][] };
function rowSlots(rs: FilmRole[], inner: number): RoleSlots {
  const parts = rs.map((r) => roleParts(r, inner));
  const facts = ROLE_ROWS.filter((k) => parts.some((p) => p.facts.has(k))).map((k) => [k, Math.max(...parts.map((p) => p.facts.get(k) ?? factH(NOT_YET, inner)))] as [RoleRow, number]);
  return { head: Math.max(...parts.map((p) => p.head)), desc: Math.max(...parts.map((p) => p.desc)), facts };
}
/** How tall a card is with its row's parts. */
const slotsH = (s: RoleSlots) => {
  const C = ROLE_CARD;
  const facts = s.facts.length ? C.factsTop + 1 + C.factsTop + s.facts.reduce((n, [, h]) => n + h, 0) + (s.facts.length - 1) * C.factGap : 0;
  return 2 + C.headTop + s.head + s.desc + facts + C.bodyBottom;
};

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

/** On a phone, the least the poster's scene is (an app's and a website's). */
export const NARROW_INTRO_MIN = 600;

/** The film's scenes that have something to show (the app once it has a name, the people once there is one), as boxes; `push` adds a piece to the world. */
export function sceneBoxes(film: Film, narrow: boolean, push: (n: WorldNode) => void): Box[] {
  const out: Box[] = [];
  if (film.intro.name) {
    const W = sceneW('intro', narrow), pad = narrow ? NARROW_PAD : SCENE_PAD, cw = W - 2 * pad;
    // (the hero card: its words estimated large, the app's faces arriving after the layout)
    const ch = introH(film.intro, cw, narrow);
    const box: Box = {
      key: 'intro', title: '', w: W, h: Math.max(narrow ? NARROW_INTRO_MIN : SCENE_H, ch + 2 * pad),
      // (the hero card in the middle of the scene: of its box as it is packed, which only grows; a phone's at its top)
      place: (x, y) => push({ id: 'intro', type: 'intro', position: { x: x + pad, y: y + (narrow ? pad : Math.max(pad, Math.round((box.h - ch) / 2))) }, width: cw, height: ch, data: { key: 'intro', intro: film.intro, narrow } }),
    };
    out.push(box);
  }
  if (film.roles.length) {
    const W = sceneW('roles', narrow), pad = narrow ? NARROW_PAD : SCENE_PAD;
    const title = HEADINGS.roles.title(film.roles.length), line = HEADINGS.roles.line(film.intro.audience);
    const band = bandOf(line, W - 2 * pad, title);
    const slots = new Map<number, RoleSlots>();
    const g = grid(film.roles.length, narrow, W, band, ROLE_MAX_W, (cards, w) => {
      const s = rowSlots(cards.map((i) => film.roles[i]), w - 2 * ROLE_CARD.pad);
      for (const i of cards) slots.set(i, s);
      return slotsH(s);
    });
    out.push({
      key: 'roles', title, eyebrow: HEADINGS.roles.eyebrow, line, w: g.W, h: g.H,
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
  const line = HEADINGS.workflows.line(), title = HEADINGS.workflows.title(lanes.length), band = bandOf(line, laneW, title);
  const H = band + lanes.reduce((n, l) => n + o.slots[`lane:${l.m.key}`].h, 0) + (lanes.length - 1) * LANE_GAP + pad;
  return {
    key: 'workflows', title, eyebrow: HEADINGS.workflows.eyebrow, line, w: laneW + 2 * pad, h: H,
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
