/**
 * `modctl doctor <module>` — validate a manifest against the current tree without
 * changing anything: every files glob matches ≥1 template file, every `uses` lib
 * is in the catalog, and every pin's target file exists under apps/. Exit non-zero
 * on any problem.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import fg from 'fast-glob';
import { loadDef } from '../gen/def';
import { loadDefaults } from '../gen/defaults';
import { loadWorkflows, normalizeWorkflows, validateWorkflows } from '../gen/workflow';
import { generate } from '../gen/gen';
import { stampedIntents } from './fill';
import { resolveManifest, isDefModule, listSharedNames, fgGlob, TEMPLATE, APPS } from '../manifests';

/** camelCase workflow name -> kebab file segment (`leaveApproval` ->
 *  `leave-approval`) — same rules as the emitters' own copies. */
function wfKebab(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

function stubName(kind: 'guard' | 'effect', action: string): string {
  return `${kind}${action.charAt(0).toUpperCase()}${action.slice(1)}`;
}

export async function runDoctor(name: string): Promise<number> {
  const manifest = await resolveManifest(name);
  const isDef = isDefModule(name);
  const ok: string[] = [];
  const warns: string[] = [];
  const problems: string[] = [];

  // 1. Files: an authored module's globs must resolve under template/. A
  //    generated module's files come from `generate` (its def was already
  //    validated by resolveManifest), so there's nothing to check under template/.
  if (isDef) {
    ok.push(`def valid — ${manifest.files.length} generated file glob(s)`);

    // 1b. Workflows: validate the JSON, and — when the [owned] seams file has
    //     already been scaffolded under apps/ — check every guard/effect the
    //     JSON now expects is actually exported there. Catches an annotation
    //     added AFTER first scaffold (the seams file is write-once, so the
    //     generator can't add the stub itself).
    const doc = loadWorkflows(name);
    if (doc) {
      try {
        const warnings = validateWorkflows(await loadDef(name), doc);
        for (const v of doc.ui ?? []) {
          ok.push(`ui variant ${v.entity} — ${v.roles}`);
        }
        for (const view of doc.views ?? []) {
          ok.push(`view ${view.route} — ${view.variants.length} variant(s)`);
        }
        for (const wf of normalizeWorkflows(doc)) {
          ok.push(`workflow ${wf.name} — ${wf.states.length} states, ${wf.transitions.length} transitions`);
          const expected = wf.transitions.flatMap((t) => [
            ...(t.guard ? [stubName('guard', t.action)] : []),
            ...(t.effect ? [stubName('effect', t.action)] : []),
          ]);
          const seamsPath = join(APPS, 'api', 'src', name, 'seams', `${wfKebab(wf.name)}.guards.ts`);
          if (expected.length > 0 && existsSync(seamsPath)) {
            const source = readFileSync(seamsPath, 'utf8');
            for (const stub of expected) {
              if (new RegExp(`export\\s+(async\\s+)?function\\s+${stub}\\b`).test(source)) {
                ok.push(`workflow seam ${stub}`);
              } else {
                problems.push(
                  `workflow seam missing: ${stub} not exported by apps/api/src/${name}/seams/${wfKebab(wf.name)}.guards.ts ` +
                    `(annotation added after scaffold? add the stub by hand)`,
                );
              }
            }
          }
        }
        // Same severity as `module:gen`: surfaced, never failing the run.
        for (const w of warnings) warns.push(`workflow: ${w}`);
      } catch (err) {
        problems.push(`workflow invalid: ${(err as Error).message}`);
      }
    }

    // 1b-ii. Intent drift: an English guard/effect can be reworded in the JSON
    //        long after its implementation was written. Nothing else notices —
    //        the code still compiles and the function quietly implements a
    //        sentence the module no longer claims. Compare each implementation's
    //        `@intent:` stamp against the current sentence.
    if (doc) {
      for (const wf of normalizeWorkflows(doc)) {
        const seamsPath = join(APPS, 'api', 'src', name, 'seams', `${wfKebab(wf.name)}.guards.ts`);
        if (!existsSync(seamsPath)) continue;
        const stamped = stampedIntents(seamsPath);
        for (const t of wf.transitions) {
          for (const [kind, sentence] of [['guard', t.guard], ['effect', t.effect]] as const) {
            if (!sentence) continue;
            const fn = stubName(kind, t.action);
            const was = stamped.get(fn);
            if (was === undefined) {
              warns.push(`intent unstamped: ${fn} — run \`modctl fill ${name} --stamp\` so drift can be detected`);
            } else if (was !== sentence) {
              problems.push(
                `intent drift: ${fn} implements "${was}" but ${name}.workflow.json now says "${sentence}"`,
              );
            }
          }
        }
      }
    }

    // 1c. Stale output: what `module:gen` would remove or flag. `check` mode
    //     classifies only — doctor stays read-only. Wrapped like the workflow
    //     block above: `generate` throws on a defaults/[gen] path collision,
    //     and doctor reports problems rather than crashing on them.
    try {
      const plan = await generate(name, { check: true });
      for (const rel of plan.removed) {
        warns.push(`stale [gen] file: ${rel} — \`module:gen ${name}\` will remove it`);
      }
      // Only the stray-file lines are forwarded — `plan.warned` also carries
      // def/workflow warnings this command already reports itself.
      for (const stray of plan.warned.filter((w) => w.includes('not [gen]-stamped'))) {
        warns.push(stray);
      }
    } catch (err) {
      problems.push(`generate failed: ${(err as Error).message}`);
    }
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

  // ── Shippable checklist (spec: 2026-08-03 roadmap, Phase B) ───────────────
  // A module is "shippable" when installing it yields a WORKING app: JSON
  // behaviour, defaults for every seam it declares, and seed fixtures.
  // Reported, never fatal — a module may legitimately still be in progress.
  const ship: string[] = [];
  if (isDef) {
    const def = await loadDef(name);
    const doc = loadWorkflows(name);
    const defaults = loadDefaults(name);
    const has = (suffix: string) => [...defaults.keys()].some((p) => p.endsWith(suffix));

    ship.push(`${doc ? 'yes' : 'no '} module JSON (workflows/ui/views)`);

    const webSeams = def.entities.flatMap((e) => e.seams ?? []);
    ship.push(
      webSeams.length === 0
        ? `yes web seams (none declared)`
        : `${has(`${name}.seams.ts`) ? 'yes' : 'no '} web seam defaults (${webSeams.length} declared)`,
    );

    const wfSeams = (doc?.workflows ?? []).filter((wf) =>
      wf.transitions.some((t) => t.guard || t.effect),
    );
    ship.push(
      wfSeams.length === 0
        ? `yes workflow seams (none declared)`
        : `${wfSeams.every((wf) => has(`${wfKebab(wf.name)}.guards.ts`)) ? 'yes' : 'no '} workflow guard/effect defaults (${wfSeams.length} workflow(s))`,
    );

    // Compute seams live in the API-side seams file. Same rule as every other
    // seam — but stricter in consequence: an unimplemented one THROWS on the
    // first write, so a module with computed fields and no defaults is not
    // merely incomplete, it is broken on contact.
    const computedFields = def.entities.flatMap((e) => (e.computed ?? []).map((f) => `${e.model}.${f}`));
    ship.push(
      computedFields.length === 0
        ? `yes compute seams (none declared)`
        : `${[...defaults.keys()].some((p) => p.endsWith(`api/src/${name}/${name}.seams.ts`)) ? 'yes' : 'no '} ` +
          `compute seam defaults (${computedFields.length} computed field(s))`,
    );

    ship.push(def.seed ? `${has(`seed-${name}.ts`) ? 'yes' : 'no '} seed fixtures` : `yes seed (opted out)`);
    ship.push(`yes data-model diagram (generated for every module)`);
    ship.push(`${problems.length === 0 ? 'yes' : 'no '} doctor clean`);
  }

  console.log(`doctor ${name}`);
  for (const line of ok) console.log(`  ok   ${line}`);
  for (const line of warns) console.log(`  warn ${line}`);
  for (const line of problems) console.log(` FAIL  ${line}`);
  if (ship.length > 0) {
    const shippable = ship.every((l) => l.startsWith('yes'));
    console.log(`\n  shippable: ${shippable ? 'YES' : 'not yet'}`);
    for (const line of ship) console.log(`    ${line.startsWith('yes') ? '✓' : '·'} ${line.slice(4)}`);
  }
  console.log(problems.length === 0 ? '\nOK' : `\n${problems.length} PROBLEM(S)`);
  return problems.length === 0 ? 0 : 1;
}
