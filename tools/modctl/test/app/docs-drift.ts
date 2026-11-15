/**
 * Docs that state facts about the code must agree with it (S11 in the any-app plan):
 *
 * - the number of kit elements in ELEMENTS.md's catalog, CLAUDE.md and FORMAT.md equals `WIDGET_ELS.length`;
 * - every element in `widgets.ts` has a row in ELEMENTS.md's catalog table, and every row names a real element;
 * - FORMAT.md's trigger-depth figure matches the runtime's limit.
 *
 *   bun test/app/docs-drift.ts
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { WIDGET_ELS } from '../../src/app/views/widgets';

const REPO = join(import.meta.dir, '..', '..', '..', '..');
const read = (rel: string) => readFileSync(join(REPO, rel), 'utf8');
const problems: string[] = [];
const n = WIDGET_ELS.length;

const elements = read('docs/app-spec/ELEMENTS.md');
const said = /^(\d+) elements\. The simple tier/m.exec(elements)?.[1];
if (Number(said) !== n) problems.push(`ELEMENTS.md says "${said} elements", widgets.ts has ${n}`);
const catalog = elements.slice(elements.indexOf('## The catalog'), elements.indexOf('## Using an element'));
const rows = [...catalog.matchAll(/^\| \d+ \| `([A-Za-z]+)`(?: \/ `([A-Za-z]+)`)?/gm)].flatMap((m) => [m[1], m[2]].filter(Boolean) as string[]);
// `choice` (+ `multiple`) is a view node the catalog lists beside the elements
const listed = new Set(rows.filter((r) => r !== 'choice'));
for (const w of WIDGET_ELS) if (!listed.has(w)) problems.push(`ELEMENTS.md's catalog has no row for \`${w}\``);
for (const r of listed) if (!(WIDGET_ELS as readonly string[]).includes(r)) problems.push(`ELEMENTS.md's catalog lists \`${r}\`, which widgets.ts doesn't have`);

const claude = /(\d+) reusable, professional UI elements/.exec(read('CLAUDE.md'))?.[1];
if (Number(claude) !== n) problems.push(`CLAUDE.md says ${claude} elements, widgets.ts has ${n}`);
const format = read('docs/app-spec/FORMAT.md');
const formatN = /One of the (\d+) \*\*kit elements\*\*/.exec(format)?.[1];
if (Number(formatN) !== n) problems.push(`FORMAT.md says ${formatN} kit elements, widgets.ts has ${n}`);

const workflow = read('tools/modctl/runtime/api/platform/workflow.ts');
const depth = /MAX_DEPTH\s*=\s*(\d+)/.exec(workflow)?.[1];
const formatDepth = /caps nesting at depth (\d+)/.exec(format)?.[1];
if (!depth || !formatDepth) problems.push('could not read the trigger depth from workflow.ts or FORMAT.md §8');
else if (depth !== formatDepth) problems.push(`FORMAT.md says the runtime caps nesting at depth ${formatDepth}, workflow.ts allows ${depth}`);

for (const p of problems) console.log(`  ✗ ${p}`);
console.log(`\n${problems.length ? '✗' : '✓'} docs agree with the code (${n} elements)${problems.length ? `: ${problems.length} problem(s)` : ''}`);
process.exit(problems.length ? 1 : 0);
