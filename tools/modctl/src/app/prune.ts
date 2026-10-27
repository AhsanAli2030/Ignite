/**
 * Prune the base-project files a generated app never uses.
 *
 * createProjectShell copies the whole base project (apps/) into gen-projects/<app>, but the app only
 * renders through what it generates (web/src/app/**, app-gen/**) and the kit (appkit/**), which import
 * part of the base: shadcn primitives, charts, diagrams, the session code. Everything else — screens,
 * shells and views built for the base app — would sit unused in the project. pruneChassis() computes
 * the import closure of what the app renders and deletes base files outside it, so a generated app
 * holds its generated files plus only the templates it really uses (listed in docs/app-spec/GENERATOR.md).
 *
 * Safety:
 *  - a file is deleted only when it is an untouched copy: byte-identical to apps/<path>, or `fresh`
 *    (app:create, seconds after the copy). Changed files are kept and reported;
 *  - *.d.ts, non-code assets and everything outside web/src are never touched;
 *  - a kept file keeps what it imports (else the project would not typecheck);
 *  - an import the closure needs but the project lacks is restored from apps/;
 *  - if the closure looks broken (appkit unreachable, or almost nothing reachable) nothing is deleted.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join, posix, sep } from 'node:path';
import { ts } from 'ts-morph';
import type { EmitFile } from '../gen/def';
import { REPO } from '../manifests';

export interface PruneOptions {
  /** Report only; delete and restore nothing. */
  check?: boolean;
  /** The base project was copied moments ago (app:create): unreachable files need no byte check. */
  fresh?: boolean;
  /** Paths the writer just removed (they are gone from disk, or would be under `check`). */
  gone?: string[];
  /** Where the base project lives (default: the repo's apps/). */
  chassisDir?: string;
}

export interface PruneResult {
  pruned: string[];
  restored: string[];
  /** Unreachable but changed since the copy: left in place. */
  kept: string[];
  warnings: string[];
}

const CODE = /\.(ts|tsx|js|jsx|mjs)$/;
const RESOLVE = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '/index.ts', '/index.tsx'];
/** Base-project files under web/src/app that generated apps keep. */
const APP_KEEP = [/^web\/src\/app\/globals\.css$/, /^web\/src\/app\/favicon\.ico$/, /^web\/src\/app\/api\//];
/** Entry points outside web/src/app that Next.js loads by convention. */
const CONVENTION = /^web\/src\/(middleware|instrumentation|instrumentation-client)\.(ts|js)$/;

function walk(root: string, dir: string): string[] {
  const abs = join(root, dir);
  if (!existsSync(abs)) return [];
  return (readdirSync(abs, { recursive: true }) as string[])
    .map((p) => `${dir}/${p.split(sep).join('/')}`)
    .filter((rel) => statSync(join(root, rel)).isFile())
    .sort();
}

/** Is the project file byte-identical to the base project's copy at the same path? */
export function isPristineChassis(root: string, rel: string, chassisDir = join(REPO, 'apps')): boolean {
  const mine = join(root, rel);
  const base = join(chassisDir, rel);
  return existsSync(mine) && existsSync(base) && readFileSync(mine).equals(readFileSync(base));
}

/** The tsconfig `paths` aliases of the web app, as prefix → project-relative prefix ('@/' → 'web/src/'). */
function aliases(root: string): [string, string][] {
  try {
    const cfg = ts.parseConfigFileTextToJson('tsconfig.json', readFileSync(join(root, 'web', 'tsconfig.json'), 'utf8')).config ?? {};
    return Object.entries((cfg.compilerOptions?.paths ?? {}) as Record<string, string[]>)
      .filter(([k, v]) => k.endsWith('/*') && v[0]?.endsWith('/*'))
      .map(([k, v]) => [k.slice(0, -1), posix.normalize(posix.join('web', v[0].slice(0, -1))).replace(/\/?$/, '/')]);
  } catch {
    return [['@/', 'web/src/']];
  }
}

export function pruneChassis(root: string, plan: EmitFile[], o: PruneOptions = {}): PruneResult {
  const chassisDir = o.chassisDir ?? join(REPO, 'apps');
  const res: PruneResult = { pruned: [], restored: [], kept: [], warnings: [] };
  const gone = new Set(o.gone ?? []);
  const planned = new Map(plan.filter((f) => f.path.startsWith('web/src/')).map((f) => [f.path, f.contents]));
  const onDisk = walk(root, 'web/src').filter((rel) => !gone.has(rel));
  const files = new Set([...onDisk, ...planned.keys()]);
  const removable = (rel: string) => o.fresh || isPristineChassis(root, rel, chassisDir);

  // 1. Base-project screens under web/src/app: everything the plan does not emit, bar APP_KEEP.
  const doomed = new Set<string>();
  for (const rel of onDisk) {
    if (!rel.startsWith('web/src/app/') || planned.has(rel) || APP_KEEP.some((re) => re.test(rel))) continue;
    if (removable(rel)) doomed.add(rel);
    else res.kept.push(rel);
  }

  // 2. The import closure of what the app renders.
  const alias = aliases(root);
  const sourceOf = (rel: string): string[] => {
    const out: string[] = [];
    if (planned.has(rel)) out.push(planned.get(rel)!);
    if (existsSync(join(root, rel)) && !gone.has(rel)) {
      const disk = readFileSync(join(root, rel), 'utf8');
      if (!out.includes(disk)) out.push(disk);
    }
    if (!out.length && existsSync(join(chassisDir, rel))) out.push(readFileSync(join(chassisDir, rel), 'utf8'));
    return out;
  };
  const restore = new Set<string>();
  /** A specifier as a project path (before extensions), or undefined for a package. */
  const basePath = (from: string, spec: string): string | undefined => {
    const a = alias.find(([prefix]) => spec.startsWith(prefix));
    if (a) return a[1] + spec.slice(a[0].length);
    if (spec.startsWith('./') || spec.startsWith('../')) return posix.normalize(posix.join(posix.dirname(from), spec));
    return undefined;
  };
  const resolve = (from: string, spec: string): string | undefined => {
    const base = basePath(from, spec);
    if (!base) return undefined; // a package
    for (const ext of RESOLVE) if (files.has(base + ext)) return base + ext;
    for (const ext of RESOLVE) {
      if (existsSync(join(chassisDir, base + ext)) && statSync(join(chassisDir, base + ext)).isFile()) {
        restore.add(base + ext);
        return base + ext;
      }
    }
    res.warnings.push(`${from}: cannot resolve "${spec}"`);
    return undefined;
  };
  const entries = [...files].filter(
    (rel) =>
      !doomed.has(rel) &&
      (rel.startsWith('web/src/app/') || rel.startsWith('web/src/app-gen/') || rel.startsWith('web/src/appkit/') || CONVENTION.test(rel)),
  );
  const reachable = new Set<string>(entries);
  const dynamicDirs: string[] = [];
  /** Adds everything `starts` import (transitively) to `reachable`. */
  const follow = (starts: string[]) => {
    const queue = starts.filter((rel) => CODE.test(rel));
    while (queue.length) {
      const rel = queue.shift()!;
      for (const text of sourceOf(rel)) {
        for (const { fileName } of ts.preProcessFile(text, true, true).importedFiles) {
          const target = resolve(rel, fileName);
          if (!target || reachable.has(target)) continue;
          reachable.add(target);
          if (CODE.test(target)) queue.push(target);
        }
        // import(`@/x/${name}`) cannot be followed: keep that whole directory.
        for (const m of text.matchAll(/import\(\s*`([^`$]+)\$\{/g)) {
          const dir = basePath(rel, m[1].slice(0, m[1].lastIndexOf('/') + 1));
          if (dir) dynamicDirs.push(dir.endsWith('/') ? dir : `${dir}/`);
        }
      }
    }
  };
  follow(entries);

  // 3. Guards against a broken resolver.
  const reachedBase = [...reachable].filter((rel) => !entries.includes(rel)).length;
  if (!reachable.has('web/src/appkit/index.ts') || reachedBase < 5) {
    res.warnings.push('chassis prune skipped: the import closure looks wrong (appkit not reachable or almost nothing imported)');
    return res;
  }

  // 4. Unreachable base files: deleted when untouched, else kept and reported — with what they import.
  const unused: string[] = [];
  for (const rel of onDisk) {
    if (doomed.has(rel) || reachable.has(rel) || rel.startsWith('web/src/app/')) continue;
    if (!(CODE.test(rel) || rel.endsWith('.module.css')) || rel.endsWith('.d.ts')) continue;
    if (dynamicDirs.some((d) => rel.startsWith(d))) continue;
    if (planned.has(rel)) continue;
    if (removable(rel)) unused.push(rel);
    else res.kept.push(rel);
  }
  for (const rel of res.kept) reachable.add(rel);
  follow(res.kept);
  for (const rel of unused) if (!reachable.has(rel)) doomed.add(rel);
  for (const rel of restore) if (!existsSync(join(root, rel))) res.restored.push(rel);
  res.pruned = [...doomed].sort();
  res.kept.sort();
  if (o.check) return res;

  for (const rel of res.pruned) {
    rmSync(join(root, rel));
    let dir = dirname(join(root, rel));
    while (dir !== join(root, 'web', 'src') && existsSync(dir) && readdirSync(dir).length === 0) {
      rmdirSync(dir);
      dir = dirname(dir);
    }
  }
  for (const rel of res.restored) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    copyFileSync(join(chassisDir, rel), join(root, rel));
  }
  return res;
}
