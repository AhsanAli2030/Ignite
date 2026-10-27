/**
 * App mode's stale-file removal (writer + src/app/owner.ts): when the manifest stops producing a
 * file — a page, a surface, a kit file — app:gen deletes it, and nothing else:
 *   1. a removed page / surface layout / kit file is deleted, empty folders pruned
 *   2. base-project files (no banner) beside them are kept, silently
 *   3. another app's files are never touched
 *   4. files with the legacy module-style banner count as this app's (one-time transition)
 *   5. a legacy-stamped file the plan still emits is rewritten once, then skipped
 *   6. a re-run with the same plan writes and removes nothing
 *
 *   bun test/app/removal-app.ts
 */
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { stamp } from '../../src/gen/banner';
import type { EmitFile } from '../../src/gen/def';
import { writeOutputs } from '../../src/gen/writer';
import { appOwner } from '../../src/app/owner';

const TMP = new URL('./.tmp/removal-app', import.meta.url).pathname;
rmSync(TMP, { recursive: true, force: true });
mkdirSync(TMP, { recursive: true });

let failures = 0;
function check(label: string, ok: boolean, detail = ''): void {
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${ok || !detail ? '' : ` — ${detail}`}`);
  if (!ok) failures++;
}
const put = (rel: string, text: string) => {
  mkdirSync(dirname(join(TMP, rel)), { recursive: true });
  writeFileSync(join(TMP, rel), text);
};
const has = (rel: string) => existsSync(join(TMP, rel));

const APP = 'demo';
const app = (path: string): EmitFile => ({ path, contents: `export const x = ${JSON.stringify(path)};\n` });
const kit = (path: string): EmitFile => ({ ...app(path), shared: true });
const opts = { root: TMP, moduleName: APP, owner: appOwner(APP) };

const v1: EmitFile[] = [
  app('web/src/app/(shop)/page.tsx'),
  app('web/src/app/(shop)/layout.tsx'),
  app('web/src/app/(admin)/admin/page.tsx'),
  app('web/src/app/(admin)/layout.tsx'),
  app('web/src/app-gen/spec.ts'),
  kit('web/src/appkit/index.ts'),
  kit('web/src/appkit/old-widget.tsx'),
  app(`api/src/${APP}/${APP}.module.ts`),
];
writeOutputs(v1, opts);
// beside them: base-project files (no banner) and another app's files
put('web/src/app/globals.css', 'body{}\n');
put('web/src/app/(admin)/admin/notes.md', '# mine\n');
put('web/src/components/ui/button.tsx', 'export const Button = 1;\n');
put('web/src/app/(other)/page.tsx', stamp('export const o = 1;\n', { kind: 'app', app: 'other' }, 'web/src/app/(other)/page.tsx'));
put('api/src/other/other.module.ts', stamp('export const o = 1;\n', { kind: 'app', app: 'other' }, 'api/src/other/other.module.ts'));
// a file an earlier run stamped with the legacy module-style banner, no longer produced
put('web/src/app-gen/legacy.ts', stamp('export const l = 1;\n', APP, 'web/src/app-gen/legacy.ts'));

console.log('\nremove the admin surface and a kit file');
const v2 = v1.filter((f) => !f.path.includes('(admin)') && !f.path.endsWith('old-widget.tsx'));
const dry = writeOutputs(v2, { ...opts, check: true });
check('check mode lists the removals', dry.removed.length === 4, dry.removed.join(', '));
check('check mode deletes nothing', has('web/src/app/(admin)/layout.tsx'));
const r = writeOutputs(v2, opts);
check(
  'deletes the surface page + layout, the kit file and the legacy file',
  ['web/src/app/(admin)/admin/page.tsx', 'web/src/app/(admin)/layout.tsx', 'web/src/appkit/old-widget.tsx', 'web/src/app-gen/legacy.ts'].every((p) => r.removed.includes(p) && !has(p)),
  r.removed.join(', '),
);
check('keeps a hand-made file in the same folder (and so the folder)', has('web/src/app/(admin)/admin/notes.md'));
check('keeps base-project files', has('web/src/app/globals.css') && has('web/src/components/ui/button.tsx'));
check("never touches another app's files", has('web/src/app/(other)/page.tsx') && has('api/src/other/other.module.ts'));
check('stays quiet about base-project files under web/src/app', !r.warned.some((w) => w.includes('globals.css')), r.warned.join(' | '));

console.log('\nlegacy banner → app banner');
const p = 'web/src/app-gen/spec.ts';
put(p, stamp(v2.find((f) => f.path === p)!.contents, APP, p));
const once = writeOutputs(v2, opts);
check('a legacy-stamped file the plan emits is rewritten', once.written.includes(p), once.written.join(', '));
const twice = writeOutputs(v2, opts);
check('then nothing changes: 0 written, 0 removed', twice.written.length === 0 && twice.removed.length === 0, `${twice.written.join(', ')} / ${twice.removed.join(', ')}`);

rmSync(TMP, { recursive: true, force: true });
console.log(`\n${failures ? '✗' : '✓'} app removal: ${failures} failure(s)`);
process.exit(failures ? 1 : 0);
