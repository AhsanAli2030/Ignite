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
    block('manifest → frontend.theme / brand / design', pretty({ theme: m.frontend?.theme, brand: m.frontend?.brand, design: m.frontend?.design }), 'json'),
    block('manifest → frontend.auth / surfaces / navbar / menus', pretty({ auth: m.frontend?.auth, surfaces: m.frontend?.surfaces, navbar: m.frontend?.navbar, menus: m.frontend?.menus }), 'json'),
    block('manifest → frontend.pages[home] (a dashboard view)', pretty(pick('home')), 'json'),
    block('manifest → frontend.pages[items] (a list page)', pretty(pick('items')), 'json'),
    block('manifest → frontend.pages[item] (a record page)', pretty(pick('item')), 'json'),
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
    '## docs/app-spec/FORMAT.md (the spec format: the contract)',
    read(root, 'docs/app-spec/FORMAT.md'),
    `## Supported font keys for design.typography (heading/body): ${supportedFonts(root).join(', ')}`,
    '## docs/app-spec/ELEMENTS.md (the kit elements for pages and their props)',
    read(root, 'docs/app-spec/ELEMENTS.md'),
    '## A complete small example: specs/booking',
    booking(root),
    '## Golden example excerpts: specs/tidemark (a full, passing app — copy its shape and standard, never its content)',
    tidemark(root),
  ].join('\n\n');
  return { text, tokens: Math.round(text.length / 4) };
}
