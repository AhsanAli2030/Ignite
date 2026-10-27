/**
 * pruneChassis (src/app/prune.ts) on a small fake base project and app:
 *   - keeps what the generated code imports (tsconfig aliases and relative imports, transitively)
 *   - deletes untouched base files nothing imports, and base screens under web/src/app
 *   - an import named only in a comment does not count
 *   - keeps *.d.ts, globals.css and files changed since the copy (with what they import)
 *   - restores a base file the kit imports but the project lacks
 *   - check mode reports and touches nothing; a broken closure deletes nothing
 *
 *   bun test/app/prune.ts
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { EmitFile } from '../../src/gen/def';
import { pruneChassis } from '../../src/app/prune';

const TMP = new URL('./.tmp/prune', import.meta.url).pathname;
const BASE = join(TMP, 'apps');
const ROOT = join(TMP, 'project');

let failures = 0;
function check(label: string, ok: boolean, detail = ''): void {
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${ok || !detail ? '' : ` — ${detail}`}`);
  if (!ok) failures++;
}
const put = (root: string, rel: string, text: string) => {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), text);
};
const has = (rel: string) => existsSync(join(ROOT, rel));

const BASE_FILES: Record<string, string> = {
  'web/tsconfig.json': JSON.stringify({ compilerOptions: { paths: { '@/*': ['./src/*'] } } }),
  'web/src/app/page.tsx': "import { Hero } from '@/components/hero';\nexport default Hero;\n",
  'web/src/app/login/page.tsx': 'export default function Login() { return null; }\n',
  'web/src/app/globals.css': 'body{}\n',
  'web/src/components/hero.tsx': 'export const Hero = 1;\n',
  'web/src/components/ui/button.tsx': "import { cn } from '@/lib/utils';\nexport const Button = cn;\n",
  'web/src/components/ui/card.tsx': "import { cn } from '../../lib/utils';\nexport const Card = cn;\n",
  'web/src/components/ui/table.tsx': 'export const Table = 1;\n',
  'web/src/components/ui/unused.tsx': 'export const Unused = 1;\n',
  'web/src/components/charts/donut.tsx': "import { palette } from './palette';\nexport const Donut = palette;\n",
  'web/src/components/charts/palette.ts': 'export const palette = 1;\n',
  'web/src/components/restore-me.ts': 'export const R = 1;\n',
  'web/src/lib/utils.ts': 'export const cn = 1;\n',
  'web/src/lib/only-in-a-comment.ts': 'export const C = 1;\n',
  'web/src/lib/registry.ts': "import { Hero } from '@/components/hero';\nimport { nav } from './nav';\nexport const r = [Hero, nav];\n",
  'web/src/lib/nav.ts': 'export const nav = 1;\n',
  'web/src/types/env.d.ts': 'declare const X: number;\n',
};
const PLAN: EmitFile[] = [
  { path: 'web/src/app/(shop)/page.tsx', contents: "import { PageRenderer } from '@/appkit';\nexport default PageRenderer;\n" },
  { path: 'web/src/app/layout.tsx', contents: "import '@/app-gen/design.css';\nexport default 1;\n" },
  { path: 'web/src/app-gen/design.css', contents: '.ds{}\n' },
  { path: 'web/src/appkit/index.ts', contents: "export { PageRenderer } from './page';\n" },
  {
    path: 'web/src/appkit/page.tsx',
    contents: [
      "import { Button } from '@/components/ui/button';",
      "import { Card } from '@/components/ui/card';",
      "import { Table } from '@/components/ui/table';",
      "import { Donut } from '@/components/charts/donut';",
      "import { R } from '@/components/restore-me';",
      "// import { C } from '@/lib/only-in-a-comment';",
      'export const PageRenderer = [Button, Card, Table, Donut, R];',
      '',
    ].join('\n'),
  },
];

function setup(o: { changeRegistry?: boolean } = {}) {
  rmSync(TMP, { recursive: true, force: true });
  for (const [rel, text] of Object.entries(BASE_FILES)) put(BASE, rel, text);
  cpSync(BASE, ROOT, { recursive: true });
  rmSync(join(ROOT, 'web/src/components/restore-me.ts'));
  if (o.changeRegistry) put(ROOT, 'web/src/lib/registry.ts', "import { nav } from './nav';\nexport const r = [nav]; // changed\n");
  for (const f of PLAN) put(ROOT, f.path, f.contents);
}

console.log('\ncheck mode');
setup({ changeRegistry: true });
const dry = pruneChassis(ROOT, PLAN, { check: true, chassisDir: BASE });
const expected = ['web/src/app/login/page.tsx', 'web/src/app/page.tsx', 'web/src/components/hero.tsx', 'web/src/components/ui/unused.tsx', 'web/src/lib/only-in-a-comment.ts'];
check('reports the unused base files', JSON.stringify(dry.pruned) === JSON.stringify(expected), dry.pruned.join(', '));
check('reports the missing import to restore', dry.restored.join() === 'web/src/components/restore-me.ts', dry.restored.join(', '));
check('reports the changed base file it keeps', dry.kept.join() === 'web/src/lib/registry.ts', dry.kept.join(', '));
check('deletes and restores nothing', has('web/src/components/ui/unused.tsx') && !has('web/src/components/restore-me.ts'));

console.log('\nprune');
pruneChassis(ROOT, PLAN, { chassisDir: BASE });
check('deletes the unused base files', expected.every((p) => !has(p)));
check('keeps alias, relative and transitive imports', ['web/src/components/ui/button.tsx', 'web/src/components/ui/card.tsx', 'web/src/lib/utils.ts', 'web/src/components/charts/palette.ts'].every(has));
check('an import in a comment does not keep a file', !has('web/src/lib/only-in-a-comment.ts'));
check('keeps *.d.ts and globals.css', has('web/src/types/env.d.ts') && has('web/src/app/globals.css'));
check('keeps a changed file and what it imports', has('web/src/lib/registry.ts') && has('web/src/lib/nav.ts'));
check('restores the missing import from the base project', readFileSync(join(ROOT, 'web/src/components/restore-me.ts'), 'utf8') === BASE_FILES['web/src/components/restore-me.ts']);
check('removes the folders it empties', !existsSync(join(ROOT, 'web/src/app/login')));
check('keeps the generated files', PLAN.every((f) => has(f.path)));
const again = pruneChassis(ROOT, PLAN, { chassisDir: BASE });
check('a second run has nothing to do', again.pruned.length === 0 && again.restored.length === 0, JSON.stringify(again));

console.log('\nfresh (app:create): no byte check');
setup({ changeRegistry: true });
const fresh = pruneChassis(ROOT, PLAN, { fresh: true, chassisDir: BASE });
check('an unreachable file goes even if it differs from the base', fresh.pruned.includes('web/src/lib/registry.ts') && !has('web/src/lib/registry.ts'));

console.log('\nguard');
setup();
rmSync(join(ROOT, 'web/src/appkit/index.ts'));
const broken = pruneChassis(ROOT, PLAN.filter((f) => f.path !== 'web/src/appkit/index.ts'), { chassisDir: BASE });
check('appkit unreachable → nothing deleted, a warning', broken.pruned.length === 0 && broken.warnings.some((w) => w.includes('prune skipped')) && has('web/src/components/ui/unused.tsx'), JSON.stringify(broken.warnings));

rmSync(TMP, { recursive: true, force: true });
console.log(`\n${failures ? '✗' : '✓'} prune: ${failures} failure(s)`);
process.exit(failures ? 1 : 0);
