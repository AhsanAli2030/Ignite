/**
 * The reference pack: everything the Builder needs to write generator inputs, put straight into its
 * system prompt (cached across turns) so it never spends turns reading. Assembled from the live
 * files at start, so it can't drift from the generator:
 *   - docs/app-spec/FORMAT.md and ELEMENTS.md (the contract and the element props)
 *   - the complete small example specs/booking (its look taken out)
 *   - excerpts of the golden TIDEMARK and HAVEN specs
 *
 * Structure, never a design: every example is shown with its classes, words, icons and photos taken out
 * (`neutral`), and no example's home page, sign-in layout or header and footer is shown at all — those are
 * where an app's look lives, and each Studio app designs its own from the direction drawn for it.
 * `bun studio/builder/src/pack.ts --leaks` counts what a real app could still leak into each pack.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WIDGETS } from '../../../tools/modctl/src/app/views/widgets.ts';
import { FAMILY_WIDGETS } from '../../../tools/modctl/src/app/views/widgets-families.ts';
import { supportedFonts } from './fonts.ts';

/** The repository's root, for what reads the docs without being handed it. */
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const read = (root: string, rel: string) => {
  const p = path.join(root, rel);
  return existsSync(p) ? readFileSync(p, 'utf8') : '';
};
const json = (root: string, rel: string): any => {
  try { return JSON.parse(read(root, rel)); } catch { return null; }
};
const block = (title: string, body: string, lang = '') => `### ${title}\n\`\`\`${lang}\n${body.trim()}\n\`\`\``;
const pretty = (v: unknown) => JSON.stringify(v, null, 1);

/** Markup with its look taken out — every class, style and `@name` — so an example teaches structure, never a design. */
function structural(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(structural);
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.entries(v).filter(([k]) => !['class', 'className', 'style', 'styles', 'variant', 'tone'].includes(k)).map(([k, x]) => [k, structural(x)]));
  }
  return v;
}

/** The reference apps by name: a model told "like VOLT" reaches for VOLT's look. */
const APP_NAMES = /\b(?:ShopCart|NORDE|VOLT|EMBER|AFTERGLOW|FOUNDRY|Fluff(?: &(?:amp;)? Co\.)?|ATLAS|HAVEN|TIDEMARK|MERIDIAN|SOLACE|Haven|Tidemark)\b/g;

/** A class string with its utilities masked and its named styles (`@name`) kept: the mechanism, not the look. */
const maskClasses = (v: string) => [...v.split(/\s+/).filter((c) => c.startsWith('@')), '<classes>'].join(' ');

/**
 * FORMAT.md / ELEMENTS.md with no real app's design in them: colours, fonts and class strings masked, the
 * paragraphs that present the reference apps (and how to borrow their looks) taken out, and their names masked.
 */
function maskDesign(text: string): string {
  return text
    .replace(/^The reference app is \*\*ShopCart\*\*[\s\S]*?(?=^How the generator turns)/m, '')
    .replace(/^\*\*Proof\.\*\*[\s\S]*?(?=\n\n|$)/m, '')
    .replace(/#[0-9A-Fa-f]{6}\b|#[0-9A-Fa-f]{3}\b/g, '#RRGGBB')
    .replace(/("(?:heading|body|font)"\s*:\s*)"[a-z0-9-]+"/g, '$1"<font key>"')
    .replace(/("(?:class|className|main|wide|narrow)"\s*:\s*)"([^"]*)"/g, (all, k: string, v: string) => (v.startsWith('<') ? all : `${k}"${maskClasses(v)}"`))
    .replace(/("parts"\s*:\s*\{)([^}]*)\}/g, (_all, k: string, body: string) => `${k}${body.replace(/("[A-Za-z]+"\s*:\s*)"(?!<)[^"]*"/g, '$1"<classes>"')}}`)
    .replace(/("(?:tagline|logoIcon)"\s*:\s*)"[^"<][^"]*"/g, '$1"<…>"')
    .replace(APP_NAMES, '<App>');
}

/** ELEMENTS.md without the one-node default header and footer: they look the same in every app that uses them. */
const withoutDefaultChrome = (text: string) =>
  text
    .split(/(?=^### )/m)
    .filter((s) => !/^### `?(siteHeader|siteFooter)\b/.test(s))
    .join('');

/** A pack's final text with no reference app named in it. */
const scrub = (text: string) => text.replace(APP_NAMES, '<App>');

/** Keys whose string is words a person reads: an example's own words are its app's voice, never a model's. */
const WORDS = new Set(['text', 'label', 'title', 'lead', 'eyebrow', 'placeholder', 'empty', 'caption', 'description', 'hint', 'alt', 'about', 'note', 'subtitle', 'heading', 'tagline', 'showAll', 'confirm', 'success', 'message', 'pendingText', 'customerText', 'help']);

/**
 * An example as structure alone: `structural` (no classes or looks), then its words, icons and photos replaced by
 * placeholders. Templates (`{$page.r.number}`), $paths, ids, page links and every binding stay: they are the mechanism.
 */
function neutral(v: unknown, key = ''): unknown {
  if (Array.isArray(v)) return v.map((x) => neutral(x, key));
  if (typeof v === 'string') {
    const bound = v.startsWith('$') || v.includes('{$') || v.includes('{date:') || v.includes('{plural:');
    if (WORDS.has(key) || key === 'children') return bound ? v : '<words>';
    if (key === 'icon' || key === 'logoIcon') return v.startsWith('{@') ? v : '<icon>';
    if (key === 'src' || key === 'image') return bound || v.startsWith('{@') ? v : '<image>';
    return v;
  }
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(structural(v) as Record<string, unknown>).map(([k, x]) => [k, neutral(x, k)]));
  return v;
}

/** Only the nodes of a view that do something (`pick`), each whole and neutral, without the layout around them. */
function mechanics(view: unknown, pick: (n: Record<string, unknown>) => boolean): unknown[] {
  const out: unknown[] = [];
  const walk = (n: unknown) => {
    if (Array.isArray(n)) return n.forEach(walk);
    if (!n || typeof n !== 'object') return;
    const o = n as Record<string, unknown>;
    if (pick(o)) return void out.push(neutral(o));
    Object.values(o).forEach(walk);
  };
  walk(view);
  return out;
}

/** Arrays cut to their first `n` items, recursively; objects kept whole. */
function head(v: unknown, n: number): unknown {
  if (Array.isArray(v)) return v.slice(0, n).map((x) => head(x, n));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, head(x, n)]));
  return v;
}

function booking(root: string): string {
  const dir = path.join(root, 'specs', 'booking');
  if (!existsSync(dir)) return '';
  const m = json(root, 'specs/booking/booking.manifest.json');
  // its theme, brand and design are one app's look: the example keeps their keys, never their values
  if (m?.frontend) m.frontend = { ...neutral(m.frontend) as Record<string, unknown>, theme: '<the app\'s own>', design: '<the app\'s own>' };
  const files = readdirSync(path.join(dir, 'workflows')).map((f) => `workflows/${f}`);
  return [block('specs/booking/booking.manifest.json', pretty(m), 'json'), ...files.map((f) => block(`specs/booking/${f}`, read(dir, f), 'json'))].join('\n\n');
}

function tidemark(root: string): string {
  const m = json(root, 'specs/tidemark/tidemark.manifest.json');
  if (!m) return '';
  const pages = (m.frontend?.pages ?? []) as { id: string }[];
  const pick = (id: string) => pages.find((p) => p.id === id);
  const entity = (m.backend?.entities ?? []).find((e: { model: string }) => e.model === 'WorkItem');
  const parts = [
    block('manifest → app', pretty({ ...m.app, name: 'app', title: '<the app\'s name>', description: '<one line>' }), 'json'),
    block('manifest → backend.roles / groups / scopes / settings', pretty({ roles: m.backend?.roles, groups: m.backend?.groups, scopes: m.backend?.scopes, settings: m.backend?.settings }), 'json'),
    block('manifest → backend.entities[WorkItem] (one entity, every field kind)', pretty(entity), 'json'),
    // no theme, brand or design block: the look of every app is its own
    block('manifest → frontend.auth / surfaces (no chrome) / navbar / menus (structure only: words and icons are placeholders)', pretty(neutral({ auth: { ...m.frontend?.auth, demoAccounts: undefined }, surfaces: unchrome(m.frontend?.surfaces), navbar: m.frontend?.navbar, menus: m.frontend?.menus })), 'json'),
    block('manifest → frontend.pages[items] (a list page — structure only)', pretty(neutral(pick('items'))), 'json'),
    block('manifest → frontend.pages[item] (a record page — structure only)', pretty(neutral(pick('item'))), 'json'),
    block('workflows/work-item.workflow.json (lifecycle + procedures)', read(root, 'specs/tidemark/workflows/work-item.workflow.json'), 'json'),
    block('workflows/registration.workflow.json (sign-up)', read(root, 'specs/tidemark/workflows/registration.workflow.json'), 'json'),
    block('seed/users.json', read(root, 'specs/tidemark/seed/users.json'), 'json'),
    block('seed/catalog.json (each list cut to 3 rows)', pretty(head(json(root, 'specs/tidemark/seed/catalog.json'), 3)), 'json'),
    block('seed/scenarios.json (each list cut to 6 items)', pretty(head(json(root, 'specs/tidemark/seed/scenarios.json'), 6)), 'json'),
  ];
  return parts.join('\n\n');
}

export function referencePack(root: string): { text: string; tokens: number } {
  const text = [
    '# Reference pack — everything you need is here. Do not read these files again.',
    '## docs/app-spec/FORMAT.md (the spec format: the contract — example colours and fonts are masked: never borrow a design)',
    maskDesign(read(root, 'docs/app-spec/FORMAT.md')),
    `## Supported font keys for design.typography (heading/body): ${supportedFonts(root).join(', ')}`,
    '## docs/app-spec/ELEMENTS.md (the kit elements for pages and their props)',
    withoutDefaultChrome(maskDesign(read(root, 'docs/app-spec/ELEMENTS.md'))),
    '## A complete small example: specs/booking',
    booking(root),
    '## Golden example excerpts: specs/tidemark (a full, passing app — its structure and standard only; its look, words, home page and chrome are deliberately left out)',
    tidemark(root),
  ].join('\n\n');
  const clean = scrub(text);
  return { text: clean, tokens: Math.round(clean.length / 4) };
}

/** FORMAT.md from `## <from>.` up to (not including) `## <to>.` */
function formatPart(root: string, from: number, to: number): string {
  const text = read(root, 'docs/app-spec/FORMAT.md');
  const start = text.search(new RegExp(`^## ${from}\\. `, 'm'));
  const end = text.search(new RegExp(`^## ${to}\\. `, 'm'));
  return start < 0 ? '' : text.slice(start, end > start ? end : undefined).trim();
}

/** The Spec stage's schema agent: the data model part of the format, and data-only examples. */
export function dataPack(root: string): string {
  const m = json(root, 'specs/tidemark/tidemark.manifest.json');
  const booking = json(root, 'specs/booking/booking.manifest.json');
  return scrub([
    '# Reference: the data model (FORMAT.md §1–3) — everything you need is here',
    formatPart(root, 1, 4),
    '## Example: specs/booking backend',
    block('booking → backend', pretty(booking?.backend), 'json'),
    '## Example: one rich entity from specs/tidemark (data keys only matter now)',
    block('tidemark → backend.roles / scopes', pretty({ roles: m?.backend?.roles, scopes: m?.backend?.scopes }), 'json'),
    block('tidemark → backend.entities[WorkItem]', pretty((m?.backend?.entities ?? []).find((e: { model: string }) => e.model === 'WorkItem')), 'json'),
  ].join('\n\n'));
}

/** The Spec stage's workflows agent: the workflow, step and expression parts of the format. */
export function workflowPack(root: string): string {
  return scrub([
    '# Reference: workflows, steps and expressions (FORMAT.md §5–8) — everything you need is here',
    formatPart(root, 5, 9),
    '## Example: specs/booking workflows',
    booking(root).split('\n\n').filter((b) => b.includes('workflows/')).join('\n\n'),
    '## Example: specs/tidemark workflows',
    block('workflows/work-item.workflow.json (lifecycle + procedures)', read(root, 'specs/tidemark/workflows/work-item.workflow.json'), 'json'),
    block('workflows/registration.workflow.json (sign-up)', read(root, 'specs/tidemark/workflows/registration.workflow.json'), 'json'),
  ].join('\n\n'));
}

/**
 * A worked example of a whole kind of business, for the people designing one: a real, proven spec's data model and
 * workflows. Its words and look aren't a pattern to copy; its shape is.
 */
export function behaviourExample(root: string, domain: 'on-demand'): string {
  if (domain !== 'on-demand' || !existsSync(path.join(root, 'specs/ridehail'))) return '';
  const m = json(root, 'specs/ridehail/ridehail.manifest.json');
  const wf = ['dispatch', 'rideFlow', 'offerFlow', 'driverFlow', 'driverSignup', 'riderSignup'];
  return [
    '# A worked example: a complete, proven on-demand app. Follow its shape closely; the words are yours.',
    block('backend (roles, scopes, settings, entities)', pretty(m?.backend), 'json'),
    ...wf.map((f) => block(`workflows/${f}.workflow.json`, read(root, `specs/ridehail/workflows/${f}.workflow.json`), 'json')),
  ].join('\n\n');
}

/** FORMAT.md from `### <n> ` up to (not including) the next `### ` or `## ` heading. */
function formatSection(root: string, n: string): string {
  const text = read(root, 'docs/app-spec/FORMAT.md');
  const start = text.search(new RegExp(`^### ${n.replace('.', '\\.')} `, 'm'));
  if (start < 0) return '';
  const rest = text.slice(start + 4);
  const end = rest.search(/^#{2,3} /m);
  return text.slice(start, end < 0 ? undefined : start + 4 + end).trim();
}

/** FORMAT.md's table of entity keys (§3.3): access per operation and the presentation keys. */
function entityKeys(root: string): string {
  const text = read(root, 'docs/app-spec/FORMAT.md');
  const at = text.indexOf('#### Entity keys');
  return at < 0 ? '' : text.slice(at, text.indexOf('\n---', at)).trim();
}

/** A golden app's surfaces without their chrome: every app designs its own header and footer. */
function unchrome(surfaces: unknown): unknown {
  return Object.fromEntries(Object.entries((surfaces ?? {}) as Record<string, Record<string, unknown>>).map(([k, s]) => [k, { ...s, chrome: undefined }]));
}

/** Pages of the kit-elements reference app (a list, a record, a dashboard) as structure only: never its home or sign-in. */
function examplePages(root: string, ids: { id: string; what: string }[]): string {
  const m = json(root, 'specs/haven/haven.manifest.json');
  if (!m) return '';
  const pages = (m.frontend?.pages ?? []) as { id: string }[];
  return ids
    .map(({ id, what }) => ({ what, p: pages.find((p) => p.id === id) }))
    .filter((x) => x.p)
    .map(({ what, p }) => block(`example → ${what} (structure only: words, icons and photos are placeholders)`, pretty(neutral(p)), 'json'))
    .join('\n\n');
}

/** How a sign-in page signs in — the email and password form — without the page around it, which is the app's own design. */
function signInMechanics(root: string): string {
  const m = json(root, 'specs/haven/haven.manifest.json');
  const login = (m?.frontend?.pages ?? []).find((p: { id: string }) => p.id === m?.frontend?.auth?.signInPage);
  if (!login) return '';
  const parts = mechanics(login.view, (n) => !!(n.action && typeof n.action === 'object' && 'auth' in n.action));
  return block('a sign-in page\'s working parts (the page is `layout: "auth"`; everything around these is designed for the app)', pretty(parts), 'json');
}

/**
 * The Spec stage's screens agent: how an app's areas, navigation, menus, pages and labels are written, and the
 * entities' access and presentation keys — so it plans every page and the way around them, never their markup.
 */
export function screensPack(root: string, site: 'none' | 'pages' | 'site' = 'site'): string {
  const m = json(root, 'specs/haven/haven.manifest.json');
  const haven = m?.frontend ?? {};
  // the example's way in follows this app's: with no public pages, "/" is the sign-in page and nothing else is public;
  // nobody lands on a public page; the account menu holds the person's own things, the menus the way around
  const publicIds = new Set<string>((haven.pages ?? []).filter((p: { surface: string }) => haven.surfaces?.[p.surface]?.access === 'public').map((p: { id: string }) => p.id));
  const keep = (p: { id: string }) => site !== 'none' || !publicIds.has(p.id) || p.id === haven.auth?.signInPage || p.id === haven.auth?.registerPage;
  const fe = {
    ...haven,
    surfaces: site === 'none' ? { ...haven.surfaces, site: { ...haven.surfaces?.site, home: haven.auth?.signInPage } } : haven.surfaces,
    auth: { ...haven.auth, landing: Object.fromEntries(Object.entries(haven.auth?.landing ?? {}).filter(([k]) => k !== '*')) },
    navbar: {
      ...haven.navbar,
      account: {
        signedOut: site === 'none' ? (haven.navbar?.account?.signedOut ?? []).slice(0, 1) : haven.navbar?.account?.signedOut,
        byRole: {
          GUEST: [{ label: 'Your details', page: 'profile', icon: 'IdCard' }],
          HOST: [{ label: 'Your details', page: 'profile', icon: 'IdCard' }, { label: 'Your own trips', page: 'trips', icon: 'Luggage' }],
          '@STAFF': [{ label: 'Your details', page: 'profile', icon: 'IdCard' }],
        },
      },
    },
    pages: (haven.pages ?? []).filter(keep).map((p: { id: string; path: string }) => (site === 'none' && p.id === haven.auth?.signInPage ? { ...p, path: '/' } : p)),
  };
  const surfaces = unchrome(fe.surfaces);
  return scrub([
    '# Reference: the frontend\'s shell (FORMAT.md §4) — everything you need is here',
    maskDesign(formatPart(root, 4, 5).split(/^### 4\.1 /m)[0].trim()),
    ...['4.1', '4.2', '4.3', '4.6'].map((n) => maskDesign(formatSection(root, n))),
    entityKeys(root),
    '## Example: a full app\'s shell (structure only — words and icons are placeholders; each area\'s header and footer is designed in the build). The words and icons of this app\'s menus and account links are its own: chosen for its business, never by habit.',
    block('example → frontend.auth / surfaces / navbar / menus', pretty(neutral({ auth: { ...fe.auth, demoAccounts: undefined }, surfaces, navbar: fe.navbar, menus: fe.menus })), 'json'),
    block('example → frontend.labels', pretty(neutral(fe.labels ?? {})), 'json'),
    block('example → frontend.pages (id · surface · path)', (fe.pages ?? []).map((p: { id: string; surface: string; path: string }) => `${p.id} · ${p.surface} · ${p.path}`).join('\n')),
  ].join('\n\n'))
    // the example's staff home is named for what it holds: "today" is the habit every staff home fell into
    .replace(/\bhosting-today\b/g, 'hosting-home');
}

/** Every ```json block of a text on one line where it parses: the same facts in about 40% fewer characters. */
function minifyJson(text: string): string {
  return text.replace(/```json\n([\s\S]*?)\n```/g, (all, body: string) => {
    try {
      return `\`\`\`json\n${JSON.stringify(JSON.parse(body))}\n\`\`\``;
    } catch {
      return all;
    }
  });
}

/**
 * ELEMENTS.md as page writers use it: what each element is and is best in, its props, its parts and one example
 * (the professional one, which holds the simple one). Not how it is drawn, its accessibility, keyboard map and
 * words (every element guarantees those), nor the developer sections: why the kit exists, where it is used, how to
 * add an element, what every element guarantees.
 */
const SECTIONS = /^### `(featureGrid|ctaBand|priceTable|compareTable|testimonials|teamGrid|logoWall|timeline)`/;
const SECTION_ROW = /^\| `(tone|level|eyebrow|heading|body|note|cta(?:\.\w+)?|head|size|width|pad|frame|lines|labels|motion)` \|.*\n/gm;
/** The same fifteen props on every section are said once, on the first, instead of eight times. */
let sectionPropsSaid = false;
function sharedSectionProps(part: string): string {
  if (!SECTIONS.test(part)) return part;
  if (!sectionPropsSaid) { sectionPropsSaid = true; return `${part}\n\nEvery section (featureGrid, ctaBand, priceTable, compareTable, testimonials, teamGrid, logoWall, timeline) takes the props in rows tone to motion above.\n\n`; }
  return part.replace(SECTION_ROW, '');
}

/** A record's name as words, lowercased, with the whole name too: "TrainingSession" → training, session, trainingsession. */
function nameWords(name: string): string[] {
  const words = name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  return [...words, words.join('')];
}

/** Records people book a time for, records of who works when, and records that are signed for once done. */
const BOOKABLE = /^(booking|appointment|session|reservation|visit|class|lesson|consultation|slot)(e?s)?$/;
const ROTA = /^(shift|rota|roster|availability|availabilities)s?$/;
const SIGNED = /^(delivery|deliveries|dropoff|handover|inspection|consent|waiver|contract|timesheet)s?$/;
const SIGNED_WHEN_DONE = /^(job|visit|workorder|callout|collection|pickup)s?$/;
/** Records counted, shelved or shipped, and the fields that hold their code. */
const STOCK = /^(stock|inventory|parcel|package|shipment|consignment|asset|equipment|sku|pallet)s?$/;
const CODE_FIELD = /^(sku|barcode|serial|serialnumber|assettag|trackingnumber|ean|upc|isbn)$/i;

/**
 * Which kit elements an app can use at all, from its records and areas. The rest keep their line in the catalog and lose their
 * full reference: nobody writing pages for a salon needs the map's. One rule per element that depends on something; anything
 * not named here is always there. `asked` (the elements of the Brief's components, and of the frames the app is drawn in)
 * are always usable. `stateful`: records move through states (the app has workflows), before the plan's labels say so.
 */
export function usableElements(
  manifest: { backend?: { entities?: unknown[]; capabilities?: Record<string, unknown>; chat?: unknown; auth?: unknown; tenancy?: unknown }; frontend?: { surfaces?: Record<string, { layout?: string; access?: string }>; labels?: { states?: Record<string, unknown> }; pages?: { id: string; surface?: string }[]; auth?: { signInPage?: string; registerPage?: string } } } | null | undefined,
  asked: Iterable<string> = [],
  opts: { stateful?: boolean } = {},
): (el: string) => boolean {
  // a manifest names an entity `model`; older callers passed `name`
  const entities = ((manifest?.backend?.entities ?? []) as { name?: string; model?: string; fields?: Record<string, unknown>; attachments?: unknown }[]).map((e) => ({ ...e, name: e.model ?? e.name }));
  const fields = new Set(entities.flatMap((e) => Object.keys(e.fields ?? {}).map((f) => f.toLowerCase())));
  const types = JSON.stringify(entities.map((e) => e.fields));
  const has = (re: RegExp) => [...fields].some((f) => re.test(f));
  // a public or customer area with pages of its own: an area holding only the sign-in and sign-up pages has no use for them
  const fe = manifest?.frontend;
  const pages = fe?.pages ?? [];
  const own = (id: string) => !pages.length || pages.some((p) => p.surface === id && p.id !== fe?.auth?.signInPage && p.id !== fe?.auth?.registerPage);
  const outward = Object.entries(fe?.surfaces ?? {}).some(([id, s]) => s.layout !== 'console' && own(id));
  // a website: a public area with pages of its own (the motion and the effects are for its pages, not a customer's area)
  const website = Object.entries(fe?.surfaces ?? {}).some(([id, s]) => s.access === 'public' && own(id));
  const stays = !!manifest?.backend?.capabilities?.stays || entities.some((e) => /^(stay|booking|reservation)$/i.test(e.name ?? ''));
  const named = (e: { name?: string }, re: RegExp) => nameWords(e.name ?? '').some((w) => re.test(w));
  const timed = (e: { fields?: Record<string, unknown> }) => Object.values(e.fields ?? {}).some((f) => (typeof f === 'string' && /^datetime\b/.test(f)) || (!!f && typeof f === 'object' && (f as { type?: unknown }).type === 'datetime'));
  // places: one `geo` field (or a zone, `area`), or a latitude and a longitude with the same stem — lat/lng, latitude/longitude,
  // latE6/lngE6, pickupLat/pickupLng, latitudeMicro/longitudeMicro (ints ×1,000,000, or degrees)
  const placed = (e: { fields?: Record<string, unknown> }) => {
    const all = Object.entries(e.fields ?? {});
    if (all.some(([, f]) => typeof f === 'string' && /^(geo|area)\b/.test(f))) return true;
    const nums = all.filter(([, f]) => typeof f === 'string' && /^(int|decimal|float)\b/.test(f)).map(([n]) => n);
    return nums.some((n) => {
      const m = /^(\w*?)(?:lat|latitude)(e6|micro)?$/i.exec(n);
      return !!m && nums.some((x) => new RegExp(`^${m[1]}(?:lng|lon|long|longitude)${m[2] ?? ''}$`, 'i').test(x));
    });
  };
  const when: Record<string, boolean> = {
    map: entities.some(placed),
    // a provider's live position (the dispatch capability) is kept on a record with a place
    locationReporter: entities.some(placed),
    calendar: /"date|datetime/.test(types),
    searchBar: stays || outward,
    thread: entities.some((e) => /message|thread|note|conversation|comment/i.test(e.name ?? '')),
    priceSummary: stays || has(/total|price|amount/),
    reviewSummary: has(/rating/),
    rating: has(/rating/),
    gallery: entities.some((e) => /photo|image|gallery|media/i.test(e.name ?? '')) || has(/(image|photo|cover)(url)?s?$/),
    countdown: /"date|datetime/.test(types),
    schedule: /"datetime/.test(types),
    chat: !!manifest?.backend?.chat,
    attachments: entities.some((e) => !!e.attachments),
    // a board needs records moving through states (a workflow's labels) or kinds (an enum)
    board: /"values"/.test(types) || Object.keys(manifest?.frontend?.labels?.states ?? {}).length > 0 || !!opts.stateful,
    // a plan needs a record with a start and an end
    gantt: entities.some((e) => Object.values(e.fields ?? {}).filter((f) => typeof f === 'string' && /^date(time)?\b/.test(f)).length >= 2),
  };
  for (const el of PUBLIC_PIECES) when[el] = PUBLIC_EFFECTS.includes(el) ? website : outward;
  // the account and workspace features' own elements (FORMAT.md backend.auth, backend.tenancy)
  for (const el of ['accountSettings', 'sessions', 'userAdmin']) when[el] = !!manifest?.backend?.auth;
  for (const el of ['workspaceSwitcher', 'members']) when[el] = !!manifest?.backend?.tenancy;
  // the families (signature pad, player, seat plan …) are long references: a writer gets one when the person asked for
  // what it does (`asked`, from the Brief's components), when a field of the kind it shows is in the data model, or when the
  // business plainly needs it: a time to book, a delivery signed for, stock with codes
  const want = new Set(asked);
  const kind = (k: string) => new RegExp(`"${k}(\\?|\\[\\]|"|!|=)`).test(types);
  const bookable = entities.some((e) => named(e, BOOKABLE) && timed(e));
  const rota = entities.some((e) => named(e, ROTA) && timed(e));
  const signed = entities.some((e) => named(e, SIGNED) || (named(e, SIGNED_WHEN_DONE) && Object.keys(e.fields ?? {}).some((f) => /^(complet|finish|deliver|signed|signoff|handed)|signature/i.test(f))));
  const stock = entities.some((e) => named(e, STOCK)) || has(CODE_FIELD);
  const checkIn = entities.some((e) => /check-?in(?!g)|admission/i.test(e.name ?? ''));
  const byKind: Record<string, boolean> = {
    signaturePad: kind('signature') || signed,
    mediaPlayer: kind('video') || kind('audio'),
    pdfViewer: kind('pdf'),
    codeEditor: kind('source'),
    colorPicker: kind('color'),
    formBuilder: kind('form'),
    formRenderer: kind('form'),
    recurrence: kind('recurrence') || bookable || rota,
    slotPicker: bookable,
    availabilityGrid: bookable || rota,
    scanner: stock || checkIn,
    barcode: stock,
    labels: stock,
    qrCode: checkIn,
    // records in a hierarchy: a link to a record of the same kind (a manager, a parent folder)
    tree: entities.some((e) => Object.values(e.fields ?? {}).some((f) => !!f && typeof f === 'object' && (f as { relation?: unknown }).relation === e.name)),
    sketch: false,
  };
  for (const el of Object.keys(FAMILY_WIDGETS)) when[el] = !!byKind[el];
  return (el) => want.has(el) || when[el] !== false;
}

/** The pieces for public and customer pages (ELEMENTS.md rows 49–65): never a staff console's. */
export const PUBLIC_PIECES: readonly string[] = ['splitText', 'marquee', 'countUp', 'imageReveal', 'pattern', 'grain', 'gradientField', 'imageCompare', 'shaderField', 'featureGrid', 'ctaBand', 'priceTable', 'compareTable', 'testimonials', 'teamGrid', 'logoWall', 'timeline'];
/** Of those, the motion and the effects: a public website's pages only. */
const PUBLIC_EFFECTS: readonly string[] = ['splitText', 'marquee', 'countUp', 'imageReveal', 'pattern', 'grain', 'gradientField', 'shaderField'];

/* ---------- the elements by the job they do: what the people planning pages choose from ---------- */

/**
 * The blocks an area's header and footer are composed from, and the frames' own (a tab bar, two side columns, breadcrumbs, a
 * launcher home): an area's chrome, designed in the Build, never a page section's element.
 */
export const CHROME_ELEMENTS: ReadonlySet<string> = new Set(['siteHeader', 'siteFooter', 'headerBar', 'sideBar', 'brand', 'navLinks', 'accountMenu', 'mobileNav', 'footerLinks', 'socialLinks', 'smallPrint', 'themeToggle', 'bell', 'tabBar', 'breadcrumbs', 'launcher', 'dualSide']);

/** A view node a section may be built with besides the kit elements (FORMAT.md §4.9): a form in steps. */
const NODE_USES: Record<string, string> = { wizard: 'a form in steps, with `steps` as its header' };

/**
 * Every other element, by the job it does, in the order someone planning a page looks for one. `names`: the parts every page
 * is made of, said by name only. `planning`: also for the screens agent (which decides which pages are designed). Each element
 * is chrome or in exactly one job (`bun studio/builder/src/pack.ts --digest` checks it against the kit).
 */
export const ELEMENT_JOBS: readonly { job: string; els: readonly string[]; names?: boolean; planning?: boolean }[] = [
  { job: 'Booking and time', planning: true, els: ['slotPicker', 'calendar', 'schedule', 'availabilityGrid', 'recurrence', 'gantt', 'countdown', 'timer', 'timeTracker'] },
  { job: 'Places', planning: true, els: ['map', 'locationReporter', 'plan'] },
  { job: 'Money and documents', planning: true, els: ['priceSummary', 'document', 'pdfViewer', 'qrCode', 'barcode', 'labels'] },
  { job: 'Work moving through states', planning: true, els: ['board', 'steps', 'activityLog', 'splitView', 'rowActions', 'sortableList', 'jobProgress'] },
  { job: 'Conversation', planning: true, els: ['thread', 'chat', 'comments', 'reactions', 'notificationCenter'] },
  { job: 'Files and photos', planning: true, els: ['attachments', 'upload', 'fileInput', 'gallery', 'mediaPlayer', 'sketch', 'imageCompare'] },
  { job: 'Numbers', planning: true, els: ['figures', 'chart', 'meter', 'leaderboard', 'reviewSummary'] },
  { job: 'Forms and input', planning: true, els: ['wizard', 'searchBar', 'filters', 'combobox', 'range', 'counter', 'toggle', 'rating', 'signaturePad', 'scanner', 'colorPicker', 'codeEditor', 'richText', 'emojiPicker', 'formBuilder', 'formRenderer', 'importWizard'] },
  { job: 'People, feeds and structure', planning: true, els: ['feed', 'stories', 'tree', 'whiteboard', 'bracket', 'personCard', 'avatars', 'keyValue', 'prose', 'tour', 'commandPalette'] },
  { job: 'Accounts and workspaces', els: ['accountSettings', 'sessions', 'userAdmin', 'workspaceSwitcher', 'members'] },
  { job: 'Public and customer pages only', els: ['featureGrid', 'ctaBand', 'priceTable', 'compareTable', 'testimonials', 'teamGrid', 'logoWall', 'timeline', 'splitText', 'marquee', 'countUp', 'imageReveal', 'pattern', 'grain', 'gradientField', 'shaderField'] },
  { job: 'On every page (no need to name these)', names: true, els: ['pageHeader', 'field', 'card', 'facts', 'featureList', 'status', 'emptyState', 'dataTable', 'tabs', 'dialog', 'accordion', 'pagination', 'rail', 'band', 'drawing', 'avatar'] },
];

/** What an element does, where the catalog's plainest tier says too little about its job. */
const JOB: Record<string, string> = {
  calendar: 'dates: a day or a range picked, or a month of bookings',
  map: 'places on a map, a route, a zone; in a form, a spot picked',
  priceSummary: 'a price worked out line by line: a quote, a total, a receipt',
  steps: 'where someone is in a task of several steps, or a checklist',
  chart: 'a number over time, or a breakdown (donut, funnel, ring)',
  meter: 'a value against its maximum: progress, capacity, a score',
  gallery: 'photos as a mosaic, a carousel or a grid, opening full screen',
  countdown: 'time left until a moment, live',
  thread: 'messages about one record, with a box to reply',
  figures: 'the numbers a screen leads with, live, with the change',
  document: 'paper to print or save as a PDF',
  commandPalette: 'a search that jumps to any page or record (⌘K)',
  notificationCenter: 'the person\'s notifications, as a page or a panel',
  searchBar: 'where, when and who in one bar',
  filters: 'a filter panel: ranges, choices, chips',
  rating: 'stars that show or take a score',
  toggle: 'save, follow or favourite a record',
  counter: 'counts that share a cap: guests, tickets',
  range: 'a min and a max on one slider',
  accordion: 'questions that open to their answers',
  tabs: 'sections behind tabs',
  pagination: 'pages of a list',
  emptyState: 'what an empty list says, and what to do next',
  avatar: 'a person\'s photo or initials',
};

/** The catalog table of ELEMENTS.md: each element's simple tier (what it is at its plainest), by name. */
function catalogRows(root: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const line of read(root, 'docs/app-spec/ELEMENTS.md').split('\n')) {
    const m = /^\| \d+ \| ([^|]+) \| ([^|]+) \|/.exec(line);
    if (m) for (const n of m[1].matchAll(/`(\w+)`/g)) out.set(n[1], m[2].trim().replace(/`/g, ''));
  }
  return out;
}

const APP_NAME = new RegExp(APP_NAMES.source);
/** An element's `fits`, plain, as its places: no reference app named, no note to developers. */
function fitsOf(el: string): string[] {
  const raw = ((WIDGETS as Record<string, { fits?: string }>)[el]?.fits ?? '')
    .replace(/\s*\([^)]*\)/g, (p) => (APP_NAME.test(p) || /today|`/.test(p) ? '' : p))
    .replace(new RegExp(`(?:${APP_NAMES.source})(?:\\s+and\\s+(?:${APP_NAMES.source}))?\\s+`, 'g'), '')
    .trim();
  // commas inside a bracket stay with their place
  return raw.split(/,\s*(?![^(]*\))/).map((x) => x.trim()).filter(Boolean);
}

/** One line of the digest: the element, what it does, and as many of the places it fits as a short line holds. */
function digestLine(el: string, rows: Map<string, string>): string {
  if (NODE_USES[el]) return `- \`${el}\` ${NODE_USES[el]} — sign-ups, bookings, applications`;
  const simple = rows.get(el) ?? '';
  const summary = ((WIDGETS as Record<string, { summary?: string }>)[el]?.summary ?? '').split(/(?<=[a-z]): |\s\(| — |\. /)[0].replace(/\.$/, '');
  const job = JOB[el] ?? (simple.split(/\s+/).length >= 3 && !simple.startsWith('"') ? simple : summary.charAt(0).toLowerCase() + summary.slice(1));
  const items = fitsOf(el);
  let fits = '';
  for (let n = Math.min(3, items.length); n >= 1; n--) {
    // a list the last place opens ("items of a queue: approve, …") is cut before its colon
    const f = [...items.slice(0, n - 1), items[n - 1].replace(/:\s.*$/, '')].join(', ');
    fits = f;
    if (el.length + job.length + f.length <= 92) break;
  }
  if (el.length + job.length + fits.length > 112) fits = '';
  return `- \`${el}\` ${job}${fits ? ` — ${fits}` : ''}`;
}

/** Every element that can go in a section's `uses`: the kit's, without the chrome, and a wizard. */
export const SECTION_ELEMENTS: ReadonlySet<string> = new Set([...Object.keys(WIDGETS).filter((el) => !CHROME_ELEMENTS.has(el)), ...Object.keys(NODE_USES)]);

/**
 * The kit elements an app can use, by the job each does: one line each (what it is — where it fits), built from the kit's own
 * `fits` and ELEMENTS.md's catalog, so it can't drift from them. `planning`: only the jobs a page's purpose turns on (for the
 * screens agent, deciding which pages are designed).
 */
export function elementDigest(usable: (el: string) => boolean = () => true, o: { planning?: boolean; root?: string } = {}): string {
  const rows = catalogRows(o.root ?? REPO);
  const out: string[] = [];
  for (const g of ELEMENT_JOBS) {
    if (o.planning && !g.planning) continue;
    const els = g.els.filter((el) => SECTION_ELEMENTS.has(el) && (usable(el) || !!NODE_USES[el]));
    if (!els.length) continue;
    out.push(g.names ? `${g.job}: ${els.join(', ')}` : [g.job, ...els.map((el) => digestLine(el, rows))].join('\n'));
  }
  return scrub(out.join('\n'));
}

/** Names models reach for that aren't a kit element, and the element they mean. */
const ALIASES: Record<string, string> = {
  kanban: 'board', pipeline: 'board', lanes: 'board', table: 'dataTable', list: 'dataTable', grid: 'dataTable', datepicker: 'calendar',
  timeslots: 'slotPicker', slots: 'slotPicker', timeslot: 'slotPicker', timeslotpicker: 'slotPicker', booking: 'slotPicker', agenda: 'schedule',
  calendarview: 'schedule', timetable: 'schedule', rota: 'schedule', invoice: 'document', receipt: 'document', certificate: 'document',
  print: 'document', pdf: 'pdfViewer', messages: 'thread', conversation: 'thread', inbox: 'notificationCenter', notifications: 'notificationCenter',
  kpi: 'figures', kpis: 'figures', stats: 'figures', metrics: 'figures', graph: 'chart', progress: 'meter', gauge: 'meter', history: 'activityLog',
  audit: 'activityLog', trail: 'activityLog', log: 'activityLog', stepper: 'steps', checklist: 'steps', photos: 'gallery', images: 'gallery',
  files: 'attachments', documents: 'attachments', signature: 'signaturePad', qr: 'qrCode', search: 'searchBar', filter: 'filters',
  input: 'field', location: 'map', route: 'map', tracking: 'locationReporter', quote: 'priceSummary', total: 'priceSummary',
  totals: 'priceSummary', comment: 'comments', discussion: 'comments', video: 'mediaPlayer', audio: 'mediaPlayer',
};
/** Plain markup a section is made of anyway: no element to name. */
const PLAIN = new Set(['form', 'button', 'buttons', 'link', 'links', 'text', 'heading', 'image', 'section', 'page', 'header', 'markup']);

/** On a page that is not public, a public piece's nearest element. */
const STAFF_NEAR: Record<string, string[]> = {
  timeline: ['activityLog', 'steps'], testimonials: ['reviewSummary'], teamGrid: ['avatars', 'personCard'], priceTable: ['priceSummary'],
  compareTable: ['dataTable'], featureGrid: ['card'], ctaBand: ['band'], countUp: ['figures'], imageCompare: ['gallery', 'attachments'],
};

/** The job an element does (the digest's group), if any. */
const jobOf = (el: string) => ELEMENT_JOBS.find((g) => g.els.includes(el));

/** Edits between two names (insertions, deletions, substitutions), for a name that is nearly an element's. */
function distance(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0];
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const was = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = was;
    }
  }
  return d[b.length];
}

/**
 * What is wrong with the elements a section names (`uses`), in the words its mapper fixes them from, each with the nearest
 * usable elements for that job (empty: every name is an element this app can use there). `staff`: the page is in a staff
 * console, where the public pieces don't belong. `allow`: elements the person asked for on this page, fine wherever they are.
 */
export function usesProblems(section: string, uses: readonly string[], usable: (el: string) => boolean, o: { staff?: boolean; allow?: readonly string[] } = {}): string[] {
  const out: string[] = [];
  const ok = (el: string) => !!o.allow?.includes(el) || (SECTION_ELEMENTS.has(el) && (usable(el) || !!NODE_USES[el]) && !(o.staff && PUBLIC_PIECES.includes(el)));
  const nearest = (el: string, also: string[] = []) => {
    const pick = [...also, ...(jobOf(el)?.els ?? [])].filter((x, i, all) => x !== el && all.indexOf(x) === i && ok(x)).slice(0, 4);
    return pick.length ? `the nearest this app has for that job: ${pick.map((x) => `"${x}"`).join(', ')}` : 'leave it out';
  };
  /** Why a kit element can't be used in this section, and what can. */
  const cannot = (el: string) => {
    if (o.staff && PUBLIC_PIECES.includes(el) && usable(el)) return `a piece for public and customer pages, on a staff page: ${nearest(el, STAFF_NEAR[el])}`;
    const why = PUBLIC_EFFECTS.includes(el) ? 'a piece for a public website, and this app has none'
      : PUBLIC_PIECES.includes(el) ? 'a piece for public and customer pages, and this app has none'
      : ['accountSettings', 'sessions', 'userAdmin', 'workspaceSwitcher', 'members'].includes(el) ? 'the app has no account or workspace features for it'
      : el === 'map' ? 'the data model keeps no places — a geo field, or a latitude and a longitude'
      : el in FAMILY_WIDGETS ? 'nothing in the brief or the data model asks for it'
      : 'the data model has nothing it shows';
    return `which this app can't use (${why}): ${nearest(el, STAFF_NEAR[el])}`;
  };
  if (new Set(uses).size < uses.length) out.push(`"${section}" names an element twice in "uses"`);
  for (const el of uses) {
    if (ok(el)) continue;
    if (CHROME_ELEMENTS.has(el)) out.push(`"${section}" uses "${el}", a block of the area's header or footer (designed in the Build): leave it out of a section's "uses"`);
    else if (SECTION_ELEMENTS.has(el)) out.push(`"${section}" uses "${el}", ${cannot(el)}`);
    else if (PLAIN.has(el.toLowerCase())) out.push(`"${section}" uses "${el}", which isn't a kit element: plain markup (a form, its fields, buttons, text) needs no "uses" — leave it out`);
    else {
      const key = el.toLowerCase().replace(/[^a-z0-9]/g, '');
      const exact = [...SECTION_ELEMENTS].find((x) => x.toLowerCase() === key);
      const alias = ALIASES[key] ?? ALIASES[key.replace(/e?s$/, '')];
      const close = [...SECTION_ELEMENTS].map((x) => ({ x, d: distance(key, x.toLowerCase()) })).filter((c) => c.d <= Math.max(2, Math.floor(key.length / 4))).sort((a, b) => a.d - b.d)[0]?.x;
      const meant = exact ?? alias ?? close;
      if (!meant) out.push(`"${section}" uses "${el}", which isn't a kit element: name one from <elements>, or leave "uses" out of a plain section`);
      else if (ok(meant)) out.push(`"${section}" uses "${el}", which isn't a kit element: did you mean "${meant}"? (${jobOf(meant)?.job ?? 'elements'}: ${[meant, ...(jobOf(meant)?.els ?? []).filter((x) => x !== meant && ok(x))].slice(0, 5).join(', ')})`);
      else out.push(`"${section}" uses "${el}", which isn't a kit element (the one for that is "${meant}", ${cannot(meant)})`);
    }
  }
  return out;
}

function elementsForPages(root: string, usable: (el: string) => boolean = () => true, referenceOnly = false): string {
  sectionPropsSaid = false;
  const text = maskDesign(read(root, 'docs/app-spec/ELEMENTS.md'))
    .split(/(?=^## )/m)
    .filter((s) => !/^## (Why elements exist|Where the elements are used|Adding an element|What every element guarantees)\b/.test(s))
    .filter((s) => !referenceOnly || s.startsWith('## Reference'))
    .map((s) => (s.startsWith('## Reference') ? s.split(/(?=^### `)/m).filter((part) => { const name = /^### `(\w+)`/.exec(part)?.[1]; return name ? usable(name) : !referenceOnly; }).map(sharedSectionProps).join('') : s))
    .join('');
  // the one-node default header and footer look the same in every app: a Studio app composes its own from the
  // chrome blocks, so the writers never see them offered
  const paras = minifyJson(withoutDefaultChrome(text)).split(/\n{2,}/);
  const out: string[] = [];
  for (let i = 0; i < paras.length; i++) {
    const p = paras[i];
    if (/^\*\*Simple\*\*/.test(p)) {
      if (paras[i + 1]?.startsWith('```')) i++;
      continue;
    }
    if (/^\*\*(Keyboard:|Words)\*\*/.test(p)) {
      if (/^- /.test(paras[i + 1] ?? '')) i++;
      continue;
    }
    if (/^\*\*Accessibility:\*\*/.test(p)) continue;
    // "Drawn by `runtime/web/el-field.tsx` (`ElField`); it sits inside a form…" keeps what follows the file
    out.push(p.replace(/^Drawn by `[^`]+` \(`[^`]+`\)(?:; |\. )?/, '').replace(/^[a-z]/, (c) => c.toUpperCase()));
  }
  return out.join('\n\n');
}

/** The writers' reference of a few elements alone (props, parts, an example), as their pack gives it: for one their pack left out. */
export function elementReference(root: string, names: readonly string[]): string {
  if (!names.length) return '';
  return scrub(elementsForPages(root, (el) => names.includes(el), true).trim());
}

/**
 * The page writers and their fixers: the frontend part of the format (pages, views, chrome, blocks — not §4.5
 * flows: pages are views), the expressions and templates views use, every kit element, and HAVEN's pages as
 * examples of structure, every JSON example on one line. Example looks are masked and classes removed: the app's
 * own look comes with its context.
 */
export function pagesPack(root: string, usable?: (el: string) => boolean, domain?: 'on-demand' | null): string {
  const m = json(root, 'specs/haven/haven.manifest.json');
  const fe = m?.frontend ?? {};
  const onDemand = domain === 'on-demand' && existsSync(path.join(root, 'specs/ridehail'))
    ? (() => {
        const pages = (json(root, 'specs/ridehail/ridehail.manifest.json')?.frontend?.pages ?? []) as { id: string }[];
        return ['ride', 'driver-home', 'admin-home'].map((id) => block(`example → a proven on-demand page: ${id} (structure only)`, pretty(neutral(pages.find((p) => p.id === id))), 'json')).join('\n\n');
      })()
    : '';
  return scrub(minifyJson([
    '# Reference pack for writing pages — everything you need is here. Do not ask for files.',
    '## docs/app-spec/FORMAT.md §1 (conventions)',
    formatPart(root, 1, 2),
    '## docs/app-spec/FORMAT.md §4 (the frontend — example colours and fonts are masked: the app has its own look)',
    maskDesign(formatPart(root, 4, 5)).replace(/^### 4\.5 [\s\S]*?(?=^### 4\.6 )/m, ''),
    entityKeys(root),
    '## docs/app-spec/FORMAT.md §7 (expressions, predicates and templates)',
    formatPart(root, 7, 8),
    '## docs/app-spec/ELEMENTS.md (the kit elements and their props)',
    elementsForPages(root, usable),
    '## Examples of the mechanisms (structure only — classes, words, icons and photos are placeholders). There is deliberately no example of a home page, a sign-in layout, or a header and footer: those are designed for each app from its direction, never copied. Every arrangement, word and composition in this app is its own.',
    block('example → frontend.views.<card> (a fragment with params)', pretty(neutral(fe.views?.listingCard)), 'json'),
    examplePages(root, [
      { id: 'host-reservations', what: 'a list page' },
      { id: 'host-reservation', what: 'a record page' },
      { id: 'ops-dashboard', what: 'a staff dashboard' },
    ]),
    signInMechanics(root),
    onDemand,
  ].join('\n\n')));
}

/** The complex elements whose look every app makes its own (a preset with its parts), when the app shows them. */
export const COMPLEX_ELEMENTS = ['calendar', 'schedule', 'map', 'gallery', 'chat', 'board', 'gantt', 'notificationCenter', 'attachments', 'dataTable', 'chart'] as const;

/**
 * The complex elements a brief's app will show, read from the brief alone (the look is designed before the data model
 * is written): dates mean a calendar, a place a map, photos a gallery, states a board, two dates a plan, and so on.
 */
export function briefElements(brief: { records?: { label?: string; key?: string; fields?: { key: string; label?: string; type: string }[] }[]; screens?: { key: string; title?: string; purpose?: string; kind?: string }[]; lifecycles?: unknown[]; notifications?: unknown[]; reports?: unknown[] }): string[] {
  const fields = (brief.records ?? []).flatMap((r) => r.fields ?? []);
  const words = (x: { key?: string; label?: string; title?: string; purpose?: string }) => `${x.key ?? ''} ${x.label ?? ''} ${x.title ?? ''} ${x.purpose ?? ''}`.toLowerCase();
  const screens = brief.screens ?? [];
  const said = (re: RegExp) => screens.some((x) => re.test(words(x))) || fields.some((f) => re.test(words(f)));
  const dated = (brief.records ?? []).filter((r) => (r.fields ?? []).filter((f) => f.type === 'date' || f.type === 'datetime').length >= 2);
  const out = new Set<string>();
  if (fields.some((f) => f.type === 'date' || f.type === 'datetime') || screens.some((x) => x.kind === 'calendar')) out.add('calendar');
  if (screens.some((x) => x.kind === 'calendar') && fields.some((f) => f.type === 'datetime')) out.add('schedule');
  if (said(/\b(map|maps|lat|lng|latitude|longitude|location|address|nearby|route)\b/)) out.add('map');
  if (fields.some((f) => f.type === 'image') || said(/\b(photo|photos|gallery|image|images)\b/)) out.add('gallery');
  if (said(/\b(chat|message|messages|conversation|conversations)\b/)) out.add('chat');
  if ((brief.lifecycles ?? []).length || screens.some((x) => x.kind === 'board')) out.add('board');
  if (dated.length || said(/\b(gantt|timeline|roadmap)\b/)) out.add('gantt');
  if ((brief.notifications ?? []).length) out.add('notificationCenter');
  if (said(/\b(file|files|document|documents|attachment|attachments|upload)\b/)) out.add('attachments');
  if (screens.some((x) => x.kind === 'list')) out.add('dataTable');
  if ((brief.reports ?? []).length || screens.some((x) => x.kind === 'dashboard')) out.add('chart');
  return COMPLEX_ELEMENTS.filter((el) => out.has(el));
}

/**
 * The Spec stage's look agent: the frontend's shape, the design part of the format (example looks masked:
 * never borrow one), how kit elements take the look, every element's variants and parts, and the fonts.
 */
export function designPack(root: string): string {
  const elements = read(root, 'docs/app-spec/ELEMENTS.md');
  const at = elements.indexOf('## Restyling');
  const restyle = at < 0 ? '' : elements.slice(at, elements.indexOf('\n## ', at + 3)).trim();
  const kit = Object.entries(WIDGETS)
    .map(([el, w]) => {
      const v = (w as { variants?: readonly string[] }).variants ?? [];
      const p = (w as { parts?: readonly string[] }).parts ?? [];
      return `- \`${el}\` — variants: ${v.length ? v.join(' | ') : '(none)'}; parts: ${p.join(', ')}`;
    })
    .join('\n');
  return scrub([
    '# Reference: the look (FORMAT.md §4 and §4.7) — everything you need is here',
    maskDesign(formatPart(root, 4, 5).split(/^### 4\.1 /m)[0].trim()),
    maskDesign(formatSection(root, '4.7')),
    maskDesign(restyle),
    '## Kit elements: their variants and parts (the keys of design.elements presets)',
    kit,
    `## Fonts: the keys design.typography and theme.font take\n${supportedFonts(root).join(', ')}`,
  ].join('\n\n'));
}


/** Strings a real app could still leak into a pack — its name, its words, its account icons, its colours and classes. */
const LEAKS: [string, RegExp][] = [
  ['app names', APP_NAMES],
  ['HAVEN words', /\bStays\b|feels like yours|Homes · cabins|Kiln Yard/g],
  ['account icons by habit', /"(?:LogIn|UserPlus|UserRound|LayoutDashboard)"/g],
  ['hex colours', /#[0-9A-Fa-f]{6}\b/g],
  ['class strings', /rounded-3xl|tracking-\[0\.1\d?em\]/g],
  ['the default header', /"account"\s*:\s*"menu"/g],
];

if (import.meta.main && process.argv.includes('--leaks')) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  const packs: Record<string, string> = { reference: referencePack(root).text, data: dataPack(root), workflows: workflowPack(root), screens: screensPack(root), pages: pagesPack(root), design: designPack(root), digest: elementDigest() };
  let bad = 0;
  for (const [name, text] of Object.entries(packs)) {
    const hits = LEAKS.map(([what, re]) => [what, [...text.matchAll(re)].map((m) => m[0])] as const).filter(([, h]) => h.length);
    bad += hits.length;
    console.log(`${hits.length ? '✗' : '✓'} ${name.padEnd(10)} ${Math.round(text.length / 4)} tokens${hits.map(([what, h]) => `\n    ${what}: ${h.length} (${[...new Set(h)].slice(0, 5).join(', ')})`).join('')}`);
  }
  process.exit(bad ? 1 : 0);
}

/** The digest, the jobs and the `uses` check against the kit, and the rules that unlock elements: `bun studio/builder/src/pack.ts --digest`. */
if (import.meta.main && process.argv.includes('--digest')) {
  // the fit measure's capabilities name elements too (fit-check.ts, when it is there)
  const APP_CAPS = ((await import('./fit-check.ts').catch(() => null)) as { APP_CAPS?: Record<string, { els: string[] }> } | null)?.APP_CAPS ?? {};
  let bad = 0;
  const fail = (why: string) => { bad++; console.log(`✗ ${why}`); };
  const kit = Object.keys(WIDGETS);
  for (const el of kit) {
    const n = ELEMENT_JOBS.filter((g) => g.els.includes(el)).length + (CHROME_ELEMENTS.has(el) ? 1 : 0);
    if (n !== 1) fail(`${el} is in ${n} jobs (chrome counts as one): it belongs in exactly one`);
  }
  for (const g of ELEMENT_JOBS) for (const el of g.els) if (!kit.includes(el) && !NODE_USES[el]) fail(`${g.job}: "${el}" is not a kit element`);
  for (const [cap, c] of Object.entries(APP_CAPS)) for (const el of c.els) if (!kit.includes(el)) fail(`fit-check APP_CAPS.${cap}: "${el}" is not a kit element`);
  const all = elementDigest();
  const planning = elementDigest(() => true, { planning: true });
  console.log(`digest: ${all.length} characters with every element (${all.split('\n').length} lines), ${planning.length} for the screens agent`);
  if (all.length > 8192) fail(`the digest with every element is ${all.length} characters (at most 8192)`);
  // the rules that unlock elements, on small data models
  const m = (entities: unknown[], frontend: Record<string, unknown> = {}) => ({ backend: { entities }, frontend });
  const unlocks: [string, ReturnType<typeof m>, string, boolean][] = [
    ['a booking with a time', m([{ model: 'Appointment', fields: { startsAt: 'datetime', note: 'text?' } }]), 'slotPicker', true],
    ['a class with a time', m([{ model: 'GymClass', fields: { startsAt: 'datetime' } }]), 'recurrence', true],
    ['a booking with a date only', m([{ model: 'Booking', fields: { day: 'date' } }]), 'slotPicker', false],
    ['latE6 / lngE6', m([{ model: 'Site', fields: { latE6: 'int?', lngE6: 'int?' } }]), 'map', true],
    ['pickupLat / pickupLng', m([{ model: 'Ride', fields: { pickupLat: 'int', pickupLng: 'int' } }]), 'map', true],
    ['latitudeMicro / longitudeMicro', m([{ model: 'Stop', fields: { latitudeMicro: 'int', longitudeMicro: 'int' } }]), 'map', true],
    ['a geo field', m([{ model: 'Venue', fields: { location: 'geo?' } }]), 'map', true],
    ['a zone', m([{ model: 'Zone', fields: { area: 'area' } }]), 'map', true],
    ['no places', m([{ model: 'Appointment', fields: { startsAt: 'datetime' } }]), 'locationReporter', false],
    ['a flat (no place)', m([{ model: 'Repair', fields: { flat: { relation: 'Flat' }, lat: 'string' } }]), 'map', false],
    ['a delivery', m([{ model: 'Delivery', fields: { deliveredAt: 'datetime?' } }]), 'signaturePad', true],
    ['a job finished on site', m([{ model: 'Job', fields: { completedAt: 'datetime?' } }]), 'signaturePad', true],
    ['a job posting', m([{ model: 'Job', fields: { title: 'string' } }]), 'signaturePad', false],
    ['a job with an assignee', m([{ model: 'Job', fields: { assignedTo: { relation: 'User' } } }]), 'signaturePad', false],
    ['a checking account', m([{ model: 'CheckingAccount', fields: { balance: 'money' } }]), 'scanner', false],
    ['stock', m([{ model: 'StockItem', fields: { name: 'string' } }]), 'scanner', true],
    ['a product with a sku', m([{ model: 'Product', fields: { sku: 'string!unique' } }]), 'labels', true],
    ['check-ins', m([{ model: 'CheckIn', fields: { at: 'datetime' } }]), 'qrCode', true],
    ['a hierarchy', m([{ model: 'Folder', fields: { parent: { relation: 'Folder', optional: true } } }]), 'tree', true],
    ['a sign-in page only', m([], { surfaces: { entry: { layout: 'storefront' }, desk: { layout: 'console' } }, pages: [{ id: 'sign-in', surface: 'entry' }, { id: 'today', surface: 'desk' }], auth: { signInPage: 'sign-in' } }), 'featureGrid', false],
    ['a public home', m([], { surfaces: { entry: { layout: 'storefront', access: 'public' } }, pages: [{ id: 'home', surface: 'entry' }, { id: 'sign-in', surface: 'entry' }], auth: { signInPage: 'sign-in' } }), 'featureGrid', true],
    ['a public home (motion)', m([], { surfaces: { entry: { layout: 'storefront', access: 'public' } }, pages: [{ id: 'home', surface: 'entry' }, { id: 'sign-in', surface: 'entry' }], auth: { signInPage: 'sign-in' } }), 'splitText', true],
    ['a customer area', m([], { surfaces: { entry: { layout: 'storefront', access: 'public' }, me: { layout: 'account', access: 'MEMBER' } }, pages: [{ id: 'sign-in', surface: 'entry' }, { id: 'my-classes', surface: 'me' }], auth: { signInPage: 'sign-in' } }), 'priceTable', true],
    ['a customer area (motion)', m([], { surfaces: { entry: { layout: 'storefront', access: 'public' }, me: { layout: 'account', access: 'MEMBER' } }, pages: [{ id: 'sign-in', surface: 'entry' }, { id: 'my-classes', surface: 'me' }], auth: { signInPage: 'sign-in' } }), 'splitText', false],
    ['no account features', m([]), 'accountSettings', false],
    ['no workspaces', m([]), 'members', false],
    ['the frame drawn (asked)', m([]), 'dualSide', false],
  ];
  for (const [what, manifest, el, want] of unlocks) if (usableElements(manifest)(el) !== want) fail(`${what}: ${el} should ${want ? '' : 'not '}be usable`);
  if (!usableElements(m([]), ['dualSide', 'map'])('map')) fail('an element asked for is usable whatever the data');
  if (!usableElements({ backend: { entities: [], auth: { invite: false } } })('sessions')) fail('an app with account features has the sessions element');
  if (!usableElements(m([{ model: 'Task', fields: { title: 'string' } }]), [], { stateful: true })('board')) fail('a board is usable when records move through states');
  // the check on a section's `uses`
  const usable = usableElements(m([{ model: 'Appointment', fields: { startsAt: 'datetime', kind: { values: ['CHECK', 'CLEAN'] } } }]));
  const says = (uses: string[], o: { staff?: boolean } = {}) => usesProblems('s', uses, usable, o).join(' | ');
  const cases: [string[], RegExp | null, { staff?: boolean }?][] = [
    [['slotPicker', 'calendar'], null], [['wizard', 'steps'], null], [['schedule'], null],
    [['navLinks'], /header or footer/], [['kanban'], /did you mean "board"/], [['timeSlots'], /did you mean "slotPicker"/], [['SlotPicker'], /did you mean "slotPicker"/],
    [['map'], /no places/], [['testimonials'], /public and customer pages/], [['timeline'], /"activityLog"/, { staff: true }], [['form'], /plain markup/],
    [['qwertyuiop'], /name one from <elements>/], [['board', 'board'], /twice/], [['route'], /the one for that is "map", which this app can't use \(the data model keeps no places/],
  ];
  for (const [uses, want, o] of cases) {
    const got = says(uses, o);
    if (want ? !want.test(got) : got) fail(`uses ${JSON.stringify(uses)}: got "${got || 'ok'}"${want ? `, want ${want}` : ''}`);
  }
  console.log(bad ? `${bad} failed` : `all passed: ${kit.length} elements in ${ELEMENT_JOBS.length} jobs and the chrome, ${unlocks.length} unlock rules, ${cases.length} uses checks`);
  process.exit(bad ? 1 : 0);
}
