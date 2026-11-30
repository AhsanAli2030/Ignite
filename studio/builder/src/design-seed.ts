/**
 * The design seed: a direction drawn for each build, so no two Studio apps start from the same place. It is
 * not a template: it gives no colours, fonts or layouts, only the axes a designer chooses along (character,
 * colour, a hue family, type, the header, the account control, the footer, how the home page opens, the
 * rhythm of sections …). The Builder interprets it for this business. A look the person described in the
 * interview (brief.design, fromPerson) wins over it on every point their words cover.
 *
 * v2: every option has an id, and a draw avoids what the most recent apps drew (`seedHistory` reads their
 * specs/<slug>/look.json). The v1 option texts are kept word for word, so a v1 look.json maps back to ids.
 *
 * Fit before novelty: the frame, home, first-screen, dashboard, list, record and page-heading options carry a fit tag (the
 * kinds of business they suit, `Fit`). The Brief's kinds (`traitsOf`: field work, a back office, a marketplace, bookings, a
 * community, a personal tool) drop the options that don't fit before the draw, then the draw avoids the recent picks as before.
 *
 *   bun studio/builder/src/design-seed.ts --simulate 40 [--seed 7]    # draws 40 seeds in a row, checks the rules, and shows
 *                                                                      # the spread for sample businesses without and with fit
 */
import { entryTime, hiddenFromHistory } from './site/common.ts';
import { randomInt } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WIDGETS, type WidgetSpec } from '../../../tools/modctl/src/app/views/widgets.ts';

export type Axis = 'character' | 'navigation' | 'accountFrame' | 'workHome' | 'colour' | 'hue' | 'type' | 'shape' | 'density' | 'signIn' | 'header' | 'footer' | 'account' | 'home' | 'rhythm' | 'dashboard' | 'list' | 'record' | 'form' | 'pageHeader' | 'chat' | 'board' | 'plan' | 'inbox' | 'files' | 'emphasis' | 'depth' | 'calendar' | 'map' | 'schedule' | 'chart' | 'thread' | 'tabs' | 'card' | 'gallery' | 'tabMore' | 'brandMark' | 'formActions' | 'backLink' | 'smallPrint' | 'invite';
type V1Axis = 'character' | 'navigation' | 'colour' | 'type' | 'shape' | 'density' | 'signIn';

/**
 * The kinds of business and use an option can suit or not: field (work done away from a desk, on a phone), desk (a
 * finance or back office working through many records), market (a marketplace or a public catalogue), booking (classes,
 * appointments and sessions), community (a club, a forum, people sharing their work), personal (a tool for one person or a household).
 */
export const TRAITS = ['field', 'desk', 'market', 'booking', 'community', 'personal', 'bright', 'dark'] as const;
/** The kinds of business (read from the whole Brief); `bright` and `dark` are the person's own words for the look's tone (read from them only). */
const KINDS = ['field', 'desk', 'market', 'booking', 'community', 'personal'] as const;
export type Trait = (typeof TRAITS)[number];
/** An option's fit tag: `for` — only these kinds (none of them in the Brief: dropped); `not` — never these kinds. No tag: any business. */
export type Fit = { for?: readonly Trait[]; not?: readonly Trait[] };

/** A kit element (and, optionally, its variant and literal props) an option can only be drawn with. */
export type Need = { el: string; variant?: string; props?: Record<string, string> };
export type Option = { id: string; label: string; text: string; props?: Record<string, string>; needs?: readonly Need[]; fit?: Fit };

/** The seed as the prompts and look.json carry it: each axis's text (the v1 axes are always there). */
export type DesignSeed = Partial<Record<Axis, string>> & Record<V1Axis, string>;
export type SeedIds = Partial<Record<Axis, string>>;
export type DrawnSeed = { seed: DesignSeed; ids: SeedIds };
export type SeedHistory = { slug: string; drawnAt: number; ids: SeedIds; owner?: string }[];

/** Whose app this run makes (Studio's STUDIO_OWNER, the project's owner): recorded in look.json beside the draw. */
export const ownerOf = () => process.env.STUDIO_OWNER?.trim() || undefined;
export const ownerTag = () => (ownerOf() ? { owner: ownerOf() } : {});
/**
 * The owner's own apps first (every one of them, newest first), then everyone else's: a person who makes app after app
 * sees each new one move away from all of their own before the window reaches other people's.
 */
export function ownerFirst<T extends { owner?: string }>(list: T[], owner = ownerOf()): T[] {
  if (!owner) return list;
  return [...list.filter((x) => x.owner === owner), ...list.filter((x) => x.owner !== owner)];
}

const KIT = WIDGETS as unknown as Record<string, WidgetSpec | undefined>;
/** The generator has the chrome building blocks (accountMenu, navLinks, mobileNav …): the seed may name their settings. */
export const PARTS = 'accountMenu' in KIT;

/* ---------- the options ---------- */

const o = (id: string, label: string, text: string, extra: Pick<Option, 'props' | 'needs' | 'fit'> = {}): Option => ({ id, label, text, ...extra });
/** Fit tags, short: never for these kinds of business; only for these. */
const not = (...t: Trait[]): Pick<Option, 'fit'> => ({ fit: { not: t } });
const only = (...t: Trait[]): Pick<Option, 'fit'> => ({ fit: { for: t } });

/** The accountMenu settings an account option maps to; `placement` is where the control sits, not a prop. */
const account = (id: string, label: string, text: string, props: Record<string, string>): Option => {
  const { placement, variant, ...rest } = props;
  const needs: Need[] = [{ el: 'accountMenu', variant, props: rest }];
  if (placement === 'mobileNav') needs.push({ el: 'mobileNav' });
  return { id, label, text, props, needs };
};

const ALL: Record<Axis, readonly Option[]> = {
  character: [
    o('editorial', 'editorial', 'editorial — generous type, a magazine rhythm, strong headings and quiet chrome'),
    o('console', 'operations console', 'operations console — dense and data-first, compact rows, precise alignment'),
    o('soft', 'soft consumer', 'soft consumer — friendly, airy cards, rounded forms, gentle depth'),
    o('bold', 'bold blocks', 'bold blocks — big type, confident colour fields, high-contrast panels'),
    o('swiss', 'swiss minimal', 'swiss minimal — a strict grid, lots of white space, colour used sparingly'),
    o('craft', 'warm craft', 'warm craft — organic tones, serif accents, a handmade warmth'),
    o('dark-tech', 'dark technical', 'dark technical — dark-first surfaces, luminous accents, monospace details'),
    o('playful', 'playful', 'playful — saturated colour and lively shapes, still tidy and readable'),
    o('luxury', 'quiet luxury', 'quiet luxury — fine lines, refined serif type, restraint everywhere'),
    o('civic', 'civic', 'civic and trustworthy — clear, sturdy, accessible, plain-spoken'),
  ],
  // the frame of the staff areas: where their navigation, account control and page title live (chrome.frame,
  // tools/modctl/src/app/views/chrome-lint.ts FRAMES). Each is a different app shape, not a different header style.
  navigation: [
    o('sidebar', 'grouped side menu', 'frame "sidebar": a grouped side menu beside the page — a top-level `sideBar` (variant "toggle") with the brand, the area\'s menu as a `navLinks` list and the account control at its foot; a slim page-title bar on top; on phones a bar with a `mobileNav`', { needs: [{ el: 'sideBar', variant: 'toggle' }], ...not('field', 'personal') }),
    o('rail', 'icon rail', 'frame "rail": an icon rail down the left — a top-level `sideBar` (variant "rail": icons, names as tooltips, a button opens the labels) with the account face at its foot — and a page-title strip on top carrying `breadcrumbs`; on phones a bar with a `mobileNav`', { needs: [{ el: 'sideBar', variant: 'rail' }, { el: 'breadcrumbs' }], ...not('field', 'personal') }),
    o('dual', 'two-column side', 'frame "dual": two columns down the side — a top-level `dualSide`: the menu\'s sections as icons, the chosen section\'s pages beside them, the account control and bell at the foot of the icon column; no top bar on desktop; on phones a bar with a `mobileNav`', { needs: [{ el: 'dualSide' }], ...not('field', 'personal') }),
    o('topbar', 'one top bar', 'frame "topbar": one top bar — brand left, the menu as a `navLinks` row (underline or plain; the rest folds into "More"), the account control right; nothing down the side', { needs: [{ el: 'navLinks', variant: 'underline' }], ...not('field') }),
    o('tabs', 'section tabs', 'frame "tabs": a brand bar with the account control, over a full-width row of section tabs (`navLinks`, variant "tabs", phone "scroll") — the current section underlined; nothing down the side', { needs: [{ el: 'navLinks', variant: 'tabs' }], ...not('field') }),
    o('dock', 'floating dock', 'frame "dock": a slim title bar (brand, `breadcrumbs`, theme) and the sections in a floating dock at the bottom of every screen — a top-level `tabBar` (variant "floating"), its last tab the person\'s own ("Me": account and sign out)', { needs: [{ el: 'tabBar', variant: 'floating' }], ...not('desk') }),
    o('tabbar', 'tab bar', 'frame "tabbar": mobile-first — a slim title bar, and the sections as icon tabs: a top-level `tabBar` (variant "side": a column of tabs down the left from md up, a bottom bar on phones), its last tab the person\'s own', { needs: [{ el: 'tabBar', variant: 'side' }], ...not('desk') }),
    o('launcher', 'launcher home', 'frame "launcher": no lasting menu — the area\'s home is a page of section tiles (`launcher`), and every page has a slim bar with the brand, `breadcrumbs` and the account control; people go back through the crumbs', { needs: [{ el: 'launcher' }, { el: 'breadcrumbs' }], ...not('desk') }),
    o('drawer', 'navigation drawer', 'frame "drawer": full-width pages under a slim bar whose menu button opens the navigation as a drawer on every screen size (`mobileNav`, show "always", the area\'s menu), brand beside it, the account control at the right', { needs: [{ el: 'mobileNav', props: { show: 'always' } }], ...not('desk') }),
    o('column', 'centred column', 'frame "column": one narrow centred column — the brand centred, the menu as centred pills under it (`navLinks`, variant "pill", phone "scroll"), the account control as a word at the top right; pages read like a notebook', { needs: [{ el: 'navLinks', variant: 'pill' }], ...not('desk', 'field', 'market') }),
  ],
  // the frame of the customers' own area (layout "account"), drawn apart from the staff frame
  accountFrame: [
    o('topbar', 'one top bar', 'frame "topbar": the customer area keeps the site\'s top bar, its own pages as a `navLinks` row in it, the account control at the right'),
    o('tabs', 'section tabs', 'frame "tabs": a slim bar over a row of tabs (`navLinks`, variant "tabs") for the customer\'s own pages', { needs: [{ el: 'navLinks', variant: 'tabs' }] }),
    o('tabbar', 'tab bar', 'frame "tabbar": the customer\'s pages as icon tabs at the bottom of the phone and down the side on desktop (`tabBar`, variant "side"), the last tab their own', { needs: [{ el: 'tabBar', variant: 'side' }], ...not('desk') }),
    o('dock', 'floating dock', 'frame "dock": the customer\'s pages in a floating dock at the bottom (`tabBar`, variant "floating")', { needs: [{ el: 'tabBar', variant: 'floating' }], ...not('desk') }),
    o('column', 'centred column', 'frame "column": one narrow centred column with the customer\'s pages as centred pills (`navLinks`, variant "pill")', { needs: [{ el: 'navLinks', variant: 'pill' }], ...not('market') }),
  ],
  colour: [
    o('mono-accent', 'monochrome + one accent', 'monochrome with one vivid accent'),
    o('duotone', 'duotone', 'duotone — two strong hues that carry the brand'),
    o('earthy', 'earthy naturals', 'earthy naturals — clay, moss, sand, stone', not('dark')),
    o('bw-neon', 'black and white + neon', 'high-contrast black and white with a single neon signal colour'),
    o('pastels', 'soft pastels', 'soft pastels on a light canvas', not('dark')),
    o('jewel-dark', 'jewel tones on dark', 'jewel tones on a dark canvas', not('bright')),
    o('warm-neutral', 'warm neutrals + deep accent', 'warm neutrals with one deep, saturated accent', not('dark', 'bright')),
    o('cool-slate', 'cool slate + signal', 'cool slate with a bright signal colour'),
    o('tinted-canvas', 'tinted canvas', 'a tinted canvas — the page itself a pale wash of the signal hue, ink in a deep shade of the same hue', not('dark')),
    o('deep-canvas', 'deep coloured canvas', 'a deep coloured canvas — the signal hue at very low lightness as the background, light ink, one bright counter-colour', not('bright')),
  ],
  hue: [
    o('red', 'red', 'signal red / vermilion'),
    o('orange', 'orange', 'tangerine / burnt orange'),
    o('amber', 'amber', 'amber / saffron / mustard'),
    o('olive', 'olive', 'olive / chartreuse / lime'),
    o('green', 'green', 'leaf / forest / emerald'),
    o('teal', 'teal', 'teal / sea green / jade'),
    o('cyan', 'cyan', 'petrol / cyan / lagoon'),
    o('blue', 'blue', 'cobalt / ultramarine — never the default UI blue'),
    o('violet', 'violet', 'indigo / violet / iris'),
    o('magenta', 'magenta', 'plum / magenta / raspberry'),
  ],
  type: [
    o('serif-sans', 'display serif + sans', 'a display serif for headings with a clean sans for text'),
    o('geometric', 'geometric sans', 'one geometric sans throughout, with confident weight contrast'),
    o('grotesk-mono', 'grotesk + mono', 'a grotesk for text with monospace details for numbers and labels'),
    o('condensed', 'condensed display', 'a condensed display face for headings with a neutral text face'),
    o('humanist', 'humanist sans', 'a humanist sans throughout, warm and very readable'),
    o('rounded', 'rounded sans', 'a rounded sans throughout'),
    o('slab', 'slab serif + sans', 'a slab serif for headings with a plain sans for text'),
  ],
  shape: [
    o('square', 'square corners', 'square corners and hairline borders'),
    o('soft', 'soft corners', 'softly rounded corners'),
    o('pill', 'pill controls', 'pill-shaped controls with rounded cards'),
  ],
  density: [o('compact', 'compact', 'compact'), o('comfortable', 'comfortable', 'comfortable'), o('spacious', 'spacious', 'spacious')],
  signIn: [
    o('split-panel', 'split screen', 'split screen: a bold brand panel (colour, pattern or very large type — no stock photo) beside the form'),
    o('photo-card', 'photo + floating card', 'a full-bleed photograph of the business with the form on a floating card'),
    o('pattern-card', 'card on a pattern', 'a centred card on a background pattern or gradient drawn with CSS'),
    o('typographic', 'typographic', 'typographic: one large statement headline, the form beneath it, no image'),
    o('collage', 'icon collage', 'a collage of the business’s own icons and shapes on one side, the form on the other'),
    o('minimal', 'minimal column', 'minimal single column: the logo, one line about the business, the form — nothing else'),
  ],
  header: [
    o('hairline', 'hairline', 'Hairline bar: the brand left, the links centred in small type, the account control far right, one fine rule beneath; no fill, no shadow'),
    o('masthead', 'masthead', 'Masthead: the brand set large and centred on a row of its own, the links in a thin centred row beneath; account control and theme switch tucked at the right end of that row'),
    o('split', 'split', 'Split: links on the left, the brand dead centre, the account control and one call to action on the right'),
    o('dock', 'floating dock', 'Floating dock: a compact bar inset from the top and sides with its own surface and border or shadow, holding brand, links and account; the page scrolls beneath it'),
    o('overlay', 'menu overlay', 'Minimal + overlay: only the brand and one menu button in the bar on every screen size; the button opens a full-screen overlay with the links set very large and the account control at its foot', {
      needs: [{ el: 'mobileNav', variant: 'full', props: { show: 'always' } }],
    }),
    o('rail', 'side rail', 'Side rail: on desktop a sideBar down the left beside the page — brand at the top, links stacked, account control at the bottom; on phones a slim top bar with a menu button', { needs: [{ el: 'sideBar' }] }),
    o('utility', 'utility strip', 'Utility strip + main bar: a thin strip above (a line about the business, hours or contact, theme switch, sign-in links) and a taller main bar with brand, links and the account control'),
    o('transparent', 'transparent', 'Over the first section: the bar sits transparent on each page’s opening band in light ink, turning solid once scrolled; pages without an opening band get the solid bar', {
      needs: [{ el: 'headerBar', variant: 'overlay' }],
    }),
    o('tabbar', 'tab bar', 'Slim top + phone tab bar: a slim bar with only the brand and account control; the main links are icon tabs fixed to the bottom on phones and sit in the slim bar on desktop'),
    o('ledger', 'ledger', 'Ledger: the bar drawn as a row of bordered cells — a brand cell, one cell per link, an account cell — like a timetable'),
  ],
  footer: [
    o('colophon', 'colophon', 'one quiet line: brand, © line, three small links; nothing else'),
    o('columns', 'link columns', 'brand and one line about the business, three or four short link columns, small print beneath'),
    o('bigbrand', 'big brand', 'the brand set enormous across the full width at the very bottom, a short row of links above'),
    o('visit', 'visit us', 'address, hours and contact as large type or a card, with a directions link (no premises: how to reach a person)'),
    o('ctaband', 'call-to-action band', 'one last headline and one button in a full-width colour field, then a slim line of small print'),
    o('index', 'index', 'every public page as a dense small-type list grouped by purpose, like a printed catalogue’s index'),
    o('slab', 'slab', 'an inverted slab in the dark palette or brand colour, tall, two columns: what the business is | the links'),
    o('signed', 'signed note', 'a short first-person line from the people behind the business, signed with a name, then the small print'),
  ],
  account: [
    account('initials-circle', 'initials circle', 'initials in a circle in the signal colour, dropdown; signed out: one ‘Sign in’ link', { variant: 'face', face: 'circle', panel: 'dropdown', signedOut: 'links' }),
    account('name-chevron', 'name + chevron', 'first name and a chevron, no face, dropdown; signed out: a link and one primary join button', { variant: 'name', face: 'none', panel: 'dropdown', signedOut: 'button' }),
    account('monogram-square', 'square monogram', 'a square two-letter monogram in the heading font, opening a side sheet with the links set large; signed out: an outlined button', { variant: 'face', face: 'square', panel: 'sheet', signedOut: 'button' }),
    account('business-icon', 'business icon', 'one line icon chosen for this business (a ticket, a key, a cup — never a generic person icon), dropdown; signed out: the same icon opening a small menu', { variant: 'icon', panel: 'dropdown', signedOut: 'menu' }),
    account('word', 'a word', 'a plain word in this business’s language (‘My table’, ‘Your shelf’), underline on hover, dropdown; signed out: two text links', { variant: 'text', panel: 'dropdown', signedOut: 'links' }),
    account('pill', 'pill', 'a pill button holding a small face and the first name, opening a sheet; signed out: one primary button', { variant: 'button', face: 'circle', panel: 'sheet', signedOut: 'button' }),
    account('rounded-sheet', 'rounded face + role', 'a rounded-square face with initials and the role beside it on desktop, side sheet; signed out: text links', { variant: 'face', face: 'rounded', panel: 'sheet', signedOut: 'links' }),
    account('in-menu', 'inside the menu', 'no account control in the bar: the account links lead the phone/overlay menu, and the bar shows only a sign-in link when signed out', { variant: 'text', panel: 'sheet', signedOut: 'links', placement: 'mobileNav' }),
  ],
  home: [
    o('statement', 'statement', 'one very large sentence in the business’s own voice, no photograph, the main action as a single link; real content from the first scroll', not('market')),
    o('split', 'unequal split', 'words on one side, one strong photograph or a live record card on the other, at unequal widths (about 5:7), aligned to the bottom edge, not centred'),
    o('story-grid', 'story grid', 'an asymmetric grid of 3–5 tiles of real records or stories, one large lead tile carrying the headline'),
    o('search-first', 'search first', 'the search or booking control itself is the centrepiece, one short line above it, live results straight below (no search to offer: the main action’s first step instead)', not('personal')),
    o('full-bleed', 'full-bleed photo', 'one photograph edge to edge with a short caption block anchored in a corner, never centred', not('market', 'desk')),
    o('rail', 'record rail', 'a short heading, then a horizontally scrolling rail of real records at once; no hero block'),
    o('stats', 'live figures', 'three or four live figures from the app’s own data set large across the top with one line of context', not('market', 'personal')),
    o('collage', 'collage', '3–5 images and type blocks overlapping on a loose grid, slightly offset', not('desk')),
    o('index', 'index', 'a dense, beautifully typeset list of the main records (a timetable, menu board or price list) with filters on top'),
    o('steps', 'steps', 'a numbered sequence of 3–4 full-width bands, each a step of how the business works, the first opening the page', not('market')),
  ],
  rhythm: [
    o('rules', 'hairline rules', 'hairline rules between sections; no cards or boxes'),
    o('bands', 'tinted bands', 'alternating full-width bands of canvas and a tint'),
    o('numbered', 'numbered sections', 'numbered sections (‘01’) with headings in a narrow left column'),
    o('cards', 'cards', 'cards on a tinted canvas, generous gaps'),
    o('columns', 'column grid', 'a strict column grid with captions in the margin column'),
    o('air', 'air', 'whitespace only, very large gaps'),
  ],
  // the page each role lands on once signed in: built for its main job, in this shape
  workHome: [
    o('queue', 'work queue', 'a queue: the records waiting for this person, oldest or most urgent first, as rows they act on right there (a button per row for the next move); a one-line count above', not('community', 'personal')),
    o('today', 'today', 'today: the person\'s day in time order (`calendar` or a timeline of rows), now marked, the next thing large at the top; tomorrow below in small type', not('community', 'market', 'desk')),
    o('board', 'board', 'a board: their work as cards in columns by state, moved with the workflow\'s buttons, each column\'s count in its heading', not('field', 'booking')),
    o('feed', 'activity feed', 'a feed: what happened since they were last here, newest first, each item linking to its record, with what needs them pinned on top', not('desk', 'field', 'booking')),
    o('map', 'map', 'a map: the records with a place on a `map` taking most of the page, a narrow list beside it of those that need attention (no places in the data: a queue instead)', only('field')),
    o('launcher', 'section tiles', 'section tiles: a `launcher` of the person\'s sections, each tile with the count waiting there, and one short row of the most urgent records under it', not('booking')),
    o('search', 'search first', 'search first: one large search over their records at the top, recent and pinned records under it as compact rows', not('field', 'community')),
    o('inbox', 'inbox first', 'inbox first: their notifications and messages as the page — what changed and who asked — each opening the record it is about', not('field', 'booking')),
    o('focus', 'one record in focus', 'one thing in focus: the record they are working on now (or the next one) drawn large with its actions, the rest of the queue as a narrow list beside it', not('market', 'community')),
    o('overview', 'numbers overview', 'an overview: the few numbers this person watches (`figures`) and one chart, then the work waiting — for people who manage by numbers', not('field', 'personal', 'community', 'booking')),
  ],
  dashboard: [
    o('attention', 'what needs me', 'what needs me now: the work waiting for this person fills the page, oldest first, as rows they can act on from there; the numbers are one line of words above it (`figures`, inline)', { needs: [{ el: 'figures', variant: 'inline' }] }),
    o('strip', 'figure strip', 'a ruled strip of figures across the top with no boxes (`figures`, ruled), then the day’s work in two unequal columns', { needs: [{ el: 'figures', variant: 'ruled' }] }),
    o('lead', 'one lead figure', 'the one number that matters most to this business set very large (`figures`, lead), the others small beside it, the work below', { needs: [{ el: 'figures', variant: 'lead' }] }),
    o('agenda', 'agenda', 'the day as an agenda: today’s records in time order down the page, each row saying what happens next; tomorrow and later in smaller type below', not('desk', 'market', 'community')),
    o('board', 'board', 'a board: one column for each workflow state that matters, the records as short cards in them, each column’s heading carrying its count', not('field')),
    o('digest', 'written digest', 'a written digest: a sentence or two in plain words with the live numbers set in the sentence, then short sections separated by rules; no cards and no tiles', { needs: [{ el: 'figures', variant: 'inline' }], ...not('field') }),
    o('chart-led', 'chart led', 'one large chart of the thing this business watches (`chart` with the `type` that suits what it counts) as the body of the page, the work waiting in a narrow column beside it', { needs: [{ el: 'chart', props: { type: 'bars' } }], ...not('field', 'personal') }),
  ],
  list: [
    o('lined', 'lined table', 'a dense table (`dataTable`, lined) under one search field, filters as a bar of pills (`filters`, bar) when the records come in few kinds', { needs: [{ el: 'dataTable', variant: 'lined' }, { el: 'filters', variant: 'bar' }], ...not('field', 'community') }),
    o('rows', 'open rows', 'rows with no box round them (`dataTable`, rows), generous line height, the state as words at the end of the row', { needs: [{ el: 'dataTable', variant: 'rows' }] }),
    o('cards', 'cards', 'records as cards with the most telling field large (`each` with `card`, or `dataTable`, cards), for records people know by sight', { needs: [{ el: 'dataTable', variant: 'cards' }], ...not('desk') }),
    o('filter-side', 'filters beside', 'filters always open in a column beside the results (`filters`, rail), applied as they change, the results narrower and fuller', { needs: [{ el: 'filters', variant: 'rail' }], ...not('field', 'personal') }),
    o('sheet', 'spreadsheet', 'a spreadsheet for people who work through many records: every cell ruled, row numbers, the head and first column fixed (`dataTable`, grid)', { needs: [{ el: 'dataTable', variant: 'grid' }], ...not('field', 'personal', 'community', 'booking') }),
    o('grouped', 'grouped', 'records grouped under headings by state or by kind, each group a short run of rows, its heading carrying its count'),
    o('board', 'board', 'records as cards in a column per state, moved along by dragging (`board`, columns), for records that move through steps', { needs: [{ el: 'board', variant: 'columns' }], ...not('market', 'personal') }),
    o('split', 'list beside the record', 'the list on one side and the chosen record beside it, the choice kept in the address (`splitView`, panes)', { needs: [{ el: 'splitView', variant: 'panes' }], ...not('field') }),
  ],
  record: [
    o('sheet', 'sheet', 'one sheet: title and status, then the facts as ruled rows, the actions at the end of the sheet, related records below it'),
    o('side-actions', 'side panel', 'two unequal columns: the record’s own content wide, and a narrow column holding its status, the next action and its key facts'),
    o('opening-band', 'opening band', 'an opening `band` in a tone with the title, the status and the one or two facts people look for, then the rest on the page in sections', { needs: [{ el: 'band' }] }),
    o('timeline', 'timeline first', 'the record’s history is the spine of the page: a timeline down the middle, with the actions on the step they belong to', not('market')),
    o('object', 'the object itself', 'the record drawn as the thing it is in this business (a ticket, a receipt, a job card, a dispatch note), using the look’s signature, its actions under it'),
  ],
  // the complex elements: each app that has one draws its own layout of it, so two apps never show the same one
  chat: [
    o('split', 'conversations beside', 'conversations listed beside the open one, messages as bubbles (`chat`, split)', { needs: [{ el: 'chat', variant: 'split' }] }),
    o('stacked', 'one column', 'one column: the conversations, then one of them with a way back, messages as lines with names (`chat`, stacked)', { needs: [{ el: 'chat', variant: 'stacked' }] }),
    o('rail', 'faces rail', 'a rail of faces, the conversation, and a column of its people and files (`chat`, rail)', { needs: [{ el: 'chat', variant: 'rail' }] }),
    o('dock', 'docked panel', 'a button in the corner with the unread count that opens a panel (`chat`, dock), on every page of the area', { needs: [{ el: 'chat', variant: 'dock' }] }),
  ],
  board: [
    o('columns', 'columns', 'columns side by side with cards stacked in them (`board`, columns)', { needs: [{ el: 'board', variant: 'columns' }] }),
    o('lanes', 'a row per stage', 'a row for each stage with its cards running across (`board`, lanes)', { needs: [{ el: 'board', variant: 'lanes' }] }),
    o('list', 'folded sections', 'one folded section per stage, cards as compact rows (`board`, list)', { needs: [{ el: 'board', variant: 'list' }] }),
  ],
  plan: [
    o('table', 'table beside the bars', 'a table of the records beside their bars (`gantt`, table)', { needs: [{ el: 'gantt', variant: 'table' }] }),
    o('roadmap', 'roadmap', 'a roadmap: bands per group with their span rolled up, slim bars named beside them, milestones as diamonds (`gantt`, roadmap)', { needs: [{ el: 'gantt', variant: 'roadmap' }] }),
    o('lanes', 'packed lanes', 'one row per group (a person, a project) with its bars packed in side by side and named inside them (`gantt`, lanes)', { needs: [{ el: 'gantt', variant: 'lanes' }] }),
  ],
  inbox: [
    o('list', 'by day', 'notifications as rows grouped by day (`notificationCenter`, list)', { needs: [{ el: 'notificationCenter', variant: 'list' }] }),
    o('feed', 'timeline', 'notifications as a timeline down the middle, entries taking turns either side (`notificationCenter`, feed)', { needs: [{ el: 'notificationCenter', variant: 'feed' }] }),
    o('cards', 'tiles', 'notifications as tiles by category (`notificationCenter`, cards)', { needs: [{ el: 'notificationCenter', variant: 'cards' }] }),
    o('split', 'reading pane', 'notifications beside a reading pane (`notificationCenter`, split)', { needs: [{ el: 'notificationCenter', variant: 'split' }] }),
  ],
  files: [
    o('list', 'file table', 'files as a table with who added them (`attachments`, list)', { needs: [{ el: 'attachments', variant: 'list' }] }),
    o('grid', 'thumbnails', 'files as thumbnails with a viewer (`attachments`, grid)', { needs: [{ el: 'attachments', variant: 'grid' }] }),
    o('dropzone', 'drop area', 'a large drop area with the limits, files as chips (`attachments`, dropzone)', { needs: [{ el: 'attachments', variant: 'dropzone' }] }),
    o('inline', 'paperclip', 'a paperclip and chips (`attachments`, inline), for a narrow column', { needs: [{ el: 'attachments', variant: 'inline' }] }),
  ],
  // what a chosen thing is filled with in every element (a selected day, the current page, a checked chip), and how far
  // things stand off the page: the design tokens the kit reads (design.emphasis, design.shape.shadows)
  emphasis: [
    o('ink', 'ink fill', 'chosen things (a selected day, the current page, a checked chip) filled with the text colour'),
    o('primary', 'brand fill', 'chosen things filled with the brand colour'),
    o('tint', 'soft tint', 'chosen things on a soft wash of the brand colour, in brand-coloured words'),
  ],
  depth: [
    o('flat', 'flat', 'flat: no shadows, borders and tints do the work'),
    o('soft', 'soft shadows', 'soft blurred shadows under cards and popovers'),
    o('crisp', 'printed shadows', 'hard offset shadows in the ink, like a print: cards look stamped onto the page'),
    o('deep', 'floating', 'long layered shadows: panels and cards float well above the page'),
  ],
  calendar: [
    o('grid', 'month grid', 'months of day cells (`calendar`, grid)', { needs: [{ el: 'calendar', variant: 'grid' }] }),
    o('strip', 'day strip', 'the month as a scrolling row of day chips with big numerals (`calendar`, strip)', { needs: [{ el: 'calendar', variant: 'strip' }] }),
    o('split', 'side panel', 'a panel beside the months with what is chosen, quick choices and the legend (`calendar`, split)', { needs: [{ el: 'calendar', variant: 'split' }] }),
    o('agenda', 'day agenda', 'one row a day with what it holds and why it can\'t be booked (`calendar`, agenda)', { needs: [{ el: 'calendar', variant: 'agenda' }] }),
    o('year', 'whole year', 'twelve small months at once, shaded by how busy each day is (`calendar`, year)', { needs: [{ el: 'calendar', variant: 'year' }] }),
  ],
  map: [
    o('frame', 'map alone', 'the map alone with the chosen place in a card over it (`map`, frame)', { needs: [{ el: 'map', variant: 'frame' }] }),
    o('split', 'list beside', 'a list of the places beside the map, hover and choice shared (`map`, split)', { needs: [{ el: 'map', variant: 'split' }] }),
    o('stacked', 'card strip', 'the map over a strip of cards that moves it (`map`, stacked)', { needs: [{ el: 'map', variant: 'stacked' }] }),
    o('inset', 'small map', 'the list first, a small map card beside it (`map`, inset)', { needs: [{ el: 'map', variant: 'inset' }] }),
    o('full', 'full map', 'the map fills the space under a floating panel to search and filter (`map`, full)', { needs: [{ el: 'map', variant: 'full' }] }),
  ],
  schedule: [
    o('grid', 'people by days', 'people by days, with a day\'s timeline and the month (`schedule`, grid)', { needs: [{ el: 'schedule', variant: 'grid' }] }),
    o('agenda', 'day agenda', 'a list of the bookings grouped by day (`schedule`, agenda)', { needs: [{ el: 'schedule', variant: 'agenda' }] }),
    o('timeline', 'week timeline', 'a row per person with time running across the whole week (`schedule`, timeline)', { needs: [{ el: 'schedule', variant: 'timeline' }] }),
    o('cards', 'day columns', 'a column per day of booking cards (`schedule`, cards)', { needs: [{ el: 'schedule', variant: 'cards' }] }),
  ],
  chart: [
    o('card', 'total over chart', 'the total and its change over the chart (`chart`, card)', { needs: [{ el: 'chart', variant: 'card' }] }),
    o('bare', 'chart alone', 'the drawing alone with a small caption (`chart`, bare)', { needs: [{ el: 'chart', variant: 'bare' }] }),
    o('kpi', 'number + sparkline', 'a big number beside a sparkline (`chart`, kpi)', { needs: [{ el: 'chart', variant: 'kpi' }] }),
    o('split', 'chart + periods', 'the chart beside the latest periods, each with its own bar (`chart`, split)', { needs: [{ el: 'chart', variant: 'split' }] }),
  ],
  thread: [
    o('bubbles', 'bubbles', 'messages as bubbles, yours on the other side (`thread`, bubbles)', { needs: [{ el: 'thread', variant: 'bubbles' }] }),
    o('lines', 'named lines', 'messages as lines under a face and a name, all on one side (`thread`, lines)', { needs: [{ el: 'thread', variant: 'lines' }] }),
    o('cards', 'message cards', 'each message its own card with who and when on top (`thread`, cards)', { needs: [{ el: 'thread', variant: 'cards' }] }),
  ],
  tabs: [
    o('underline', 'underlined', 'tabs underlined (`tabs`, underline)', { needs: [{ el: 'tabs', variant: 'underline' }] }),
    o('pills', 'pills', 'tabs as pills (`tabs`, pills)', { needs: [{ el: 'tabs', variant: 'pills' }] }),
    o('segmented', 'segmented', 'tabs as a segmented control (`tabs`, segmented)', { needs: [{ el: 'tabs', variant: 'segmented' }] }),
    o('vertical', 'side tabs', 'tabs in a column beside their panel (`tabs`, vertical)', { needs: [{ el: 'tabs', variant: 'vertical' }] }),
  ],
  card: [
    o('stacked', 'photo over words', 'cards with the photo over the words (`card`, stacked)', { needs: [{ el: 'card', variant: 'stacked' }] }),
    o('horizontal', 'photo beside', 'cards with the photo beside the words (`card`, horizontal)', { needs: [{ el: 'card', variant: 'horizontal' }] }),
    o('overlay', 'words on the photo', 'cards with the words on the photo (`card`, overlay)', { needs: [{ el: 'card', variant: 'overlay' }] }),
    o('poster', 'mounted print', 'cards as a print in its mount, the title in a band under it (`card`, poster)', { needs: [{ el: 'card', variant: 'poster' }] }),
  ],
  gallery: [
    o('mosaic', 'mosaic', 'photos as a mosaic, one large (`gallery`, mosaic)', { needs: [{ el: 'gallery', variant: 'mosaic' }] }),
    o('carousel', 'carousel', 'photos one at a time in a swipeable carousel (`gallery`, carousel)', { needs: [{ el: 'gallery', variant: 'carousel' }] }),
    o('grid', 'even grid', 'photos in an even grid (`gallery`, grid)', { needs: [{ el: 'gallery', variant: 'grid' }] }),
    o('single', 'one large', 'one large photo with a count of the rest (`gallery`, single)', { needs: [{ el: 'gallery', variant: 'single' }] }),
  ],
  form: [
    o('narrow', 'one narrow column', 'one narrow column with no frame round it; the main button at the end, with one sentence on what happens next'),
    o('beside', 'what happens beside', 'the form in the wider column and, beside it, a narrow note of what happens next and what is needed'),
    o('sections', 'sections', 'fields grouped in titled sections, each section’s title and one line of help in a column to the left'),
    o('card', 'a card on a tint', 'one card on a tinted `band`, the form inside it', { needs: [{ el: 'band' }] }),
    o('inline', 'labels beside', 'each field a ruled row with its label beside it, like a filled-in sheet'),
    o('aside', 'checklist beside', 'the form with, beside it, a checklist of what is filled and what is still needed'),
    o('steps', 'a step at a time', 'the fields in a few short steps with a progress line, one group of fields at a time', not('desk')),
  ],
  // how every page's heading sits (design.elements.pageHeader, set from the draw): 78% of apps had the kit's standard one
  pageHeader: [
    o('standard', 'flush left', 'flush left: the title with its lead line under it, the actions at the right end of the row (`pageHeader`, standard, md)', { needs: [{ el: 'pageHeader', variant: 'standard', props: { size: 'md' } }] }),
    o('split', 'lead beside', 'the title on the left and its lead line set beside it on the right, the actions after it (`pageHeader`, split)', { needs: [{ el: 'pageHeader', variant: 'split', props: { size: 'md' } }] }),
    o('banner', 'heading band', 'the heading on a tinted band of its own, the title, lead and actions inside it (`pageHeader`, banner)', { needs: [{ el: 'pageHeader', variant: 'banner', props: { size: 'md' } }], ...not('desk') }),
    o('centered', 'centred', 'centred over the page: the title, the lead and the actions on one axis (`pageHeader`, centered)', { needs: [{ el: 'pageHeader', variant: 'centered', props: { size: 'md' } }], ...not('desk', 'field') }),
    o('compact', 'compact line', 'a compact line: a small title flush left, the lead short, the work straight under it (`pageHeader`, standard, sm)', { needs: [{ el: 'pageHeader', variant: 'standard', props: { size: 'sm' } }], ...not('community', 'personal') }),
    o('display', 'display title', 'a display title: the page\'s name set very large, the lead quiet under it (`pageHeader`, standard, lg)', { needs: [{ el: 'pageHeader', variant: 'standard', props: { size: 'lg' } }], ...not('desk', 'field') }),
  ],
  // the small parts every app has, which made apps read as one maker's (lookalike check, 2026-11-29): the kit draws each
  // in the way drawn here (manifest `design.house`, set in code by pinDrawnVariants — the ids are the manifest's values)
  tabMore: [
    o('more', '"More" tab', 'a tab bar\'s last tab is "More", over the sections that don\'t fit'),
    o('menu', '"Menu" tab', 'a tab bar\'s last tab is "Menu" and opens every section and the person\'s own links'),
    o('scroll', 'scrolling tabs', 'a tab bar shows every section and scrolls sideways; its last tab is the person\'s own face'),
    o('account', 'the person\'s tab', 'a tab bar\'s last tab is the person\'s own face and first name, the other sections under their name'),
  ],
  brandMark: [
    o('tile', 'filled tile', 'the brand\'s mark is a filled tile in the brand colour'),
    o('circle', 'filled circle', 'the brand\'s mark is a filled circle in the brand colour'),
    o('outline', 'outlined box', 'the brand\'s mark is an outlined box, the glyph in the brand colour'),
    o('bare', 'glyph alone', 'the brand\'s mark is the glyph alone in the brand colour, no box'),
    o('none', 'name only', 'the brand is its name alone, with no mark beside it'),
  ],
  formActions: [
    o('end', 'buttons at the end', 'a form\'s buttons sit at the end of the row, Cancel before Save'),
    o('start', 'buttons at the start', 'a form\'s buttons sit at the start of the row, Save first'),
    o('full', 'one wide button', 'a form ends in one full-width Save button, Cancel as quiet words under it'),
    o('split', 'buttons apart', 'Cancel at the start of the row and Save at its far end'),
    o('bar', 'a bar that stays', 'a form\'s buttons sit in a bar that stays at the foot of the screen while the form scrolls', not('personal')),
  ],
  backLink: [
    o('link', 'link over the title', 'a page\'s way back is a small link with an arrow over the title'),
    o('crumb', 'crumb trail', 'a page\'s way back is a crumb trail over the title: the page above, a slash, this page'),
    o('button', 'round button', 'a page\'s way back is a round arrow button beside the title'),
    o('chip', 'bordered chip', 'a page\'s way back is a bordered pill over the title'),
  ],
  smallPrint: [
    o('standard', '© year name', 'the small print reads "© 2026 Name", then the note'),
    o('plain', 'name and year', 'the small print reads "Name 2026" with no © sign, then the note'),
    o('bare', 'the note alone', 'the small print is the business\'s own note alone, with no © line'),
    o('split', 'two ends', 'the small print has the © line at one end of the row and the note at the other'),
  ],
  // where a sign-in page invites a new person to register (the page's writer places it; only apps people can join have one)
  invite: [
    o('below', 'a line under the form', 'one quiet line under the sign-in button, in this business\'s own words (never "New here?")'),
    o('tabs', 'two tabs', 'two tabs over the form, "Sign in" and the business\'s own word for joining (links to the two pages, the current one marked); nothing about joining under the form'),
    o('corner', 'a corner link', 'a single link in the top corner of the page, opposite the brand; nothing about joining under the form'),
    o('panel', 'in the brand panel', 'the invitation lives in the page\'s other half (the brand panel, the photo side or the headline block) as a sentence and an outlined button; nothing about joining under the form'),
    o('button', 'a second button', 'a second, outlined, full-width button straight under the sign-in button, after a thin "or" rule'),
    o('card', 'a card of its own', 'a separate small card below the sign-in card: one line on what joining gives, and a link'),
  ],
};

/** The axes the kit draws from manifest `design.house` (their option ids are its values): seed axis → the manifest key. */
export const HOUSE_AXES: Readonly<Partial<Record<Axis, string>>> = { tabMore: 'tabMore', brandMark: 'brandMark', formActions: 'formActions', backLink: 'back', smallPrint: 'smallPrint' };
/** The axes added for the lookalike check's five parts: not drawn with STUDIO_VARIETY2=off (apps then keep the kit's own). */
export const VARIETY2_AXES: readonly Axis[] = ['tabMore', 'brandMark', 'formActions', 'backLink', 'smallPrint', 'invite'];
const variety2Off = () => process.env.STUDIO_VARIETY2 === 'off';

/** The order a seed is drawn in: an axis is checked for clashes against the ones drawn before it. */
export const DRAW_ORDER: readonly Axis[] = ['character', 'colour', 'hue', 'type', 'shape', 'density', 'emphasis', 'depth', 'navigation', 'accountFrame', 'signIn', 'header', 'account', 'footer', 'home', 'rhythm', 'workHome', 'dashboard', 'list', 'record', 'form', 'pageHeader', 'chat', 'board', 'plan', 'inbox', 'files', 'calendar', 'map', 'schedule', 'chart', 'thread', 'tabs', 'card', 'gallery', 'tabMore', 'brandMark', 'formActions', 'backLink', 'smallPrint', 'invite'];

/** How each axis is named in prompts and on the Spec page. */
export const AXIS_LABEL: Record<Axis, string> = {
  character: 'Character', navigation: 'Frame (staff areas)', accountFrame: 'Frame (customer area)', workHome: 'First screen after sign-in', colour: 'Colour', hue: 'Hue', type: 'Type', shape: 'Shape', density: 'Density',
  signIn: 'Sign-in', header: 'Header', footer: 'Footer', account: 'Account control', home: 'Home page', rhythm: 'Section rhythm',
  dashboard: 'Dashboard', list: 'Lists', record: 'Records', form: 'Forms', pageHeader: 'Page headings',
  chat: 'Conversations', board: 'Boards', plan: 'Plans (gantt)', inbox: 'Notifications', files: 'Files',
  emphasis: 'Emphasis', depth: 'Depth', calendar: 'Calendars', map: 'Maps',
  schedule: 'Schedules', chart: 'Charts', thread: 'Message threads', tabs: 'Tabs', card: 'Cards', gallery: 'Photo galleries',
  tabMore: 'Tab bar\'s last tab', brandMark: 'Brand mark', formActions: 'Form buttons', backLink: 'Way back', smallPrint: 'Small print', invite: 'Invitation to register',
};

/** Does the generator have what this option asks for? Literal props are checked against their listed values. */
function needMet(n: Need): boolean {
  const spec = KIT[n.el];
  if (!spec) return false;
  if (n.variant && !spec.variants.includes(n.variant)) return false;
  for (const [k, v] of Object.entries(n.props ?? {})) {
    const p = spec.props[k];
    if (!p) return false;
    if (p.kind.k === 'lit' && p.kind.values && !p.kind.values.includes(v)) return false;
    if (p.kind.k === 'lit' && p.kind.type === 'boolean' && v !== 'true' && v !== 'false') return false;
  }
  return true;
}

/**
 * The options a draw chooses from: with the chrome blocks in the generator, only those whose element settings
 * exist, so a seed never asks for something the generator lacks. Without them, all (nothing names a prop then).
 */
export const AXES: Readonly<Record<Axis, readonly Option[]>> = Object.freeze(
  Object.fromEntries(
    (Object.entries(ALL) as [Axis, readonly Option[]][]).map(([axis, xs]) => [axis, Object.freeze(PARTS ? xs.filter((x) => (x.needs ?? []).every(needMet)) : [...xs])]),
  ) as Record<Axis, readonly Option[]>,
);

/** An option by its id — from every option ever defined, so an id in an old look.json still resolves. */
export function optionOf(axis: Axis, id: string | undefined): Option | undefined {
  return id ? ALL[axis]?.find((x) => x.id === id) : undefined;
}

/** The accountMenu settings (variant, face, panel, signedOut; and placement) an account option maps to. */
export function accountProps(id: string): Record<string, string> | undefined {
  const p = optionOf('account', id)?.props;
  return p ? { ...p } : undefined;
}

/** Ids for a seed's texts (a v1 look.json carries texts only); an id passed instead of a text is kept. */
export function seedIdsOf(seed: Partial<Record<string, string>> | null | undefined): SeedIds {
  const out: SeedIds = {};
  for (const axis of Object.keys(ALL) as Axis[]) {
    const v = seed?.[axis];
    if (typeof v !== 'string') continue;
    const hit = ALL[axis].find((x) => x.text === v) ?? ALL[axis].find((x) => x.id === v);
    if (hit) out[axis] = hit.id;
    else if (axis === 'navigation' && LEGACY_NAVIGATION[v]) out[axis] = LEGACY_NAVIGATION[v];
  }
  return out;
}

/** Words a person uses for an app's shape, and the frame each means (the first that matches wins). */
const FRAME_WORDS: readonly [RegExp, string][] = [
  [/\b(bottom tabs?|tabs? (along|at|across) the bottom|tab ?bar|bottom (nav|navigation|bar|menu))\b/i, 'tabbar'],
  [/\b(single column|one column|notebook)\b/i, 'column'],
  [/\b(dock)\b/i, 'dock'],
  [/\b(tiles? (of|for) (the )?sections|launcher|home screen of (icons|sections))\b/i, 'launcher'],
  [/\b(section tabs|tabs (along|across) the top)\b/i, 'tabs'],
  [/\b(side ?bar|side menu|menu down the (left|side))\b/i, 'sidebar'],
];

type FrameBrief = { roles: { key: string; description?: string; staff?: boolean }[]; screens: { roles: string[]; purpose?: string; title?: string }[]; components?: { ask: string; roles?: string[] }[]; design?: { direction?: string } };

/**
 * The frames the person asked for in their own words (a driver's "bottom tabs", a journal "in one calm column"): what
 * they said about a staff role's pages pins the staff areas' frame, about a customer's the customer area's; words about
 * the whole look pin both. The draw keeps them, so a stated wish is never drawn over.
 */
export function askedFrames(b: FrameBrief): SeedIds {
  const frameOf = (text: string) => FRAME_WORDS.find(([re]) => re.test(text))?.[1];
  const out: SeedIds = {};
  for (const r of b.roles) {
    const text = [r.description ?? '', ...b.screens.filter((x) => x.roles.includes(r.key)).map((x) => `${x.title ?? ''} ${x.purpose ?? ''}`), ...(b.components ?? []).filter((c) => c.roles?.includes(r.key)).map((c) => c.ask)].join(' ');
    const f = frameOf(text);
    if (!f) continue;
    const axis = r.staff === false ? 'accountFrame' : 'navigation';
    if (!out[axis] && ALL[axis].some((o) => o.id === f)) out[axis] = f;
  }
  const whole = frameOf(b.design?.direction ?? '');
  if (whole) {
    if (!out.navigation && ALL.navigation.some((o) => o.id === whole)) out.navigation = whole;
    if (!out.accountFrame && ALL.accountFrame.some((o) => o.id === whole)) out.accountFrame = whole;
  }
  return out;
}

/* ---------- fit: the kinds of business a Brief is ---------- */

/** What `traitsOf` reads of a Brief (by shape, so a Brief, a fixture or a test brief can be passed). */
export type FitBrief = {
  /** The person's own words for the look (`fromPerson`), read for its tone: a bright, cheerful app never draws a dark canvas, a dark one never pastels. */
  design?: { direction?: string; fromPerson?: boolean; darkMode?: boolean };
  app?: { oneLiner?: string; audience?: string };
  context?: { industry?: string; scale?: string };
  roles?: { label?: string; description?: string }[];
  records?: { label?: string; description?: string }[];
  screens?: { title?: string; purpose?: string }[];
  components?: { ask?: string }[];
};

/** The words that say each kind of business, on whole words (a "workshop" is not a shop, a "personal trainer" no personal tool). */
const TRAIT_WORDS: Record<Trait, RegExp> = {
  field: /\b(?:drivers?|couriers?|riders?|dispatch(?:ers?|ing)?|routes?|rounds|vans?|trucks?|lorr(?:y|ies)|fleets?|technicians?|(?:field|service|site|maintenance|repair) engineers?|installers?|fitters?|surveyors?|inspectors?|cleaners?|cleaning (?:crews?|teams?|services?)|gardeners?|landscap\w+|plumbers?|electricians?|carers?|home (?:care|visits?)|site visits?|on[- ]site|in the field|field (?:work|service|staff|teams?|workers?)|crews?|walkers?|dog[- ]walk\w*|removals?|pest control|mobile (?:teams?|staff|workers?)|on the (?:road|go))\b/gi,
  desk: /\b(?:invoic\w+|accounts (?:payable|receivable)|accounting|accountan\w+|bookkeep\w+|ledgers?|payroll|expenses?|reimburse\w+|purchase (?:orders?|requests?|approvals?)|procurement|spend approvals?|budgets?|audit\w*|compliance|tax(?:es)?|vat|banks?|banking|financ\w+|reconcil\w+|underwrit\w+|mortgages?|insurance|insurers?|claims (?:handling|processing)|treasury|back[- ]office|stock control|warehouses?|wholesale|contracts?|case files?|legal matters?)\b/gi,
  market: /\b(?:marketplaces?|e-?commerce|online (?:shop|store|ordering|sales)|web ?shops?|shopfronts?|storefronts?|shoppers?|catalog(?:ue)?s?|listings?|sellers?|vendors?|buyers?|retail(?:ers?)?|rentals?|for (?:sale|rent|hire)|products?|merchandise|auctions?|classifieds|lettings?)\b/gi,
  booking: /\b(?:class(?:es)?|timetables?|bookings?|booked|book (?:a|an|in|online|their|your|slots?|sessions?|classes?|appointments?|lessons?|time)|appointments?|sessions?|lessons?|reservations?|time ?slots?|slots?|gyms?|fitness|yoga|pilates|dance|clinics?|salons?|barbers?|spas?|physio\w*|therap(?:y|ies|ists?)|dentists?|dental|vets?|veterinary|groom(?:ing|ers?)|tutor\w*|courses?|workshops?|coaching|coaches|treatments?|check[- ]ins?|instructors?|trainers?|patients?)\b/gi,
  community: /\b(?:communit(?:y|ies)|clubs?|forums?|posts?|social|volunteers?|portfolios?|galler(?:y|ies)|artists?|creative|newsletters?|fans?|alumni|congregations?|parish(?:ioners)?|guilds?|collectives?|meetups?|swap(?:s|ping)?|sharing|leagues?)\b/gi,
  bright: /\b(?:bright(?:ly)?|colou?rful|cheerful|sunny|pastels?|playful|vibrant|light and airy|airy|joyful|happy|fun)\b/gi,
  dark: /\b(?:dark|black|charcoal|night|moody|noir|neon on black)\b/gi,
  personal: /\b(?:personal (?:tool|app|use|finance|budget|tracker|journal|log|organi[sz]er|assistant|collection)|for myself|just (?:me|us)|my own|one person|solo|households?|journal(?:s|ing)?|diar(?:y|ies)|habits?|hobb(?:y|ies)|reading lists?|recipes?|wardrobe|home inventory|self[- ]?care)\b/gi,
};

/**
 * The kinds of business a Brief is (`TRAITS`), strongest first: a kind counts once the Brief says it twice, a mention in the industry,
 * the one-liner, the audience or the scale counting double (its roles, records, screens and asks once each). None: no kind is clear.
 */
export function traitsOf(b: FitBrief): Trait[] {
  const strong = [b.context?.industry, b.app?.oneLiner, b.app?.audience, b.context?.scale].filter(Boolean).join('\n');
  const rest = [
    ...(b.roles ?? []).flatMap((r) => [r.label, r.description]),
    ...(b.records ?? []).flatMap((r) => [r.label, r.description]),
    ...(b.screens ?? []).flatMap((s) => [s.title, s.purpose]),
    ...(b.components ?? []).map((c) => c.ask),
  ].filter(Boolean).join('\n');
  const hits = (re: RegExp, t: string) => t.match(re)?.length ?? 0;
  // the look's tone, in the person's own words only, first: what they said of the look outweighs any kind of business
  const said = b.design?.fromPerson ? b.design.direction ?? '' : '';
  const bright = hits(TRAIT_WORDS.bright, said), dark = hits(TRAIT_WORDS.dark, said);
  const tone: Trait[] = bright && !dark ? ['bright'] : dark && !bright ? ['dark'] : [];
  return [...tone, ...KINDS.map((t) => ({ t, score: 2 * hits(TRAIT_WORDS[t], strong) + hits(TRAIT_WORDS[t], rest) }))
    .filter((x) => x.score >= 2)
    .sort((x, y) => y.score - x.score || KINDS.indexOf(x.t) - KINDS.indexOf(y.t))
    .map((x) => x.t)];
}

/** Does an option suit a business of these kinds? An option with no fit tag suits any. */
export function fitsKinds(x: Option, traits: readonly Trait[]): boolean {
  const f = x.fit;
  if (!f) return true;
  if (f.for && !f.for.some((t) => traits.includes(t))) return false;
  return !f.not?.some((t) => traits.includes(t));
}

/**
 * The options of an axis that suit a business of these kinds (strongest first), the rest dropped before the draw. When the kinds
 * pull apart and nothing suits them all (field work with a back office), the weakest kind gives way, then the next; an axis
 * that nothing suits falls back to all its options.
 */
export function fitting(options: readonly Option[], traits: readonly Trait[]): readonly Option[] {
  for (let n = traits.length; n >= 0; n--) {
    const kept = options.filter((x) => fitsKinds(x, traits.slice(0, n)));
    if (kept.length) return kept;
  }
  return options;
}

/** The navigation options before frames (their ids and texts), as the frame each one drew. */
const LEGACY_NAVIGATION: Record<string, string> = {
  'side-console': 'sidebar',
  'own-header': 'topbar',
  storefront: 'topbar',
  'section-tabs': 'tabs',
  'icon-rail': 'rail',
  'a console with a grouped side menu for staff, and a top header for everyone else': 'sidebar',
  'a top header written as your own chrome view (FORMAT §4.1 "Chrome"), with section links in it': 'topbar',
  'a storefront-style header with a category bar for public pages, a console for staff': 'topbar',
  'a top header with a second row of section tabs (your own chrome view)': 'tabs',
};

/* ---------- colour: the LCh hue bands ---------- */

export type Lab = [number, number, number];

/** sRGB hex → CIELAB (D65); null when it isn't a 6-digit hex. */
export function hexLab(hex: unknown): Lab | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex ?? '').trim());
  if (!m) return null;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255).map((c) => (c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92));
  const [x, y, z] = [(r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047, r * 0.2126 + g * 0.7152 + b * 0.0722, (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883];
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

/** Lab → LCh: lightness, chroma and hue angle in degrees (0–360). */
export function lchOf(lab: Lab): { l: number; c: number; h: number } {
  return { l: lab[0], c: Math.hypot(lab[1], lab[2]), h: ((Math.atan2(lab[2], lab[1]) * 180) / Math.PI + 360) % 360 };
}

/** The hue families the `hue` axis names, as CIELAB LCh hue angles (`from` inclusive; magenta wraps through 0°). */
export const HUE_BANDS: readonly { id: string; from: number; to: number }[] = [
  { id: 'red', from: 20, to: 50 },
  { id: 'orange', from: 50, to: 75 },
  { id: 'amber', from: 75, to: 100 },
  { id: 'olive', from: 100, to: 130 },
  { id: 'green', from: 130, to: 165 },
  { id: 'teal', from: 165, to: 200 },
  { id: 'cyan', from: 200, to: 245 },
  { id: 'blue', from: 245, to: 295 },
  { id: 'violet', from: 295, to: 320 },
  { id: 'magenta', from: 320, to: 20 },
];
/** Below this LCh chroma a colour has no hue to speak of. */
export const NEUTRAL_CHROMA = 18;

const inBand = (h: number, b: { from: number; to: number }) => (b.from <= b.to ? h >= b.from && h < b.to : h >= b.from || h < b.to);

/** The band a hue angle falls in. */
export function bandOfHue(h: number): string {
  return HUE_BANDS.find((b) => inBand(h, b))!.id;
}

/** The hue band of a colour, 'neutral' below chroma 18, '' when it isn't a 6-digit hex. */
export function hueBand(hex: string): string | 'neutral' {
  const lab = hexLab(hex);
  if (!lab) return '';
  const { c, h } = lchOf(lab);
  return c < NEUTRAL_CHROMA ? 'neutral' : bandOfHue(h);
}

/** How many degrees a hue angle lies outside a band (0 inside it). */
export function degreesOutside(h: number, bandId: string): number {
  const b = HUE_BANDS.find((x) => x.id === bandId);
  if (!b || inBand(h, b)) return 0;
  const gap = (x: number, y: number) => Math.min(Math.abs(x - y), 360 - Math.abs(x - y));
  return Math.min(gap(h, b.from), gap(h, b.to));
}

/* ---------- colour: the canvas ---------- */

/** How a page's ground reads: white (no hue), cream (a warm paper, ivory or sand), cool (a blue-grey white), tinted (a pale wash of another hue, or a strong one), a mid-tone, dark. */
export const CANVASES = ['white', 'cream', 'cool', 'tinted', 'mid', 'dark'] as const;
export type Canvas = (typeof CANVASES)[number];

/** The canvas a background colour makes; '' when it isn't a 6-digit hex. */
export function canvasTemperature(hex: unknown): Canvas | '' {
  const lab = hexLab(hex);
  if (!lab) return '';
  const { l, c, h } = lchOf(lab);
  if (l < 35) return 'dark';
  if (l < 80) return 'mid';
  if (c < 3) return 'white';
  if (h >= 40 && h < 115) return c < 20 ? 'cream' : 'tinted';
  if (h >= 180 && h < 300) return c < 12 ? 'cool' : 'tinted';
  return 'tinted';
}

/** The canvases each colour strategy makes (a strategy not listed, duotone: any). Earthy naturals land on sand and stone. */
export const COLOUR_CANVAS: Readonly<Partial<Record<string, readonly Canvas[]>>> = {
  'mono-accent': ['white', 'cool', 'dark'],
  duotone: [],
  earthy: ['cream'],
  'bw-neon': ['white', 'dark'],
  pastels: ['white', 'tinted', 'cool'],
  'jewel-dark': ['dark'],
  'warm-neutral': ['cream'],
  'cool-slate': ['cool', 'white', 'mid', 'dark'],
  'tinted-canvas': ['tinted', 'cool', 'cream'],
  'deep-canvas': ['dark', 'mid'],
};

/** How many of the newest apps' canvases are weighed, and how many of them make a habit. */
export const CANVAS_WINDOW = 4;
export const CANVAS_HABIT = 2;

/** The canvases the newest apps lean on (newest first): any two or more of the newest four have. */
export function habitCanvases(recent: readonly string[]): Set<string> {
  const count = new Map<string, number>();
  for (const c of recent.slice(0, CANVAS_WINDOW)) if (c) count.set(c, (count.get(c) ?? 0) + 1);
  return new Set([...count].filter(([, n]) => n >= CANVAS_HABIT).map(([c]) => c));
}

/* ---------- history and the no-repeat draw ---------- */

/**
 * Every Studio app's drawn seed, newest first: specs/<slug>/look.json, dated by its `drawnAt` (ISO), else the
 * file's mtime (ties: by slug). Ids come from `seedIds`, else from the v1 seed's texts.
 * `exclude`: leave this app out (its own last draw). `includeSelf`: this app's last draw counts as the newest,
 * whatever its date (another look for the same app moves away from the one it had).
 */
export function seedHistory(root: string, opts: { includeSelf?: string; exclude?: string } = {}): SeedHistory {
  const dir = path.join(root, 'specs');
  if (!existsSync(dir)) return [];
  const out: SeedHistory = [];
  for (const slug of readdirSync(dir)) {
    const file = path.join(dir, slug, 'look.json');
    if ((slug === opts.exclude && slug !== opts.includeSelf) || (slug !== opts.includeSelf && hiddenFromHistory(slug, () => entryTime(file)))) continue;
    if (!existsSync(file)) continue;
    let look: { drawnAt?: string; seedIds?: SeedIds; seed?: Record<string, string>; owner?: string } | null = null;
    try { look = JSON.parse(readFileSync(file, 'utf8')); } catch { continue; }
    const ids = look?.seedIds && typeof look.seedIds === 'object' ? { ...seedIdsOf(look.seed), ...look.seedIds } : seedIdsOf(look?.seed);
    if (ids.navigation && LEGACY_NAVIGATION[ids.navigation]) ids.navigation = LEGACY_NAVIGATION[ids.navigation];
    if (!Object.keys(ids).length) continue;
    const at = Date.parse(look?.drawnAt ?? '');
    out.push({ slug, drawnAt: Number.isFinite(at) ? at : statSync(file).mtimeMs, ids, ...(look?.owner ? { owner: look.owner } : {}) });
  }
  out.sort((a, b) => b.drawnAt - a.drawnAt || a.slug.localeCompare(b.slug));
  out.splice(0, out.length, ...ownerFirst(out));
  if (opts.includeSelf) {
    const i = out.findIndex((h) => h.slug === opts.includeSelf);
    if (i > 0) out.unshift(...out.splice(i, 1));
  }
  return out;
}

/**
 * What "Try another look" draws against before Approve, when the app has no folder of its own yet: the look the Brief has counts as the app's newest draw (for
 * an app on disk, `seedHistory`'s `includeSelf` does the same), so the new draw moves away from it. The app's own entry, if the history has one, is replaced.
 */
export function historyWithLook(history: SeedHistory, slug: string, ids: SeedIds): SeedHistory {
  return [{ slug, drawnAt: Date.now(), ids }, ...history.filter((h) => h.slug !== slug)];
}

/** Pairs that make a muddle together: drawing one excludes the others. */
const CLASHES: readonly [Axis, string, Axis, readonly string[]][] = [
  ['character', 'dark-tech', 'colour', ['pastels', 'earthy', 'warm-neutral']],
  ['character', 'luxury', 'colour', ['bw-neon']],
  ['colour', 'pastels', 'character', ['bold', 'dark-tech']],
  ['colour', 'earthy', 'hue', ['blue', 'violet', 'cyan', 'magenta']],
  ['header', 'transparent', 'home', ['index', 'rail']],
];

/** Does `axis` = `id` clash with anything already chosen? */
function clashes(chosen: SeedIds, axis: Axis, id: string): boolean {
  return CLASHES.some(([a, x, b, ys]) => (a === axis && x === id && ys.includes(chosen[b] ?? '')) || (b === axis && ys.includes(id) && chosen[a] === x));
}

/** The axes that choose a complex element's layout: each has only a few, so an app takes one the last apps didn't. */
export const ELEMENT_AXES: readonly Axis[] = ['chat', 'board', 'plan', 'inbox', 'files', 'calendar', 'map', 'schedule', 'chart', 'thread', 'tabs', 'card', 'gallery'];

/**
 * The draws that may not repeat an option: the last min(6, options − 2) apps (shape and density: the last one; a
 * complex element's layout: every other option goes before one comes back, so apps made one after another never
 * show the same chat, board, plan, inbox or files).
 */
export function windowOf(axis: Axis, options = AXES[axis].length): number {
  if (axis === 'shape' || axis === 'density' || axis === 'emphasis') return 1;
  if (ELEMENT_AXES.includes(axis)) return Math.max(1, options - 1);
  return Math.max(1, Math.min(6, options - 2));
}

/**
 * The ids the newest draws that had this axis used. The window is sized from the options that fit this business
 * (`options`): sized from all of them, a business that fits four of ten never had a fresh one left, and its draws fell
 * into a fixed rotation of the oldest.
 */
function recentIds(history: SeedHistory, axis: Axis, options?: number): Set<string> {
  return new Set(history.filter((h) => h.ids[axis]).slice(0, windowOf(axis, options)).map((h) => h.ids[axis]!));
}

type Draw = DrawnSeed & { fallback: Axis[]; narrowed: Axis[] };
/** What the newest apps already have: their measured signal hue bands, and their canvases (`canvasTemperature`), newest first. */
export type Taken = { hueBands?: string[]; canvases?: string[] };

function drawCore(history: SeedHistory, taken: Taken, keep: Partial<Record<Axis, string>>, rand: (n: number) => number, traits?: readonly Trait[]): Draw {
  const ids: SeedIds = {};
  const texts: Partial<Record<Axis, string>> = {};
  const fallback: Axis[] = [];
  const narrowed: Axis[] = [];
  // pinned axes first, so every drawn axis is checked against them (and a pinned option is never dropped for its fit)
  for (const [axis, v] of Object.entries(keep) as [Axis, string | undefined][]) {
    if (!v || !ALL[axis]) continue;
    const hit = optionOf(axis, v) ?? ALL[axis].find((x) => x.text === v);
    if (hit) { ids[axis] = hit.id; texts[axis] = hit.text; } else texts[axis] = v; // a text no option has: kept as it is
  }
  const habit = habitCanvases(taken.canvases ?? []);
  for (const axis of DRAW_ORDER) {
    if (texts[axis] !== undefined) continue;
    if (variety2Off() && VARIETY2_AXES.includes(axis)) continue;
    const options = AXES[axis];
    // fit before novelty: what doesn't suit this kind of business is dropped first (no Brief given: every option stays)
    const fitted = traits ? fitting(options, traits) : options;
    if (fitted.length < options.length) narrowed.push(axis);
    const recent = recentIds(history, axis, fitted.length);
    if (axis === 'hue') for (const b of taken.hueBands ?? []) recent.add(b);
    // a colour strategy whose every canvas the newest apps keep repeating (cream after cream) rests like a recent pick
    if (axis === 'colour') for (const x of options) { const c = COLOUR_CANVAS[x.id]; if (c?.length && c.every((t) => habit.has(t))) recent.add(x.id); }
    const fits = fitted.filter((x) => !clashes(ids, axis, x.id));
    const pool = fits.filter((x) => !recent.has(x.id));
    let pick: Option;
    if (pool.length) pick = pool[rand(pool.length)];
    else {
      // nothing fresh: the fitting, clash-free option drawn least recently (never beats any)
      fallback.push(axis);
      const clashFree = options.filter((x) => !clashes(ids, axis, x.id));
      const from = fits.length ? fits : clashFree.length ? clashFree : options;
      const age = (x: Option) => { const i = history.findIndex((h) => h.ids[axis] === x.id); return i < 0 ? Infinity : i; };
      const oldest = Math.max(...from.map(age));
      const ties = from.filter((x) => age(x) === oldest);
      pick = ties[rand(ties.length)];
    }
    ids[axis] = pick.id;
    texts[axis] = pick.text;
  }
  return { seed: texts as DesignSeed, ids, fallback, narrowed };
}

const cryptoRand = (n: number) => randomInt(n);

/**
 * A fresh seed: each axis avoids the options the most recent apps drew (`history`, newest first — see
 * `seedHistory`), the hue also the bands in `taken.hueBands` (recent apps' measured signal colours), the colour a
 * strategy that only makes the canvas the newest apps keep repeating (`taken.canvases`), and no option clashes with one
 * drawn before it. `keep` pins axes (ids, or texts from an old seed). `rand(n)` → 0…n−1. `traits`: the kinds of business
 * the Brief is (`traitsOf`): the options that don't suit them are dropped before the draw (none given: none dropped).
 */
export function drawSeed(history: SeedHistory = [], taken: Taken = {}, keep: Partial<Record<Axis, string>> = {}, rand: (n: number) => number = cryptoRand, traits?: readonly Trait[]): DrawnSeed {
  const { seed, ids } = drawCore(history, taken, keep, rand, traits);
  return { seed, ids };
}

/** The axes that decide how an app is built (its frames and page shapes), weighed when whole draws are compared. */
export const STRUCTURE_AXES: readonly Axis[] = ['navigation', 'workHome', 'dashboard', 'list', 'record', 'form', 'pageHeader', 'signIn', 'header', 'footer', 'account', 'accountFrame', 'schedule', 'calendar', 'board', 'chat', 'tabs', 'card', 'tabMore', 'brandMark', 'formActions', 'backLink', 'smallPrint', 'invite'];
/** How many of these axes two draws share (only axes both have). */
export function sharedStructure(a: SeedIds, b: SeedIds): number {
  return STRUCTURE_AXES.filter((x) => a[x] && a[x] === b[x]).length;
}
/**
 * The draw least like the apps before it, taken as a whole: `tries` draws (each already avoiding recent options one axis
 * at a time), kept is the one whose closest earlier app (the owner's own first, `ownerFirst`) shares the fewest
 * structural axes; between equals, the fewest shared over all of them. One axis at a time can still put back an earlier
 * app's whole combination; this keeps the combination new too.
 */
export function drawFarthest(history: SeedHistory = [], taken: Taken = {}, keep: Partial<Record<Axis, string>> = {}, traits?: readonly Trait[], tries = 24, rand: (n: number) => number = cryptoRand, against = 12): DrawnSeed & { closest: number } {
  const near = history.slice(0, against);
  let best: (DrawnSeed & { closest: number; total: number }) | undefined;
  for (let i = 0; i < Math.max(1, tries); i++) {
    const d = drawSeed(history, taken, keep, rand, traits);
    const shared = near.map((h) => sharedStructure(d.ids, h.ids));
    const closest = shared.length ? Math.max(...shared) : 0;
    const total = shared.reduce((n, x) => n + x, 0);
    if (!best || closest < best.closest || (closest === best.closest && total < best.total)) best = { ...d, closest, total };
  }
  return { seed: best!.seed, ids: best!.ids, closest: best!.closest };
}

/** A fresh seed with no history (v1 callers). */
export function drawDesignSeed(): DesignSeed {
  return drawSeed().seed;
}

/** An old (v1) look.json seed with the axes it lacks drawn now; its own texts are kept exactly. */
export function completeSeed(seed: Partial<Record<string, string>>, history: SeedHistory = [], taken: Taken = {}): DrawnSeed {
  const keep: Partial<Record<Axis, string>> = {};
  for (const axis of Object.keys(ALL) as Axis[]) if (typeof seed[axis] === 'string') keep[axis] = seed[axis];
  return drawSeed(history, taken, keep);
}

/* ---------- the seed in words ---------- */

/** The option a seed's text is (by text, or by id), when it is one. */
function optionFor(axis: Axis, text: string | undefined): Option | undefined {
  return text ? ALL[axis].find((x) => x.text === text) ?? optionOf(axis, text) : undefined;
}
const short = (x: string) => x.split(/ — |: |, /)[0];

/** One line for the Build page ("editorial · duotone/teal · display serif + sans · hairline header · statement home · split screen sign-in"). */
export function seedSummary(s: Partial<Record<string, string>>): string {
  const label = (axis: Axis) => { const t = s[axis]; return t ? optionFor(axis, t)?.label ?? short(t) : ''; };
  const colour = [label('colour'), label('hue')].filter(Boolean).join('/');
  return [
    label('character'),
    colour,
    label('type'),
    label('header') && `${label('header')} header`,
    label('home') && `${label('home')} home`,
    label('signIn') && `${label('signIn')} sign-in`,
  ].filter(Boolean).join(' · ');
}

/** The element settings an option maps to, for the prompt (only when the generator has the blocks). */
function settings(axis: Axis, text: string): string {
  if (!PARTS) return '';
  const opt = optionFor(axis, text);
  if (!opt) return '';
  if (axis === 'account' && opt.props) {
    const p = opt.props;
    const bits = [p.variant && `variant ${p.variant}`, p.face && `face ${p.face}`, p.panel && `panel ${p.panel}`, p.signedOut && `signed out ${p.signedOut}`].filter(Boolean);
    return ` — accountMenu: ${bits.join(' · ')}${p.placement === 'mobileNav' ? ' (placed inside the mobileNav, not in the bar)' : ''}`;
  }
  if (opt.needs?.length) {
    return ` — ${opt.needs.map((n) => `${n.el}: ${[n.variant && `variant ${n.variant}`, ...Object.entries(n.props ?? {}).map(([k, v]) => `${k} ${v}`)].filter(Boolean).join(' · ')}`).join('; ')}`;
  }
  return '';
}

/** What the person themselves gave for the look: their words (when they described it), whether they named colours (the palette) and fonts (the typefaces). */
export type Person = { words: string; colours: boolean; fonts: boolean };

/** What `design` of a brief says the person gave; no design: nothing. */
export function personOf(design?: { direction?: string; fromPerson?: boolean; palette?: { canvas?: string; ink?: string; accent?: string }; typeface?: { heading?: string; body?: string } }): Person {
  const has = (...v: (string | undefined)[]) => v.some((x) => !!x?.trim());
  return {
    words: design?.fromPerson ? design.direction?.trim() ?? '' : '',
    colours: has(design?.palette?.canvas, design?.palette?.ink, design?.palette?.accent),
    fonts: has(design?.typeface?.heading, design?.typeface?.body),
  };
}

/**
 * The drawn axes the person's own details displace: the colour strategy and signal hue when they named colours, the type when they named fonts.
 * Their words alone (a mood, a header or footer remark) displace none: the whole seed stands, and the words lead where they speak.
 */
export const displaced = (p: Person): Axis[] => [...(p.colours ? (['colour', 'hue'] as const) : []), ...(p.fonts ? (['type'] as const) : [])];

/**
 * The direction as the Builder reads it, inside the build prompt (a seed without the v2 axes prints what it has). What the person gave leads:
 * the colours and fonts they named are taken exactly and the draw's colour, hue and type are not offered against them (a drawn "cobalt" printed
 * beside "cream and wheat" is what the look agent followed, in the real run). Their words alone leave the whole seed in, as what the words do not
 * settle: a mood or a remark about the header does not say what colours, type, character or shape the app has.
 */
export function seedPrompt(s: Partial<Record<string, string>>, person: Person, site: 'none' | 'pages' | 'site' = 'site'): string {
  const gone = new Set<Axis>(displaced(person));
  const gave = !!person.words || person.colours || person.fonts;
  const named = [person.colours && 'the colours (design.palette), so no colour strategy or hue is offered', person.fonts && 'the fonts (design.typeface), so no type is offered'].filter(Boolean).join(' and ');
  const lead = gave
    ? `The person described the look they want${person.words ? `: "${person.words}"` : ''}.${named ? ` They named ${named}: take exactly what they named.` : ''} Their words lead on the look itself wherever they speak — mood, character, colours, fonts, corners, density, the header, the footer, the account control, the home page — and the seed below fills only what they left open: decide what neither says yourself, from this business.`
    : 'Nobody described a look: design one yourself, from this business and the seed below. The brief\'s design.density/corners/darkMode are defaults, not wishes.';
  const line = (axis: Axis, title: string, extra = '') => (s[axis] && !gone.has(axis) ? `- ${title}: ${s[axis]}${extra}${settings(axis, s[axis]!)}` : '');
  const shape = [s.shape, s.density && `density: ${s.density}`, s.depth && `depth: ${s.depth}`, s.emphasis && `emphasis: ${s.emphasis}`].filter(Boolean).join('; ');
  const own = [!person.colours && 'the actual colours', !person.fonts && 'fonts', 'spacing', 'arrangement and imagery'].filter(Boolean).join(', ');
  const never = [!person.colours && 'palette', !person.fonts && 'font pair', 'frame', 'header', 'footer', 'account control'].filter(Boolean).join(', ') + ' or';
  return [
    '## Design direction (drawn for this build)',
    lead,
    line('character', 'Character', person.colours ? ' (feel and structure only: the colours are the person’s)' : ''),
    line('navigation', 'Frame of the staff areas', ' — their chrome sets "frame" to it'),
    line('accountFrame', 'Frame of the customer area (if the app has one)', ' — its chrome sets "frame" to it'),
    line('workHome', 'First screen after sign-in (each role\'s home, built for its main job)'),
    line('colour', 'Colour strategy'),
    line('hue', 'Signal hue family', ' (the brand’s signal colour — primary or accent — sits in this family)'),
    line('type', 'Type'),
    shape && `- Shape: ${shape}`,
    site !== 'none' ? line('header', 'Header (public pages)') : '',
    line('account', 'Account control'),
    site !== 'none' ? line('footer', 'Footer of the public pages', s.footer ? ' (signed-in areas: a one-line status strip or no footer)' : '') : '',
    site === 'site' ? line('home', 'Home page opening (the public website)') : '',
    site === 'site' ? line('rhythm', 'Section rhythm') : '',
    line('signIn', site === 'none' ? 'Sign-in page (the app opens on it, at "/")' : 'Sign-in page'),
    line('dashboard', 'Reports pages (for people who watch numbers)'),
    line('list', 'Lists'),
    line('record', 'Record pages'),
    line('form', 'Forms'),
    line('pageHeader', 'Page headings', ' — every page\'s heading, set once as the design.elements.pageHeader preset'),
    // only when the app has them: the writer presets each one's variant in design.elements
    line('chat', 'Conversations (if the app has chat)'),
    line('board', 'Boards (if work moves through states)'),
    line('plan', 'Plans with dates (if records have a start and an end)'),
    line('inbox', 'Notifications page'),
    line('files', 'Files on records (if records take files)'),
    line('calendar', 'Calendars (if records have dates)'),
    line('map', 'Maps (if records have a place)'),
    line('schedule', 'Schedules (if people are booked by the hour)'),
    line('chart', 'Charts'),
    line('thread', 'Message threads'),
    line('tabs', 'Tabs'),
    line('card', 'Cards'),
    line('gallery', 'Photo galleries (if records have photos)'),
    `Interpret it for this business: choose ${own} yourself. Never reuse a ${never} home composition from another app — this app must not look like any other app Studio has made, inside as much as outside.`,
  ].filter(Boolean).join('\n');
}

/* ---------- the self-check ---------- */

/** A small seeded PRNG (mulberry32), for repeatable simulations. */
function prng(seed: number): (n: number) => number {
  let a = seed >>> 0;
  return (n: number) => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
  };
}

function simulate(count: number, seed: number): { draws: Draw[]; failures: string[] } {
  const rand = prng(seed);
  const history: SeedHistory = [];
  const draws: Draw[] = [];
  const failures: string[] = [];
  for (let i = 0; i < count; i++) {
    const d = drawCore(history, {}, {}, rand);
    for (const axis of DRAW_ORDER) {
      const id = d.ids[axis];
      if (!id) { failures.push(`#${i} ${axis}: nothing drawn`); continue; }
      if (!AXES[axis].some((x) => x.id === id)) failures.push(`#${i} ${axis}: ${id} is not an active option`);
      if (d.seed[axis] !== optionOf(axis, id)?.text) failures.push(`#${i} ${axis}: the text is not ${id}'s`);
      if (recentIds(history, axis).has(id) && !d.fallback.includes(axis)) failures.push(`#${i} ${axis}: ${id} repeats inside its window of ${windowOf(axis)}`);
    }
    for (const [a, x, b, ys] of CLASHES) if (d.ids[a] === x && ys.includes(d.ids[b] ?? '')) failures.push(`#${i} clash: ${a} ${x} with ${b} ${d.ids[b]}`);
    draws.push(d);
    history.unshift({ slug: `sim${i}`, drawnAt: i, ids: d.ids });
  }
  return { draws, failures };
}

/** Sample businesses for the fit simulation, in a Brief's own fields, and the kinds `traitsOf` should find in them. */
const SAMPLES: { name: string; brief: FitBrief; kinds: Trait[] }[] = [
  { name: 'courier dispatch', kinds: ['field'], brief: { context: { industry: 'same-day bicycle courier service' }, app: { oneLiner: 'Dispatchers hand parcels to riders, who follow their route on a phone and mark each drop.' }, roles: [{ label: 'Dispatcher' }, { label: 'Rider', description: 'Rides the route and marks each drop' }], records: [{ label: 'Parcel' }, { label: 'Route' }] } },
  { name: 'purchase approvals', kinds: ['desk'], brief: { context: { industry: 'finance team of a mid-size company' }, app: { oneLiner: 'Staff raise purchase requests, managers approve them and finance matches each invoice.' }, roles: [{ label: 'Requester' }, { label: 'Approver' }, { label: 'Finance' }], records: [{ label: 'Purchase order' }, { label: 'Invoice' }, { label: 'Budget' }] } },
  { name: 'makers marketplace', kinds: ['market'], brief: { context: { industry: 'online marketplace for handmade goods' }, app: { oneLiner: 'Makers list their products; shoppers browse the catalogue and order.' }, roles: [{ label: 'Maker' }, { label: 'Shopper' }], records: [{ label: 'Listing' }, { label: 'Order' }] } },
  { name: 'fitness classes', kinds: ['booking'], brief: { context: { industry: 'boutique fitness studio' }, app: { oneLiner: 'Members book classes; instructors take the register at each session.' }, roles: [{ label: 'Member' }, { label: 'Instructor' }, { label: 'Front desk' }], records: [{ label: 'Class' }, { label: 'Booking' }] } },
  { name: 'pottery community', kinds: ['community'], brief: { context: { industry: 'community pottery club' }, app: { oneLiner: 'Members share their pieces in a gallery and post to the club feed.' }, roles: [{ label: 'Member' }, { label: 'Organiser' }], records: [{ label: 'Post' }, { label: 'Piece' }] } },
  { name: 'habit journal', kinds: ['personal'], brief: { context: { industry: 'a personal tool', scale: 'just me' }, app: { oneLiner: 'A journal of my habits and my reading list.' }, roles: [{ label: 'Me' }], records: [{ label: 'Entry' }, { label: 'Habit' }] } },
  { name: 'courier with invoicing', kinds: ['field', 'desk'], brief: { context: { industry: 'van courier service' }, app: { oneLiner: 'Drivers run their rounds; the office invoices each customer monthly.' }, roles: [{ label: 'Driver' }, { label: 'Accounts clerk' }], records: [{ label: 'Delivery' }, { label: 'Invoice' }] } },
  { name: 'no clear kind', kinds: [], brief: { context: { industry: 'membership organisation' }, app: { oneLiner: 'Keeps track of what the team needs.' }, roles: [{ label: 'Admin' }], records: [{ label: 'Item' }] } },
];
/** The axes the fit tags speak to. */
const FIT_AXES: readonly Axis[] = ['navigation', 'accountFrame', 'workHome', 'home', 'dashboard', 'list', 'record', 'pageHeader'];

/**
 * Fit before novelty, simulated: each sample business draws `count` seeds in a row (its own history) from one random stream,
 * without and with the fit filter, and the picks per option are counted. A misfit is a pick the filter would have dropped.
 */
function fitReport(count: number, seed: number): { lines: string[]; failures: string[] } {
  const lines: string[] = [];
  const failures: string[] = [];
  const run = (traits?: readonly Trait[]) => {
    const rand = prng(seed);
    const history: SeedHistory = [];
    const draws: Draw[] = [];
    for (let i = 0; i < count; i++) {
      const d = drawCore(history, {}, {}, rand, traits);
      draws.push(d);
      history.unshift({ slug: `fit${i}`, drawnAt: i, ids: d.ids });
    }
    return draws;
  };
  const spread = (draws: Draw[], axis: Axis) => {
    const n = new Map<string, number>();
    for (const d of draws) n.set(d.ids[axis]!, (n.get(d.ids[axis]!) ?? 0) + 1);
    return [...n].sort((x, y) => y[1] - x[1]);
  };
  let before = 0;
  let after = 0;
  for (const s of SAMPLES) {
    const traits = traitsOf(s.brief);
    if (traits.join() !== s.kinds.join()) failures.push(`traitsOf "${s.name}": [${traits.join(', ')}], expected [${s.kinds.join(', ')}]`);
    const without = run();
    const withFit = run(traits);
    lines.push(`${s.name} — ${traits.length ? traits.join(' + ') : 'no clear kind'}`);
    for (const axis of FIT_AXES) {
      const kept = new Set(fitting(AXES[axis], traits).map((x) => x.id));
      const misfits = (draws: Draw[]) => draws.filter((d) => !kept.has(d.ids[axis]!)).length;
      const m0 = misfits(without);
      const m1 = misfits(withFit);
      before += m0;
      after += m1;
      const row = (draws: Draw[]) => spread(draws, axis).map(([id, n]) => `${id}${kept.has(id) ? '' : '✗'} ${n}`).join(' · ');
      lines.push(`  ${axis.padEnd(12)} without ${String(m0).padStart(2)}/${count} misfit: ${row(without)}`);
      lines.push(`  ${''.padEnd(12)} with    ${String(m1).padStart(2)}/${count} misfit: ${row(withFit)}`);
      for (const [i, d] of withFit.entries()) if (!kept.has(d.ids[axis]!) && !d.fallback.includes(axis)) failures.push(`fit: ${s.name} #${i} drew ${axis} ${d.ids[axis]}, which doesn't suit [${traits.join(', ')}]`);
    }
  }
  lines.push(`misfit picks on the fit axes: ${before} without the filter → ${after} with it (✗: an option the filter drops for that business)`);

  // a pinned option is never dropped for its fit; kinds that pull apart give way, weakest first; an axis nothing suits keeps all
  const field = SAMPLES[0];
  const pinned = drawSeed([], {}, { navigation: 'sidebar', workHome: 'overview' }, prng(seed + 2), traitsOf(field.brief));
  if (pinned.ids.navigation !== 'sidebar' || pinned.ids.workHome !== 'overview') failures.push(`fit: a pinned option was dropped (${pinned.ids.navigation}, ${pinned.ids.workHome})`);
  const torn = fitting(AXES.navigation, ['field', 'desk']).map((x) => x.id);
  if (!torn.length || torn.some((id) => !fitsKinds(optionOf('navigation', id)!, ['field']))) failures.push(`fit: field + back office should give way to field for the frame, got ${torn.join(', ')}`);
  const nothing: Option[] = [o('a', 'a', 'a', only('market')), o('b', 'b', 'b', only('booking'))];
  if (fitting(nothing, ['field']).length !== nothing.length) failures.push('fit: an axis nothing suits should fall back to all its options');
  if (fitting(AXES.workHome, []).some((x) => x.id === 'map')) failures.push('fit: a map home was kept for a business with no field work');
  return { lines, failures };
}

if (import.meta.main) {
  const argv = process.argv.slice(2);
  const at = argv.indexOf('--simulate');
  const count = at > -1 ? Number(argv[at + 1]) || 40 : 0;
  const si = argv.indexOf('--seed');
  const seed = si > -1 ? Number(argv[si + 1]) || 1 : 20261103;
  if (!count) {
    const d = drawSeed(seedHistory(process.cwd()));
    console.log(seedSummary(d.seed));
    console.log(JSON.stringify(d.ids));
    console.log(`\n${seedPrompt(d.seed, personOf())}`);
    process.exit(0);
  }

  const { draws, failures } = simulate(count, seed);
  const cut = (x = '', n = 11) => (x.length > n ? `${x.slice(0, n - 1)}…` : x).padEnd(n);
  console.log(`PARTS ${PARTS ? 'on' : 'off'} · ${DRAW_ORDER.map((a) => `${a} ${AXES[a].length}/w${windowOf(a)}`).join(' · ')}\n`);
  console.log(`  # ${DRAW_ORDER.map((a) => cut(a)).join(' ')}`);
  draws.forEach((d, i) => console.log(`${String(i).padStart(3)} ${DRAW_ORDER.map((a) => cut(`${d.ids[a]}${d.fallback.includes(a) ? '*' : ''}`)).join(' ')}`));
  const fallbacks = draws.reduce((n, d) => n + d.fallback.length, 0);

  // deterministic: the same PRNG seed draws the same sequence
  const again = simulate(count, seed).draws;
  if (JSON.stringify(again.map((d) => d.ids)) !== JSON.stringify(draws.map((d) => d.ids))) failures.push('not deterministic: the same --seed drew a different sequence');

  // keep: pinned axes come back exactly (an id, and a v1 text), the rest still drawn
  const history: SeedHistory = draws.map((d, i) => ({ slug: `sim${i}`, drawnAt: i, ids: d.ids })).reverse();
  const navText = optionOf('navigation', 'tabs')!.text;
  const pin = { navigation: navText, header: AXES.header[0].id, account: AXES.account[AXES.account.length - 1].id };
  const kept = drawSeed(history, {}, pin, prng(seed + 1));
  if (kept.ids.navigation !== 'tabs' || kept.seed.navigation !== navText) failures.push(`keep: navigation came back as ${kept.ids.navigation}`);
  if (kept.ids.header !== pin.header) failures.push(`keep: header came back as ${kept.ids.header}`);
  if (kept.ids.account !== pin.account) failures.push(`keep: account came back as ${kept.ids.account}`);
  if (DRAW_ORDER.some((a) => !kept.ids[a])) failures.push('keep: some axes were not drawn');

  // v1: every v1 text maps back to its id, and an old seed is completed with its texts kept
  for (const axis of ['character', 'navigation', 'colour', 'type', 'shape', 'density', 'signIn'] as const) {
    for (const x of ALL[axis]) if (seedIdsOf({ [axis]: x.text })[axis] !== x.id) failures.push(`v1: ${axis} "${x.text}" does not map back to ${x.id}`);
  }
  const v1 = Object.fromEntries((['character', 'navigation', 'colour', 'type', 'shape', 'density', 'signIn'] as const).map((a) => [a, ALL[a][0].text]));
  const done = completeSeed(v1, history);
  if (Object.entries(v1).some(([a, t]) => done.seed[a as Axis] !== t)) failures.push('completeSeed: an old text changed');
  if (DRAW_ORDER.some((a) => !done.seed[a])) failures.push('completeSeed: an axis is missing');

  // the repo's own look.json files: every v1 seed maps back to ids
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
  const real = seedHistory(root);
  const unmapped = real.filter((h) => Object.keys(h.ids).length < 7).map((h) => h.slug);
  if (unmapped.length) failures.push(`look.json seeds with unmapped texts: ${unmapped.join(', ')}`);

  // the canvas: a colour strategy that only makes the canvas the newest apps keep repeating is not drawn while others are left
  const creamy = Array.from({ length: 30 }, (_, i) => drawSeed([], { canvases: ['cream', 'white', 'cream', 'tinted'] }, {}, prng(seed + 10 + i)).ids.colour);
  if (creamy.some((c) => c === 'warm-neutral' || c === 'earthy')) failures.push(`canvas: a cream-only colour strategy was drawn after two cream canvases among the newest four (${creamy.join(', ')})`);
  if (canvasTemperature('#F6F1E7') !== 'cream' || canvasTemperature('#FFFFFF') !== 'white' || canvasTemperature('#DCE9FA') !== 'cool' || canvasTemperature('#0B2B29') !== 'dark' || canvasTemperature('#FFEEF2') !== 'tinted') failures.push('canvas: a temperature is misread');

  const fit = fitReport(count, seed);
  failures.push(...fit.failures);
  console.log(`\n== Fit before novelty: ${count} draws per business, one random stream, without → with the fit filter ==`);
  for (const l of fit.lines) console.log(l);

  console.log(`\n${count} draws (--seed ${seed}) · ${fallbacks} fallback picks (*: the pool was empty) · keep ${failures.some((f) => f.startsWith('keep')) ? '✗' : '✓'} · ${real.length} look.json seeds mapped`);
  console.log(`kept draw: ${seedSummary(kept.seed)}`);
  if (failures.length) {
    console.log(`\n✗ ${failures.length} failure(s):`);
    for (const f of failures.slice(0, 40)) console.log(`  - ${f}`);
    process.exit(1);
  }
  console.log('✓ no axis repeats inside its window, no clash pair, keep honoured, deterministic, fit honoured (pins kept, kinds that pull apart give way), no cream-only colour drawn after a run of cream');
}
