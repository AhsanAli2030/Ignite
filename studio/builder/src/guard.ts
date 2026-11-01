/**
 * What the Builder agent may do. One pure function decides every tool call (the PreToolUse hook and the
 * canUseTool backstop both call it), so the rules are testable with --dry-run.
 *
 * - Write/Edit: only the generator inputs inside specs/<slug>/ — <slug>.manifest.json,
 *   workflows/*.workflow.json and seed/{users,catalog,scenarios}.json. No docs (.md) or other files.
 * - Read/Glob/Grep: only inside the read roots below, never a .env file.
 * - Bash: the generator commands for <slug>, or read-only inspection; no redirection, chaining or subshells.
 * - TodoWrite: allowed (planning only). Everything else: denied.
 */
import { existsSync, realpathSync } from 'node:fs';
import path from 'node:path';

export type Verdict = { ok: true } | { ok: false; reason: string };
/**
 * `frozen`: the Spec stage's data model, workflows and seed were approved, so this build writes only the
 * manifest (its frontend and the entities' presentation keys); the workflow and seed files are locked.
 */
export type GuardContext = { root: string; slug: string; frozen?: boolean; mode?: string };

const allow: Verdict = { ok: true };
const deny = (reason: string): Verdict => ({ ok: false, reason });

/** Folders the agent may read (relative to the repo root). */
export const READ_ROOTS = ['specs', 'docs', 'tools/modctl', 'studio/builder/prompt', 'gen-projects'];
const ENV_FILE = /(^|\/)\.env(\.[^/]*)?$/;

/** Resolves a path the way the OS will (symlinks included), even when the file doesn't exist yet. */
function resolveReal(root: string, p: string): string {
  const abs = path.resolve(root, p);
  let probe = abs;
  const rest: string[] = [];
  while (!existsSync(probe) && path.dirname(probe) !== probe) {
    rest.unshift(path.basename(probe));
    probe = path.dirname(probe);
  }
  return path.join(realpathSync(probe), ...rest);
}

const inside = (child: string, parent: string) => {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
};

export function specDir(ctx: GuardContext) {
  return path.join(realpathSync(ctx.root), 'specs', ctx.slug);
}

/**
 * Recursive searches (Grep, Glob, grep -r, find) inside a generated project must stay in its src folders: a
 * search from gen-projects/<app>/ would read its .env files, which hold database credentials.
 */
export function checkSearchScope(ctx: GuardContext, p: string): Verdict {
  const v = checkReadPath(ctx, p);
  if (!v.ok) return v;
  const real = resolveReal(ctx.root, p);
  const gen = path.join(realpathSync(ctx.root), 'gen-projects');
  const specs = path.join(realpathSync(ctx.root), 'specs');
  if (real === specs || real === gen) return deny(`Search inside specs/${ctx.slug}/ only: other apps are not references.`);
  if (inside(real, gen) && !real.split(path.sep).includes('src')) {
    return deny('Search a generated project only inside its source: gen-projects/<app>/web/src or gen-projects/<app>/api/src.');
  }
  return allow;
}

export function checkWritePath(ctx: GuardContext, p: unknown): Verdict {
  if (typeof p !== 'string' || !p) return deny('A file path is required.');
  const real = resolveReal(ctx.root, p);
  if (!inside(real, specDir(ctx))) return deny(`You may only write inside specs/${ctx.slug}/. "${p}" is outside it.`);
  if (ENV_FILE.test(real)) return deny('Environment files are off limits.');
  const rel = path.relative(specDir(ctx), real).split(path.sep).join('/');
  if (ctx.frozen && /^(workflows|seed)\//.test(rel)) {
    return deny(`${rel} was approved in the Spec stage and is fixed. Write only ${ctx.slug}.manifest.json: the frontend and the entities' ui/api/detail keys.`);
  }
  const input = rel === `${ctx.slug}.manifest.json` || /^workflows\/[a-z0-9][a-z0-9-]*\.workflow\.json$/.test(rel) || /^seed\/(users|catalog|scenarios)\.json$/.test(rel);
  if (!input) {
    return deny(`Write only the generator inputs: ${ctx.slug}.manifest.json, workflows/<name>.workflow.json and seed/{users,catalog,scenarios}.json. "${rel}" is not one of them — no docs or other files.`);
  }
  return allow;
}

export function checkReadPath(ctx: GuardContext, p: unknown, { optional = false } = {}): Verdict {
  if (p === undefined || p === null || p === '') return optional ? allow : deny('A path is required.');
  if (typeof p !== 'string') return deny('The path must be a string.');
  if (ENV_FILE.test(p)) return deny('Environment files (.env) are off limits.');
  const real = resolveReal(ctx.root, p);
  const root = realpathSync(ctx.root);
  if (ENV_FILE.test(real)) return deny('Environment files (.env) are off limits.');
  if (!READ_ROOTS.some((r) => inside(real, path.join(root, r)))) {
    return deny(`Reading is limited to ${READ_ROOTS.map((r) => `${r}/`).join(', ')}.`);
  }
  // Each app is designed from its own brief: other apps' specs and generated code are not references.
  for (const shared of ['specs', 'gen-projects']) {
    const dir = path.join(root, shared);
    if (inside(real, dir) && real !== dir && !inside(real, path.join(dir, ctx.slug))) {
      return deny(`Other apps' ${shared}/ folders are off limits: design ${ctx.slug} from its own brief, not from another app.`);
    }
  }
  return allow;
}

/* ---------- Bash ---------- */

const READ_ONLY = new Set(['ls', 'cat', 'head', 'tail', 'grep', 'wc', 'sed', 'find']);
const FILTERS = new Set(['head', 'tail', 'grep', 'wc', 'sed']);
const FIND_FORBIDDEN = /^-(exec|execdir|ok|okdir|delete|fprint|fprint0|fprintf|fls)$/;

/** Splits a command line into words, honouring simple quotes. Returns null on anything shell-clever. */
function words(segment: string): string[] | null {
  const out: string[] = [];
  const re = /'([^']*)'|"([^"$`\\]*)"|([^\s'"]+)/g;
  let m: RegExpExecArray | null;
  let consumed = '';
  while ((m = re.exec(segment))) {
    out.push(m[1] ?? m[2] ?? m[3]);
    consumed += m[0];
  }
  return consumed.replace(/\s/g, '') === segment.replace(/\s/g, '') ? out : null;
}

function checkGenerator(argv: string[], slug: string, change = false): Verdict | null {
  if (argv[0] !== 'bun' || argv[1] !== 'run' || !/^app:/.test(argv[2] ?? '')) return null;
  const [, , cmd, name, ...flags] = argv;
  // a change to the running app regenerates it in place: no new project, no reseeding
  if (change && cmd === 'app:create') return deny(`A change regenerates the running app: use \`bun run app:gen ${slug}\`.`);
  if (change && flags.includes('--seed')) return deny(`A change keeps the app's data: run \`bun run app:gen ${slug}\` without --seed.`);
  const allowed: Record<string, string[]> = { 'app:fmt': ['--check'], 'app:check': [], 'app:create': ['--replace'], 'app:gen': ['--seed'] };
  if (!(cmd in allowed)) return deny(`Only app:fmt, app:check, app:create and app:gen are available (not ${cmd}).`);
  if (name !== slug) return deny(`Run the generator for your app only: \`bun run ${cmd} ${slug}\`.`);
  const bad = flags.filter((f) => !allowed[cmd].includes(f));
  if (bad.length) return deny(`\`${cmd}\` takes ${allowed[cmd].length ? allowed[cmd].join(' ') : 'no flags'} here (refused: ${bad.join(' ')}). --reset-db is never allowed.`);
  return allow;
}

function checkReadOnly(argv: string[], ctx: GuardContext, asFilter: boolean): Verdict {
  const [cmd, ...args] = argv;
  if (!READ_ONLY.has(cmd)) return deny(`\`${cmd}\` isn't available. Use the Read/Glob/Grep tools, or ls, cat, head, tail, grep, wc, sed -n, find.`);
  if (asFilter && !FILTERS.has(cmd)) return deny(`Only head, tail, grep, wc and sed -n can follow a pipe (not ${cmd}).`);
  if (cmd === 'sed') {
    if (!args.includes('-n')) return deny('sed is allowed only as `sed -n` (printing).');
    if (args.some((a) => a === '-i' || a.startsWith('-i') || /(^|[;{}\s])[0-9,$/]*\s*[wWe]\b/.test(a))) return deny('sed may only print (no -i, w or e).');
  }
  if (cmd === 'find' && args.some((a) => FIND_FORBIDDEN.test(a))) return deny('find may only list files (no -exec, -delete or -fprint).');
  if (cmd === 'grep' && args.some((a) => a === '-f' || a.startsWith('--file'))) return deny('grep -f is not available.');
  if (args.some((a) => /(^|\/)\.env\b/.test(a))) return deny('Environment files (.env) are off limits.');

  // Which arguments name files: everything but flags, flag values, numbers, the grep pattern, the sed script
  // and find's expression.
  const paths: string[] = [];
  const VALUED: Record<string, string[]> = { head: ['-n', '-c'], tail: ['-n', '-c'], grep: ['-e', '-m', '-A', '-B', '-C', '--max-count'] };
  let sawOperand = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (cmd === 'find') {
      if (a.startsWith('-') || a === '(' || a === ')' || a === '!') break;
      paths.push(a);
      continue;
    }
    if (a.startsWith('-')) {
      if (VALUED[cmd]?.includes(a)) i++;
      continue;
    }
    if (/^\d+$/.test(a)) continue;
    if ((cmd === 'grep' || cmd === 'sed') && !sawOperand && !args.slice(0, i).includes('-e')) { sawOperand = true; continue; }
    paths.push(a);
  }
  const recursive = cmd === 'find' || (cmd === 'grep' && args.some((a) => /^-[a-zA-Z]*[rR]/.test(a) || a === '--recursive'));
  for (const p of paths) {
    const v = recursive ? checkSearchScope(ctx, p) : checkReadPath(ctx, p);
    if (!v.ok) return v;
  }
  if (!asFilter && !paths.length) return deny(`Name a file or folder inside ${READ_ROOTS.map((r) => `${r}/`).join(', ')} for ${cmd}.`);
  return allow;
}

export function checkBash(ctx: GuardContext, command: unknown): Verdict {
  if (typeof command !== 'string' || !command.trim()) return deny('An empty command.');
  let cmd = command.trim();
  // `2>&1` is the one redirection allowed (to see errors through a pipe).
  cmd = cmd.replace(/\s2>&1(?=\s*(\||$))/g, '');
  if (/[\n\r]/.test(cmd)) return deny('One command per call.');
  if (/[;&`]|\$\(|\|\||<|>/.test(cmd)) return deny('No chaining (; && ||), redirection (< >), background (&) or subshells. Run one allowed command at a time; the working directory is already the repo root.');
  const segments = cmd.split('|').map((s) => s.trim());
  if (segments.some((s) => !s)) return deny('An empty pipe segment.');
  for (let i = 0; i < segments.length; i++) {
    const argv = words(segments[i]);
    if (!argv || !argv.length) return deny('That command is too clever to check; keep it to plain words and quotes.');
    if (i === 0) {
      const gen = checkGenerator(argv, ctx.slug, ctx.mode === 'change');
      if (gen) { if (!gen.ok) return gen; continue; }
    } else if (argv[0] === 'bun') {
      return deny('The generator can only start a pipeline, not follow a pipe.');
    }
    const v = checkReadOnly(argv, ctx, i > 0);
    if (!v.ok) return v;
  }
  return allow;
}

/* ---------- every tool ---------- */

export const TOOLS = ['Read', 'Write', 'Edit', 'Glob', 'Grep', 'Bash', 'TodoWrite'];

export function checkTool(ctx: GuardContext, name: string, input: Record<string, unknown>): Verdict {
  switch (name) {
    case 'Write':
    case 'Edit':
    case 'MultiEdit':
      return checkWritePath(ctx, input.file_path);
    case 'NotebookEdit':
      return deny('Notebooks are not part of a spec.');
    case 'Read':
      return checkReadPath(ctx, input.file_path);
    case 'Glob':
      return checkSearchScope(ctx, typeof input.path === 'string' && input.path ? input.path : `specs/${ctx.slug}`);
    case 'Grep': {
      if (typeof input.glob === 'string' && /\.env/.test(input.glob)) return deny('Environment files (.env) are off limits.');
      return checkSearchScope(ctx, typeof input.path === 'string' && input.path ? input.path : `specs/${ctx.slug}`);
    }
    case 'Bash':
      return checkBash(ctx, input.command);
    case 'TodoWrite':
      return allow;
    default:
      return deny(`The ${name} tool isn't available to the Builder.`);
  }
}
