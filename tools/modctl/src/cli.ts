#!/usr/bin/env bun
/**
 * modctl — install / remove vertical-slice modules by reading a manifest,
 * resolving shared-library deps, copying files, and applying pins via codemod.
 *
 *   modctl list
 *   modctl doctor  <module>
 *   modctl install <module> [--dry] [--force]
 *   modctl remove  <module> [--dry] [--force]
 *
 * install/remove are imported lazily so list/doctor work standalone.
 */
import { runList } from './commands/list';
import { runDoctor } from './commands/doctor';

interface Args {
  cmd: string;
  name?: string;
  dry: boolean;
  force: boolean;
}

function parse(argv: string[]): Args {
  const [cmd = '', ...rest] = argv;
  const flags = new Set(rest.filter((a) => a.startsWith('--')));
  const name = rest.find((a) => !a.startsWith('--'));
  return { cmd, name, dry: flags.has('--dry'), force: flags.has('--force') };
}

const USAGE = 'usage: modctl <install|remove|list|doctor> [module] [--dry] [--force]';

async function main(): Promise<number> {
  const args = parse(process.argv.slice(2));
  switch (args.cmd) {
    case 'list':
      return runList();
    case 'doctor':
      if (!args.name) throw new Error('usage: modctl doctor <module>');
      return runDoctor(args.name);
    case 'install': {
      if (!args.name) throw new Error('usage: modctl install <module> [--dry] [--force]');
      const { runInstall } = await import('./commands/install');
      return runInstall(args.name, { dry: args.dry, force: args.force });
    }
    case 'remove': {
      if (!args.name) throw new Error('usage: modctl remove <module> [--dry] [--force]');
      const { runRemove } = await import('./commands/remove');
      return runRemove(args.name, { dry: args.dry, force: args.force });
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
