/**
 * The generator's own check, in-process, on an app still being written: a scratch spec (the manifest and the
 * workflow files, no seed, so stale demo data can't fail it) assembled from what is accepted so far, with a
 * stub for every page not written yet, run through modctl's planApp in about 20 ms. Each error goes back to
 * the piece it is about: a page, a view fragment, an area's chrome, a named style, the 404 page, an entity's
 * keys or the plan's shell. Errors in the seed, the workflows or generated files are left unattributed.
 *
 * One zod error anywhere stops every other check (tools/modctl/src/app/model.ts), so pieces are screened
 * with zod one by one before they are assembled; a run that produced no model is not a clean one (`ran`).
 *
 * `{ seed: true }`: the whole check — the demo data included, exactly what the final app:check reads — so a build
 * meets a seed problem while it can still repair it (seed-fix.ts, pages-run's resolveAll), never only at the end.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ScreenPage } from 'studio-shared';

type Diagnostic = { where: string; message: string };
type PlanApp = (app: string, opts: { specDir?: string }) => { model?: unknown; files?: EmitFile[]; diagnostics: { errors: Diagnostic[]; warnings: Diagnostic[] } };
/** A file the generator would write (modctl's EmitFile). */
export type EmitFile = { path: string; contents: string; owned?: boolean; shared?: boolean; source?: string };
// loaded by path: the whole generator stays out of this package's typecheck (modctl has no tsconfig of its own)
const PIPELINE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'tools', 'modctl', 'src', 'app', 'pipeline.ts');
const { planApp } = (await import(PIPELINE)) as { planApp: PlanApp };

export type Owner =
  | { kind: 'page'; id: string }
  | { kind: 'view'; name: string }
  | { kind: 'chrome'; surface: string }
  | { kind: 'style'; name: string }
  | { kind: 'notFound' }
  | { kind: 'entity'; model: string; key: string }
  | { kind: 'shell'; key: string }
  | { kind: 'other' };
export type Problem = { where: string; message: string; owner: Owner };
/** `ran`: the generator built its model (any zod error, or a crash, stops it before the real checks). */
export type Verdict = { ran: boolean; errors: Problem[]; warnings: Problem[] };

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- manifest JSON
export type Manifest = any;

/** The text of a page that isn't written yet; Assemble refuses a manifest that still has one. */
export const STUB = 'This page is being written.';

/**
 * A page not written yet, as the generator accepts it: links, menus and landings that point at it resolve.
 * Plain words only — a title template (`Order {$page.o.number}`) would need the page's `load`.
 */
export function stubPage(p: Pick<ScreenPage, 'id' | 'surface' | 'path' | 'title' | 'roles'>) {
  const title = p.title.replace(/\{[^}]*\}/g, '').replace(/\s+/g, ' ').trim() || p.id;
  return { id: p.id, surface: p.surface, path: p.path, title, ...(p.roles ? { roles: p.roles } : {}), view: [{ el: 'p', text: STUB }] };
}

/** The piece an error is about, from its pointer (pages by index for zod errors, by id for the generator's). */
export function ownerOf(m: Manifest, where: string, message: string): Owner {
  const hash = where.indexOf('#');
  if (hash < 0 || !where.slice(0, hash).endsWith('.manifest.json')) return { kind: 'other' };
  const [top, key, sub, next] = where.slice(hash + 1).replace(/^\//, '').split('/');
  const byIndex = (list: unknown[] | undefined, at: string | undefined, field: string) =>
    at === undefined ? undefined : /^\d+$/.test(at) ? (list?.[Number(at)] as Record<string, string> | undefined)?.[field] : at;
  if (top === 'backend') {
    const model = key === 'entities' ? byIndex(m?.backend?.entities, sub, 'model') : undefined;
    return model ? { kind: 'entity', model, key: next ?? '' } : { kind: 'other' };
  }
  if (top !== 'frontend') return { kind: 'other' };
  switch (key) {
    case 'pages': {
      const id = sub === undefined ? /duplicate page id "([^"]+)"/.exec(message)?.[1] : byIndex(m?.frontend?.pages, sub, 'id');
      return id ? { kind: 'page', id } : { kind: 'shell', key: 'pages' };
    }
    case 'views':
      return sub ? { kind: 'view', name: sub } : { kind: 'other' };
    case 'surfaces':
      return sub && next === 'chrome' ? { kind: 'chrome', surface: sub } : { kind: 'shell', key: 'surfaces' };
    case 'design':
      // the look's colours, fonts and presets were approved with the spec: only what a build adds is owned
      return sub === 'styles' && next ? { kind: 'style', name: next } : sub === 'page' ? { kind: 'style', name: 'page' } : { kind: 'other' };
    case 'notFound':
      return { kind: 'notFound' };
    default:
      return { kind: 'shell', key: key ?? '' };
  }
}

export class Checker {
  readonly dir: string;

  /** A scratch spec under `scratch`, with the app's workflow files copied once (and its seed, for the whole check). */
  constructor(private readonly root: string, private readonly slug: string, scratch: string, private readonly opts: { seed?: boolean } = {}) {
    this.dir = path.join(scratch, opts.seed ? 'whole' : 'check', slug);
    rmSync(this.dir, { recursive: true, force: true });
    mkdirSync(path.join(this.dir, 'workflows'), { recursive: true });
    const wf = path.join(root, 'specs', slug, 'workflows');
    if (existsSync(wf)) for (const f of readdirSync(wf).filter((n) => n.endsWith('.json'))) writeFileSync(path.join(this.dir, 'workflows', f), readFileSync(path.join(wf, f)));
    if (opts.seed) this.reseed();
    this.syncCode();
  }

  /**
   * The spec's code modules (code/api/*.ts), as they are on disk now: a procedure with `code` is refused when its
   * module is missing ("there is no code/api/x.ts"), so a scratch spec without them fails every check of such an app.
   */
  private syncCode() {
    const from = path.join(this.root, 'specs', this.slug, 'code', 'api');
    const to = path.join(this.dir, 'code', 'api');
    rmSync(path.join(this.dir, 'code'), { recursive: true, force: true });
    if (!existsSync(from)) return;
    mkdirSync(to, { recursive: true });
    for (const f of readdirSync(from).filter((n) => n.endsWith('.ts'))) writeFileSync(path.join(to, f), readFileSync(path.join(from, f)));
  }

  /** The app's demo data again, as it is on disk now (after a repair wrote it). */
  reseed() {
    const from = path.join(this.root, 'specs', this.slug, 'seed');
    const to = path.join(this.dir, 'seed');
    rmSync(to, { recursive: true, force: true });
    mkdirSync(to, { recursive: true });
    if (existsSync(from)) for (const f of readdirSync(from).filter((n) => n.endsWith('.json'))) writeFileSync(path.join(to, f), readFileSync(path.join(from, f)));
  }

  /** The check and the model it read (the seed repair needs the model to know each record's fields). */
  checkWithModel(manifest: Manifest): { verdict: Verdict; model: unknown } {
    this.syncCode();
    writeFileSync(path.join(this.dir, `${this.slug}.manifest.json`), JSON.stringify(manifest));
    try {
      const plan = planApp(this.slug, { specDir: this.dir });
      const route = (i: Diagnostic): Problem => ({ where: i.where, message: i.message, owner: ownerOf(manifest, i.where, i.message) });
      return { verdict: { ran: 'model' in plan, errors: plan.diagnostics.errors.map(route), warnings: plan.diagnostics.warnings.map(route) }, model: plan.model ?? null };
    } catch (e) {
      return { verdict: { ran: false, errors: [{ where: '', message: `the generator stopped: ${(e as Error).message.slice(0, 200)}`, owner: { kind: 'other' } }], warnings: [] }, model: null };
    }
  }

  /** Replaces the workflow files (the Spec stage holds them in memory while its agents work). */
  workflows(files: Record<string, unknown>) {
    const dir = path.join(this.dir, 'workflows');
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    for (const [name, w] of Object.entries(files)) writeFileSync(path.join(dir, name), JSON.stringify(w));
  }

  /**
   * The check, and the files the generator would write for this manifest when it built its model (a live round writes
   * them, or hands this folder to `app:gen --spec=`). The manifest is left in this folder as it was checked.
   */
  plan(manifest: Manifest): { verdict: Verdict; files: EmitFile[] | null } {
    this.syncCode();
    writeFileSync(path.join(this.dir, `${this.slug}.manifest.json`), JSON.stringify(manifest));
    try {
      const plan = planApp(this.slug, { specDir: this.dir });
      const route = (i: Diagnostic): Problem => ({ where: i.where, message: i.message, owner: ownerOf(manifest, i.where, i.message) });
      const verdict: Verdict = { ran: 'model' in plan, errors: plan.diagnostics.errors.map(route), warnings: plan.diagnostics.warnings.map(route) };
      return { verdict, files: verdict.ran ? (plan.files ?? null) : null };
    } catch (e) {
      return { verdict: { ran: false, errors: [{ where: '', message: `the generator stopped: ${(e as Error).message.slice(0, 200)}`, owner: { kind: 'other' } }], warnings: [] }, files: null };
    }
  }

  check(manifest: Manifest): Verdict {
    this.syncCode();
    writeFileSync(path.join(this.dir, `${this.slug}.manifest.json`), JSON.stringify(manifest));
    let plan: ReturnType<typeof planApp>;
    try {
      plan = planApp(this.slug, { specDir: this.dir });
    } catch (e) {
      return { ran: false, errors: [{ where: '', message: `the generator stopped: ${(e as Error).message.slice(0, 200)}`, owner: { kind: 'other' } }], warnings: [] };
    }
    const route = (i: Diagnostic): Problem => ({ where: i.where, message: i.message, owner: ownerOf(manifest, i.where, i.message) });
    return { ran: 'model' in plan, errors: plan.diagnostics.errors.map(route), warnings: plan.diagnostics.warnings.map(route) };
  }
}

/**
 * modctl's planApp on the app's own spec folder as it is on disk (specs/<slug>): exactly app:check's check (its errors and
 * warnings), and the files app:gen would write. In process, without a CLI's start-up.
 */
export function planOnDisk(slug: string): { errors: Diagnostic[]; warnings: Diagnostic[]; files: EmitFile[] | null } {
  try {
    const plan = planApp(slug, {});
    return { errors: plan.diagnostics.errors, warnings: plan.diagnostics.warnings, files: 'model' in plan ? (plan.files ?? null) : null };
  } catch (e) {
    return { errors: [{ where: '', message: `the generator stopped: ${(e as Error).message.slice(0, 200)}` }], warnings: [], files: null };
  }
}

/** "booknook.manifest.json#/frontend/pages/shop/view/1" → "pages/shop/view/1": a place in the manifest, for prompts. */
export const pointer = (where: string) => where.slice(where.indexOf('#') + 1).replace(/^\/(frontend|backend)\//, '');
