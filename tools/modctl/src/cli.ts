#!/usr/bin/env bun
/**
 * modctl — install / remove vertical-slice modules by reading a manifest,
 * resolving shared-library deps, copying files, and applying pins via codemod.
 * Also hosts `gen`, the module *generator*'s own CLI entry point (turns an
 * authored `template/modules/<name>.def.ts` into a full module tree — see
 * `./gen/gen.ts`'s `generate`).
 *
 *   modctl list
 *   modctl doctor  <module>
 *   modctl install <module> [--dry] [--force]
 *   modctl remove  <module> [--dry] [--force]
 *   modctl gen     <module> [--check] [--force]
 *
 * install/remove/gen are imported lazily so list/doctor work standalone.
 */
import { runList } from './commands/list';
import { runDoctor } from './commands/doctor';
import type { GenerateResult } from './gen/gen';

interface Args {
  cmd: string;
  name?: string;
  dry: boolean;
  force: boolean;
  check: boolean;
  /** `--key=value` flags (e.g. --modules=a,b --web-port=3200 --root=path). */
  kv: Map<string, string>;
}

function parse(argv: string[]): Args {
  const [cmd = '', ...rest] = argv;
  const flags = new Set(rest.filter((a) => a.startsWith('--') && !a.includes('=')));
  const kv = new Map<string, string>();
  for (const a of rest) {
    if (!a.startsWith('--') || !a.includes('=')) continue;
    const eq = a.indexOf('=');
    kv.set(a.slice(2, eq), a.slice(eq + 1));
  }
  const name = rest.find((a) => !a.startsWith('--'));
  return { cmd, name, dry: flags.has('--dry'), force: flags.has('--force'), check: flags.has('--check'), kv };
}

const USAGE =
  'usage: modctl <install|remove|list|doctor|gen|project|project:sync> [name] [--dry|--check] [--force] [--root=<dir>]\n' +
  '       modctl project <name> --modules=<a,b> [--web-port=3200] [--api-port=3201]\n' +
  '       modctl project:sync <name> [--dry] [--force]   (push chassis fixes into a project)';

/** `gen`'s own report printer — mirrors `runInstall`'s dry-run listing style
 *  (`+`-prefixed file lists, a `! warning` line, a one-line summary), scoped
 *  to `writeOutputs`'s four-way classification instead of install's copy/pin
 *  summary. `check` only relabels "written" as "would write" — every other
 *  bucket already reflects a real classification whether or not anything was
 *  actually written (see `./gen/gen.ts`'s `generate` / `./writer.ts`'s
 *  `writeOutputs` doc comments). */
function printGenResult(name: string, check: boolean, result: GenerateResult): void {
  console.log(check ? `gen ${name} — plan (--check, nothing written)` : `gen ${name}`);

  const section = (title: string, items: string[]) => {
    if (items.length === 0) return;
    console.log(`  ${title} (${items.length}):`);
    for (const item of items) console.log(`    + ${item}`);
  };

  section(check ? 'would write' : 'written', result.written);
  section('scaffolded', result.scaffolded);
  section('skipped (unchanged)', result.skipped);

  if (result.warned.length > 0) {
    console.log(`  warned (${result.warned.length}):`);
    for (const w of result.warned) console.log(`    ! ${w}`);
  }

  const changed = result.written.length + result.scaffolded.length;
  console.log(
    check
      ? `\n${changed} file(s) would change; ${result.skipped.length} already up to date; ${result.warned.length} warning(s).`
      : `\n✓ ${changed} file(s) written; ${result.skipped.length} already up to date; ${result.warned.length} warning(s).`,
  );
}

async function main(): Promise<number> {
  const args = parse(process.argv.slice(2));
  switch (args.cmd) {
    case 'list':
      return runList();
    case 'doctor':
      if (!args.name) throw new Error('usage: modctl doctor <module>');
      return runDoctor(args.name);
    case 'install': {
      if (!args.name) throw new Error('usage: modctl install <module> [--dry] [--force] [--root=<dir>]');
      const { runInstall } = await import('./commands/install');
      return runInstall(args.name, { dry: args.dry, force: args.force, root: args.kv.get('root') });
    }
    case 'remove': {
      if (!args.name) throw new Error('usage: modctl remove <module> [--dry] [--force] [--root=<dir>]');
      const { runRemove } = await import('./commands/remove');
      return runRemove(args.name, { dry: args.dry, force: args.force, root: args.kv.get('root') });
    }
    case 'project:sync': {
      if (!args.name) throw new Error('usage: modctl project:sync <name> [--dry] [--force]');
      const { runProjectSync } = await import('./commands/sync');
      return runProjectSync(args.name, { dry: args.dry, force: args.force });
    }
    case 'project': {
      const modules = (args.kv.get('modules') ?? '').split(',').map((m) => m.trim()).filter(Boolean);
      if (!args.name || modules.length === 0) {
        throw new Error('usage: modctl project <name> --modules=<a,b> [--web-port=3200] [--api-port=3201]');
      }
      const { runProjectCreate } = await import('./commands/project');
      return runProjectCreate(args.name, {
        modules,
        webPort: Number(args.kv.get('web-port') ?? 3200),
        apiPort: Number(args.kv.get('api-port') ?? 3201),
      });
    }
    case 'gen': {
      if (!args.name) throw new Error('usage: modctl gen <module> [--check] [--force] [--root=<dir>]');
      const { generate } = await import('./gen/gen');
      const result = await generate(args.name, { check: args.check, force: args.force, root: args.kv.get('root') });
      printGenResult(args.name, args.check, result);
      return 0;
    }
    default:
      console.error(`unknown command: ${args.cmd || '(none)'}\n${USAGE}`);
      return 1;
  }
}

main()
  .then((code) => process.exit(code ?? 0))
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
