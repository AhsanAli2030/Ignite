/**
 * `modctl doctor <module>` — validate a manifest against the current tree without
 * changing anything: every files glob matches ≥1 template file, every `uses` lib
 * is in the catalog, and every pin's target file exists under apps/. Exit non-zero
 * on any problem.
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import fg from 'fast-glob';
import { resolveManifest, isDefModule, listSharedNames, fgGlob, TEMPLATE, APPS } from '../manifests';

export async function runDoctor(name: string): Promise<number> {
  const manifest = await resolveManifest(name);
  const isDef = isDefModule(name);
  const ok: string[] = [];
  const problems: string[] = [];

  // 1. Files: an authored module's globs must resolve under template/. A
  //    generated module's files come from `generate` (its def was already
  //    validated by resolveManifest), so there's nothing to check under template/.
  if (isDef) {
    ok.push(`def valid — ${manifest.files.length} generated file glob(s)`);
  } else {
    for (const glob of manifest.files) {
      const hits = fg.sync(fgGlob(glob), { cwd: TEMPLATE, dot: true }).length;
      if (hits === 0) problems.push(`files glob matches nothing under template/: ${glob}`);
      else ok.push(`files ${glob} → ${hits}`);
    }
  }

  // 2. Every declared shared lib exists in the catalog.
  const shared = new Set(listSharedNames());
  for (const use of manifest.uses) {
    if (shared.has(use)) ok.push(`uses ${use}`);
    else problems.push(`uses unknown shared lib: ${use}`);
  }

  // 3. Every pin's target file exists under apps/ (chassis files, so present
  //    whether or not the module itself is installed).
  const targets = new Set<string>();
  if (manifest.pins.apiModules?.length) targets.add('api/src/app.module.ts');
  if (manifest.pins.nav?.length) targets.add('web/src/config/modules.registry.ts');
  if (manifest.pins.seed?.length) targets.add('api/prisma/seed.ts');
  if (manifest.pins.roles?.length) targets.add('api/prisma/schema/auth.prisma');
  for (const pin of manifest.pins.identity ?? []) targets.add(pin.schema);
  for (const pin of manifest.pins.env ?? []) targets.add(`${pin.scope}/.env.example`);
  for (const target of targets) {
    if (existsSync(join(APPS, target))) ok.push(`pin target ${target}`);
    else problems.push(`pin target missing under apps/: ${target}`);
  }

  console.log(`doctor ${name}`);
  for (const line of ok) console.log(`  ok   ${line}`);
  for (const line of problems) console.log(` FAIL  ${line}`);
  console.log(problems.length === 0 ? '\nOK' : `\n${problems.length} PROBLEM(S)`);
  return problems.length === 0 ? 0 : 1;
}
