/**
 * `modctl install <module> --root=<dir>` minus its database step: the part of
 * an install that decides whether two modules can share one project's files.
 * Generated modules go through the real `runGen` (what install itself calls);
 * authored ones through install.ts's own ensureShared → copyFiles → applyPins.
 *
 *   bun tools/modctl/test/edge/assembly/materialize.ts <module> <root>
 *
 * Prints `__TOUCHES_DB__=true|false` last, so the caller knows whether install
 * would have run prisma generate → push → seed next.
 */
import { applyPins } from '../../../src/codemod';
import { runGen } from '../../../src/commands/gen';
import { copyFiles } from '../../../src/copy';
import { isDefModule, moduleTouchesDb, resolveManifest, TEMPLATE } from '../../../src/manifests';
import { ensureShared } from '../../../src/shared';

const [name, root] = process.argv.slice(2);
if (!name || !root) throw new Error('usage: materialize.ts <module> <root>');

const manifest = await resolveManifest(name);
let code = 0;
if (isDefModule(name)) {
  code = await runGen(name, { root });
} else {
  const { copied } = await ensureShared(manifest.uses, { root });
  console.log(`  shared: ${copied.length ? `copied ${copied.join(', ')}` : 'all present'}`);
  const { files } = copyFiles(manifest.files, TEMPLATE, root);
  console.log(`  files:  copied ${files.length}`);
  const summary = applyPins(manifest.pins, { apps: root });
  for (const change of summary.changes) console.log(`  pin:    ${change}`);
  for (const w of summary.warnings) console.log(`  !       ${w}`);
}
console.log(`__TOUCHES_DB__=${moduleTouchesDb(manifest)}`);
process.exit(code);
