/**
 * The view compiler on the real specs:
 *   - VOLT's manifest-owned screens compile to the expected code (spot checks of templates,
 *     conditions, escaping, hooks, routes, chrome and the 404);
 *   - planning twice gives identical bytes;
 *   - the view files match their recorded fingerprints (golden/volt.views.json) — after an
 *     intended change to the compiler or to VOLT's views, rerun with `--update`;
 *   - apps without views (ShopCart, NORDE, booking) get no view code, and nothing imports the
 *     view runtime.
 *
 *   bun test/app/views.ts [--update]
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { planApp } from '../../src/app/pipeline';

const UPDATE = process.argv.includes('--update');
const GOLDEN = join(import.meta.dir, 'golden', 'volt.views.json');
let failed = 0;
let passed = 0;

function check(ok: boolean, name: string, detail = '') {
  if (ok) passed++;
  else failed++;
  console.log(`  ${ok ? '✓' : '✗'} ${name}${!ok && detail ? `\n      ${detail}` : ''}`);
}

function plan(app: string): Map<string, string> {
  const p = planApp(app);
  if (!('files' in p) || p.diagnostics.errors.length) {
    console.log(`✗ ${app} does not plan cleanly:\n${p.diagnostics.format()}`);
    process.exit(1);
  }
  return new Map(p.files.map((f) => [f.path, f.contents]));
}

/** Each needle appears in the planned file. */
function contains(files: Map<string, string>, path: string, name: string, needles: string[]) {
  const text = files.get(path);
  if (text === undefined) return check(false, name, `${path} was not generated`);
  const missing = needles.filter((x) => !text.includes(x));
  check(!missing.length, name, `${path} lacks: ${missing.map((x) => JSON.stringify(x)).join(', ')}`);
}

const isViewFile = (p: string) => p.includes('/app-gen/views/');
const isRoute = (p: string) => p.startsWith('web/src/app/') && /\/(page|layout|not-found)\.tsx$/.test(p);

console.log('VOLT compiles its own screens');
const volt = plan('volt');
const PAGES = 'web/src/app-gen/views/pages';
const CHROME = 'web/src/app-gen/views/chrome';

contains(volt, `${PAGES}/schedule.tsx`, 'a client page with grouped days, role checks and number conditions', [
  "'use client'",
  'byDay(list.rows, "startsAt")',
  'can(v, ["MEMBER"]) && num($s?.spotsLeft) > num(0)',
  '{fmt.time($s?.startsAt)}',
  '<ViewLink href={"/sign-in"} next',
]);
contains(volt, `${PAGES}/join.tsx`, 'the join wizard: steps, typed form values, exclusive conditions', [
  'useWizard(',
  '{fmt.money(w.values.plan?.priceCents)}',
  // every element carries its place in the manifest (data-studio): the wizard's step 2, child 4
  '(w.values.plan != null) ? (',
  '<span data-studio="pages/join/view/0/children/1/steps/2/children/4/children/0">',
  '{"Pay "}',
  '(w.values.plan == null) ? <span data-studio="pages/join/view/0/children/1/steps/2/children/4/children/1">{"Pick a plan above"}</span> : null',
]);
contains(volt, `${PAGES}/join.tsx`, 'literal text is escaped, never spliced in raw', [`"You're in. Let's train."`]);
contains(volt, 'web/src/app/(site)/schedule/page.tsx', 'the route is a server component with static metadata', [
  "import { ScheduleView } from '@/app-gen/views/pages/schedule';",
  'export const metadata: Metadata = { title: "Schedule" };',
  '<Suspense>',
]);
contains(volt, 'web/src/app/(member)/layout.tsx', "a surface's layout is its own chrome", ['<MemberChrome>{children}</MemberChrome>']);
contains(volt, `${CHROME}/member.tsx`, 'the member chrome: account menu, unread count, gate', [
  '<ViewMenu label={"Account"}',
  'fmt.text(v.user?.firstName)',
  'const n = useUnread();',
  '<SurfaceGuard surface="member">',
]);
contains(volt, 'web/src/app/not-found.tsx', "the 404 sits in the public surface's chrome", ['<SiteChrome><NotFoundView /></SiteChrome>']);
contains(volt, 'web/src/app-gen/spec.ts', 'view pages are marked in the SPEC (record pages and the bell still resolve)', ['"view": true']);

const viewFiles = [...volt.keys()].filter(isViewFile);
check(viewFiles.length === 30, `30 view files (26 pages, 3 chrome, the 404) — got ${viewFiles.length}`);
const pages = viewFiles.filter((p) => p.startsWith(`${PAGES}/`));
const noClient = pages.filter((p) => !volt.get(p)!.startsWith("'use client'"));
check(!noClient.length, "every page view is a client component ('use client' first)", noClient.join(', '));

console.log('\nDeterminism');
const again = plan('volt');
const differ = [...new Set([...volt.keys(), ...again.keys()])].filter((p) => volt.get(p) !== again.get(p));
check(!differ.length, 'planning VOLT twice gives identical files', differ.slice(0, 5).join(', '));

console.log('\nFingerprints (golden/volt.views.json)');
const prints: Record<string, string> = {};
for (const p of [...volt.keys()].filter((x) => isViewFile(x) || isRoute(x)).sort()) {
  prints[p] = createHash('sha256').update(volt.get(p)!).digest('hex').slice(0, 16);
}
if (UPDATE || !existsSync(GOLDEN)) {
  mkdirSync(dirname(GOLDEN), { recursive: true });
  writeFileSync(GOLDEN, JSON.stringify(prints, null, 2) + '\n');
  console.log(`  ↻ recorded ${Object.keys(prints).length} fingerprints`);
} else {
  const golden = JSON.parse(readFileSync(GOLDEN, 'utf8')) as Record<string, string>;
  const changed = Object.keys(prints).filter((p) => golden[p] !== undefined && golden[p] !== prints[p]);
  const added = Object.keys(prints).filter((p) => golden[p] === undefined);
  const removed = Object.keys(golden).filter((p) => prints[p] === undefined);
  const lines = [...changed.map((p) => `changed ${p}`), ...added.map((p) => `new ${p}`), ...removed.map((p) => `gone ${p}`)];
  check(!lines.length, `${Object.keys(prints).length} view and route files match`, `${lines.join('\n      ')}\n      (intended? rerun with --update)`);
}

console.log('\nApps without views are untouched');
for (const app of ['shopcart', 'norde', 'booking']) {
  const files = plan(app);
  const views = [...files.keys()].filter(isViewFile);
  const importers = [...files].filter(([p, text]) => !p.endsWith('view-runtime.tsx') && text.includes('view-runtime')).map(([p]) => p);
  check(!views.length && !importers.length, `${app}: no view files, nothing imports the view runtime`, [...views, ...importers].slice(0, 5).join(', '));
}

console.log(`\n${failed ? '✗' : '✓'} views: ${passed}/${passed + failed} checks passed`);
process.exit(failed ? 1 : 0);
