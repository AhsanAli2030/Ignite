/**
 * The reference pack: everything the Builder needs to write generator inputs, put straight into its
 * system prompt (cached across turns) so it never spends turns reading. Assembled from the live
 * files at start, so it can't drift from the generator:
 *   - docs/app-spec/FORMAT.md and ELEMENTS.md in full (the contract and the element props)
 *   - the complete small example specs/booking
 *   - exact excerpts of the golden TIDEMARK spec (design, menus, pages, an entity, scopes, a workflow,
 *     the head of each seed file)
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { WIDGETS } from '../../../tools/modctl/src/app/views/widgets.ts';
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

/** FORMAT.md with the colours and fonts of its examples masked: they were real apps' designs. */
function maskDesign(text: string): string {
  return text
    .replace(/#[0-9A-Fa-f]{6}\b|#[0-9A-Fa-f]{3}\b/g, '#RRGGBB')
    .replace(/("(?:heading|body|font)"\s*:\s*)"[a-z0-9-]+"/g, '$1"<font key>"');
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
  const files = ['booking.manifest.json', ...readdirSync(path.join(dir, 'workflows')).map((f) => `workflows/${f}`)];
  return files.map((f) => block(`specs/booking/${f}`, read(dir, f), 'json')).join('\n\n');
}

function tidemark(root: string): string {
  const m = json(root, 'specs/tidemark/tidemark.manifest.json');
  if (!m) return '';
  const pages = (m.frontend?.pages ?? []) as { id: string }[];
  const pick = (id: string) => pages.find((p) => p.id === id);
  const entity = (m.backend?.entities ?? []).find((e: { model: string }) => e.model === 'WorkItem');
  const parts = [
    block('manifest → app', pretty(m.app), 'json'),
    block('manifest → backend.roles / groups / scopes / settings', pretty({ roles: m.backend?.roles, groups: m.backend?.groups, scopes: m.backend?.scopes, settings: m.backend?.settings }), 'json'),
    block('manifest → backend.entities[WorkItem] (one entity, every field kind)', pretty(entity), 'json'),
    // no theme, brand or design block: the look of every app is its own
    block('manifest → frontend.auth / surfaces / navbar / menus (structure only)', pretty(structural({ auth: { ...m.frontend?.auth, demoAccounts: undefined }, surfaces: m.frontend?.surfaces, navbar: m.frontend?.navbar, menus: m.frontend?.menus })), 'json'),
    block('manifest → frontend.pages[home] (a dashboard view — structure only, classes removed)', pretty(structural(pick('home'))), 'json'),
    block('manifest → frontend.pages[items] (a list page — structure only)', pretty(structural(pick('items'))), 'json'),
    block('manifest → frontend.pages[item] (a record page — structure only)', pretty(structural(pick('item'))), 'json'),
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
    read(root, 'docs/app-spec/ELEMENTS.md'),
    '## A complete small example: specs/booking',
    booking(root),
    '## Golden example excerpts: specs/tidemark (a full, passing app — its structure and standard only; its look is deliberately left out)',
    tidemark(root),
  ].join('\n\n');
  return { text, tokens: Math.round(text.length / 4) };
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
  return [
    '# Reference: the data model (FORMAT.md §1–3) — everything you need is here',
    formatPart(root, 1, 4),
    '## Example: specs/booking backend',
    block('booking → backend', pretty(booking?.backend), 'json'),
    '## Example: one rich entity from specs/tidemark (data keys only matter now)',
    block('tidemark → backend.roles / scopes', pretty({ roles: m?.backend?.roles, scopes: m?.backend?.scopes }), 'json'),
    block('tidemark → backend.entities[WorkItem]', pretty((m?.backend?.entities ?? []).find((e: { model: string }) => e.model === 'WorkItem')), 'json'),
  ].join('\n\n');
}

/** The Spec stage's workflows agent: the workflow, step and expression parts of the format. */
export function workflowPack(root: string): string {
  return [
    '# Reference: workflows, steps and expressions (FORMAT.md §5–8) — everything you need is here',
    formatPart(root, 5, 9),
    '## Example: specs/booking workflows',
    booking(root).split('\n\n').filter((b) => b.includes('workflows/')).join('\n\n'),
    '## Example: specs/tidemark workflows',
    block('workflows/work-item.workflow.json (lifecycle + procedures)', read(root, 'specs/tidemark/workflows/work-item.workflow.json'), 'json'),
    block('workflows/registration.workflow.json (sign-up)', read(root, 'specs/tidemark/workflows/registration.workflow.json'), 'json'),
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

/** HAVEN, the kit-elements reference app, with every class and look taken out: structure only. */
function haven(root: string, ids: string[]): string {
  const m = json(root, 'specs/haven/haven.manifest.json');
  if (!m) return '';
  const pages = (m.frontend?.pages ?? []) as { id: string }[];
  return ids
    .map((id) => pages.find((p) => p.id === id))
    .filter(Boolean)
    .map((p) => block(`haven → frontend.pages[${(p as { id: string }).id}] (structure only)`, pretty(structural(p)), 'json'))
    .join('\n\n');
}

/**
 * The Spec stage's screens agent: how an app's areas, navigation, menus, pages and labels are written, and the
 * entities' access and presentation keys — so it plans every page and the way around them, never their markup.
 */
export function screensPack(root: string): string {
  const m = json(root, 'specs/haven/haven.manifest.json');
  const fe = m?.frontend ?? {};
  const surfaces = Object.fromEntries(Object.entries((fe.surfaces ?? {}) as Record<string, Record<string, unknown>>).map(([k, s]) => [k, { ...s, chrome: undefined }]));
  return [
    '# Reference: the frontend\'s shell (FORMAT.md §4) — everything you need is here',
    maskDesign(formatPart(root, 4, 5).split(/^### 4\.1 /m)[0].trim()),
    ...['4.1', '4.2', '4.3', '4.6'].map((n) => maskDesign(formatSection(root, n))),
    entityKeys(root),
    '## Example: HAVEN\'s shell (structure only; each area\'s header and footer is designed in the build)',
    block('haven → frontend.auth / surfaces / navbar / menus', pretty(structural({ auth: { ...fe.auth, demoAccounts: undefined }, surfaces, navbar: fe.navbar, menus: fe.menus })), 'json'),
    block('haven → frontend.labels', pretty(fe.labels ?? {}), 'json'),
    block('haven → frontend.pages (id · surface · path)', (fe.pages ?? []).map((p: { id: string; surface: string; path: string }) => `${p.id} · ${p.surface} · ${p.path}`).join('\n')),
  ].join('\n\n');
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
function elementsForPages(root: string): string {
  const text = read(root, 'docs/app-spec/ELEMENTS.md')
    .split(/(?=^## )/m)
    .filter((s) => !/^## (Why elements exist|Where the elements are used|Adding an element|What every element guarantees)\b/.test(s))
    .join('');
  const paras = minifyJson(text).split(/\n{2,}/);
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
export function pagesPack(root: string): string {
  const m = json(root, 'specs/haven/haven.manifest.json');
  const fe = m?.frontend ?? {};
  return minifyJson([
    '# Reference pack for writing pages — everything you need is here. Do not ask for files.',
    '## docs/app-spec/FORMAT.md §1 (conventions)',
    formatPart(root, 1, 2),
    '## docs/app-spec/FORMAT.md §4 (the frontend — example colours and fonts are masked: the app has its own look)',
    maskDesign(formatPart(root, 4, 5)).replace(/^### 4\.5 [\s\S]*?(?=^### 4\.6 )/m, ''),
    entityKeys(root),
    '## docs/app-spec/FORMAT.md §7 (expressions, predicates and templates)',
    formatPart(root, 7, 8),
    '## docs/app-spec/ELEMENTS.md (the kit elements and their props)',
    elementsForPages(root),
    '## Examples: HAVEN, built from kit elements (structure only — classes and looks removed)',
    block('haven → frontend.surfaces (each area\'s chrome)', pretty(structural(fe.surfaces)), 'json'),
    block('haven → frontend.views.listingCard (a fragment with params)', pretty(structural(fe.views?.listingCard)), 'json'),
    haven(root, ['home', 'login', 'host-reservations', 'host-reservation', 'ops-dashboard']),
  ].join('\n\n'));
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
  return [
    '# Reference: the look (FORMAT.md §4 and §4.7) — everything you need is here',
    maskDesign(formatPart(root, 4, 5).split(/^### 4\.1 /m)[0].trim()),
    maskDesign(formatSection(root, '4.7')),
    restyle,
    '## Kit elements: their variants and parts (the keys of design.elements presets)',
    kit,
    `## Fonts: the keys design.typography and theme.font take\n${supportedFonts(root).join(', ')}`,
  ].join('\n\n');
}

