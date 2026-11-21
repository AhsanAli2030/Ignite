/**
 * The running app, written page by page while a build is written (pages-run's live rounds). A round's plan (modctl's
 * planApp on the build's own copy of the spec: Checker.plan) is compared with the generated project. When what changed
 * is only the app's own web code (its pages, screens, spec.ts, icons: web/src outside the kit) it is written here, in
 * process, in a fraction of a second. Anything else (the first round, the API, the database schema, the kit or its
 * engines, packages, files to remove) is left to the generator's own `app:gen`, which also prunes the base project,
 * installs packages, applies its pins and pushes the schema. Nothing here prints: the builder's stdout is its events.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export type EmitFile = { path: string; contents: string; owned?: boolean; shared?: boolean; source?: string };
type WriteResult = { written: string[]; skipped: string[]; scaffolded: string[]; warned: string[]; removed: string[] };
type WriteOutputs = (
  files: EmitFile[],
  opts: { root: string; moduleName: string; check?: boolean; force?: boolean; owner?: unknown; adopt?: (rel: string) => boolean; partial?: boolean },
) => WriteResult;

const REPO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const MODCTL = path.join(REPO, 'tools', 'modctl', 'src');
// loaded by path, like checker.ts's planApp: the generator stays out of this package's typecheck
const { writeOutputs } = (await import(path.join(MODCTL, 'gen', 'writer.ts'))) as { writeOutputs: WriteOutputs };
const { appOwner } = (await import(path.join(MODCTL, 'app', 'owner.ts'))) as { appOwner: (app: string) => unknown };
const fmt = (await import(path.join(MODCTL, 'app', 'fmt.ts'))) as { formatSpec: (specDir: string, check: boolean) => unknown };

/** app:fmt in process: the spec folder in the house's compact format (it prints nothing). */
export function formatSpec(specDir: string): void {
  fmt.formatSpec(specDir, false);
}

/** modctl's isPristineChassis (app/prune.ts), copied: loading prune.ts would bring ts-morph into every build. */
function pristine(root: string, rel: string): boolean {
  const mine = path.join(root, rel);
  const base = path.join(REPO, 'apps', rel);
  return existsSync(mine) && existsSync(base) && readFileSync(mine).equals(readFileSync(base));
}

/** The app's own web code: its pages and screens. The kit (web/src/appkit, its engines included) and everything else isn't. */
const pageSide = (rel: string) => rel.startsWith('web/src/') && !rel.startsWith('web/src/appkit/');

export type LiveDiff = { kind: 'same' } | { kind: 'pages'; files: string[] } | { kind: 'more'; why: string };

/**
 * What these files would change in the generated project, nothing written. `whole`: as app:gen sees it, files no longer
 * generated included (they'd be removed). A hand-edited file is left alone either way, so it decides nothing.
 */
export function liveDiff(root: string, slug: string, files: EmitFile[], whole = false): LiveDiff {
  const r = writeOutputs(files, { root, moduleName: slug, owner: appOwner(slug), adopt: (rel) => pristine(root, rel), partial: !whole, check: true });
  if (r.removed.length) return { kind: 'more', why: `${r.removed.length} file${r.removed.length === 1 ? '' : 's'} to remove (${r.removed[0]})` };
  const changed = [...r.written, ...r.scaffolded];
  if (!changed.length) return { kind: 'same' };
  const other = changed.find((f) => !pageSide(f));
  return other ? { kind: 'more', why: other } : { kind: 'pages', files: changed };
}

/** Writes what differs, as app:gen writes it (same banners), without its removal pass. Returns the files written. */
export function writeLive(root: string, slug: string, files: EmitFile[]): string[] {
  return writeOutputs(files, { root, moduleName: slug, owner: appOwner(slug), adopt: (rel) => pristine(root, rel), partial: true }).written;
}
