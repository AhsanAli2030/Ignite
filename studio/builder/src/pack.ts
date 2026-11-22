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
  ].join('\n\n'));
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

/**
 * Which kit elements an app can use at all, from its records and areas. The rest keep their line in the catalog and lose their
 * full reference: nobody writing pages for a salon needs the map's. One rule per element that depends on something; anything
 * not named here is always there.
 */
export function usableElements(manifest: { backend?: { entities?: unknown[]; capabilities?: Record<string, unknown>; chat?: unknown }; frontend?: { surfaces?: Record<string, { layout?: string }>; labels?: { states?: Record<string, unknown> } } } | null | undefined, asked: Iterable<string> = []): (el: string) => boolean {
  // a manifest names an entity `model`; older callers passed `name`
  const entities = ((manifest?.backend?.entities ?? []) as { name?: string; model?: string; fields?: Record<string, unknown>; attachments?: unknown }[]).map((e) => ({ ...e, name: e.model ?? e.name }));
  const fields = new Set(entities.flatMap((e) => Object.keys(e.fields ?? {}).map((f) => f.toLowerCase())));
  const types = JSON.stringify(entities.map((e) => e.fields));
  const has = (re: RegExp) => [...fields].some((f) => re.test(f));
  const areas = Object.values(manifest?.frontend?.surfaces ?? {});
  const outward = areas.some((s) => s.layout !== 'console');
  const stays = !!manifest?.backend?.capabilities?.stays || entities.some((e) => /^(stay|booking|reservation)$/i.test(e.name ?? ''));
  const when: Record<string, boolean> = {
    map: has(/^(lat|latitude|lng|longitude)$/),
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
    board: /"values"/.test(types) || Object.keys(manifest?.frontend?.labels?.states ?? {}).length > 0,
    // a plan needs a record with a start and an end
    gantt: entities.some((e) => Object.values(e.fields ?? {}).filter((f) => typeof f === 'string' && /^date(time)?\b/.test(f)).length >= 2),
  };
  for (const el of ['splitText', 'marquee', 'countUp', 'imageReveal', 'pattern', 'grain', 'gradientField', 'imageCompare', 'shaderField', 'featureGrid', 'ctaBand', 'priceTable', 'compareTable', 'testimonials', 'teamGrid', 'logoWall', 'timeline']) when[el] = outward;
  // the families (signature pad, player, seat plan …) are long references: a writer gets one when the person asked for
  // what it does (`asked`, from the Brief's components), or when a field of the kind it shows is in the data model
  const want = new Set(asked);
  const kind = (k: string) => new RegExp(`"${k}(\\?|\\[\\]|"|!|=)`).test(types);
  const byKind: Record<string, boolean> = {
    signaturePad: kind('signature'),
    mediaPlayer: kind('video') || kind('audio'),
    pdfViewer: kind('pdf'),
    codeEditor: kind('source'),
    colorPicker: kind('color'),
    formBuilder: kind('form'),
    formRenderer: kind('form'),
    recurrence: kind('recurrence'),
    sketch: false,
  };
  for (const el of Object.keys(FAMILY_WIDGETS)) when[el] = want.has(el) || !!byKind[el];
  return (el) => when[el] !== false;
}

function elementsForPages(root: string, usable: (el: string) => boolean = () => true): string {
  sectionPropsSaid = false;
  const text = maskDesign(read(root, 'docs/app-spec/ELEMENTS.md'))
    .split(/(?=^## )/m)
    .filter((s) => !/^## (Why elements exist|Where the elements are used|Adding an element|What every element guarantees)\b/.test(s))
    .map((s) => (s.startsWith('## Reference') ? s.split(/(?=^### `)/m).filter((part) => { const name = /^### `(\w+)`/.exec(part)?.[1]; return !name || usable(name); }).map(sharedSectionProps).join('') : s))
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
  const packs: Record<string, string> = { reference: referencePack(root).text, data: dataPack(root), workflows: workflowPack(root), screens: screensPack(root), pages: pagesPack(root), design: designPack(root) };
  let bad = 0;
  for (const [name, text] of Object.entries(packs)) {
    const hits = LEAKS.map(([what, re]) => [what, [...text.matchAll(re)].map((m) => m[0])] as const).filter(([, h]) => h.length);
    bad += hits.length;
    console.log(`${hits.length ? '✗' : '✓'} ${name.padEnd(10)} ${Math.round(text.length / 4)} tokens${hits.map(([what, h]) => `\n    ${what}: ${h.length} (${[...new Set(h)].slice(0, 5).join(', ')})`).join('')}`);
  }
  process.exit(bad ? 1 : 0);
}
