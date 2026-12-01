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

interface Args {
  cmd: string;
  name?: string;
  dry: boolean;
  force: boolean;
  check: boolean;
  json: boolean;
  stamp: boolean;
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
  return {
    cmd,
    name,
    dry: flags.has('--dry'),
    force: flags.has('--force'),
    check: flags.has('--check'),
    json: flags.has('--json'),
    stamp: flags.has('--stamp'),
    kv,
  };
}

const USAGE =
  'usage: modctl <install|remove|list|doctor|gen|project|project:sync> [name] [--dry|--check] [--force] [--root=<dir>]\n' +
  '       modctl project <name> --modules=<a,b> [--web-port=3200] [--api-port=3201]\n' +
  '       modctl project:sync <name> [--dry] [--force]   (push chassis fixes into a project)\n' +
  '       modctl app:check|app:create|app:data|app:gen|app:test <app> [--spec=<dir>] [--replace] [--keep-data] [--reset-db] [--no-scenarios] [--no-db] [--db=mysql|pglite]\n' +
  '       modctl app:kit-sync [--check]   (the website kit\'s pieces into the app runtime)\n' +
  '       modctl app:schemas   (write tools/modctl/schema/app/*.json)\n' +
  '       modctl app:fmt <app> [--check]   (spec files in the compact house format)';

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
      const { runGen } = await import('./commands/gen');
      return runGen(args.name, { check: args.check, force: args.force, root: args.kv.get('root') });
    }
    case 'fill': {
      if (!args.name) throw new Error('usage: modctl fill <module> [--check] [--json] [--stamp] [--root=<dir>]');
      const { runFill } = await import('./commands/fill');
      return runFill(args.name, {
        check: args.check,
        json: args.json,
        stamp: args.stamp,
        root: args.kv.get('root'),
      });
    }
    case 'app:check':
    case 'app:create':
    case 'app:data':
    case 'app:gen':
    case 'app:test': {
      if (!args.name) throw new Error(`usage: modctl ${args.cmd} <app> [--spec=<dir>]`);
      const app = await import('./commands/app');
      const flags = new Set(process.argv.slice(2));
      const opts = {
        spec: args.kv.get('spec'),
        force: args.force,
        check: args.check,
        json: args.json,
        replace: flags.has('--replace'),
        resetDb: flags.has('--reset-db'),
        acceptDataLoss: flags.has('--accept-data-loss'),
        seed: flags.has('--seed'),
        scenarios: !flags.has('--no-scenarios'),
        keepChassis: flags.has('--keep-chassis'),
        webPort: args.kv.has('web-port') ? Number(args.kv.get('web-port')) : undefined,
        apiPort: args.kv.has('api-port') ? Number(args.kv.get('api-port')) : undefined,
        only: args.kv.get('only'),
        designFrom: args.kv.get('design-from'),
        scope: args.kv.get('scope') === 'data' ? ('data' as const) : undefined,
        strictBehaviour: flags.has('--strict-behaviour'),
        fresh: flags.has('--fresh'),
        out: args.kv.get('out'),
        browser: args.kv.get('browser'),
        headed: flags.has('--headed'),
        noDb: flags.has('--no-db'),
        keepData: flags.has('--keep-data'),
        db: args.kv.get('db'),
      };
      if (args.cmd === 'app:check') return app.runAppCheck(args.name, opts);
      if (args.cmd === 'app:create') return app.runAppCreate(args.name, opts);
      if (args.cmd === 'app:data') return app.runAppData(args.name, opts);
      if (args.cmd === 'app:gen') return app.runAppGen(args.name, opts);
      return app.runAppTest(args.name, opts);
    }
    case 'app:autoseed': {
      if (!args.name) throw new Error('usage: modctl app:autoseed <app> [--volume=small|medium|large] [--people=<file.json>] [--names=<file.json>] [--admin=yes|no] [--spec=<dir>] [--json]');
      const app = await import('./commands/app');
      const volume = args.kv.get('volume');
      return app.runAppAutoseed(args.name, {
        spec: args.kv.get('spec'),
        json: args.json,
        volume: volume === 'small' || volume === 'large' ? volume : 'medium',
        people: args.kv.get('people'),
        names: args.kv.get('names'),
        // --admin=no: no demo administrator (the app's roles come from a brief without one)
        admin: args.kv.get('admin') !== 'no',
      });
    }
    case 'app:kit-sync': {
      const { kitSync } = await import('./app/kit-sync');
      return kitSync(args.check);
    }
    case 'app:schemas': {
      const app = await import('./commands/app');
      return app.runAppSchemas();
    }
    case 'app:fmt': {
      if (!args.name) throw new Error('usage: modctl app:fmt <app> [--check] [--spec=<dir>]');
      const app = await import('./commands/app');
      return app.runAppFmt(args.name, { spec: args.kv.get('spec'), check: args.check });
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
