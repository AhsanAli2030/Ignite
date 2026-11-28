/**
 * Writing an agent's file: the checker first, then the disk. A change also saves what it overwrites (touched.json +
 * before/), in the format the API's undo reads (studio/api/src/studio/site/snapshot.ts).
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT, siteDir, writeAtomic } from './common.ts';
import { checkFile, pathProblem, type CheckCtx } from './checker.ts';
import { LiveTypes, syntaxErrors, type LiveTypesClient } from './live-types.ts';

export class Snapshot {
  private list: { rel: string; backup: string | null }[] = [];
  private seen = new Set<string>();
  constructor(private readonly jobDir: string) {}

  /** Saves a file as it is now, the first time it is touched. `abs`: anywhere under gen-sites/ or site-specs/. */
  save(abs: string) {
    const rel = path.relative(ROOT, abs);
    if (this.seen.has(rel)) return;
    this.seen.add(rel);
    let backup: string | null = null;
    if (existsSync(abs)) {
      mkdirSync(path.join(this.jobDir, 'before'), { recursive: true });
      backup = `${this.list.length}.bak`;
      copyFileSync(abs, path.join(this.jobDir, 'before', backup));
    }
    this.list.push({ rel, backup });
    writeFileSync(path.join(this.jobDir, 'touched.json'), JSON.stringify(this.list));
  }

  get touched() {
    return this.list.map((t) => t.rel);
  }
}

export type PutResult = { ok: true; fixed: string[] } | { ok: false; reasons: string[] };

export class SiteFiles {
  readonly dir: string;
  /** `types`: the live compiler, in this thread (`LiveTypes`: `put` and `edit` check with it) or the Build's in its own (`LiveTypesClient`: `putChecked`, `editChecked`). */
  constructor(slug: string, private readonly ctx: CheckCtx, private readonly snapshot?: Snapshot, private readonly types?: LiveTypes | LiveTypesClient) {
    this.dir = siteDir(slug);
  }

  /** The check this site's files are held to (the build adds media to it as they land). */
  checkCtx(): CheckCtx { return this.ctx; }

  /** The checker, then the live compiler, then the disk: code that doesn't type-check never reaches the site. */
  put(rel: string, code: string): PutResult {
    if (this.types && !(this.types instanceof LiveTypes)) throw new Error('This site’s compiler answers later: write with putChecked');
    const r = checkFile(rel, code, this.ctx);
    if (!r.ok) return { ok: false, reasons: r.reasons };
    const typeErrors = this.types?.check(rel, r.code) ?? [];
    this.types?.forget(rel); // (the file on disk is the next check's: still the good one when this one is refused)
    if (typeErrors.length) return { ok: false, reasons: [`Type errors: ${typeErrors.join('; ')}`] };
    return this.write(rel, r.code, r.fixed);
  }

  /** As `put`, with the compiler in its own thread: the other writers go on meanwhile. */
  async putChecked(rel: string, code: string): Promise<PutResult> {
    if (!this.types || this.types instanceof LiveTypes) return this.put(rel, code);
    const r = checkFile(rel, code, this.ctx);
    if (!r.ok) return { ok: false, reasons: r.reasons };
    const typeErrors = await this.types.check(rel, r.code);
    if (typeErrors.length) return { ok: false, reasons: [`Type errors: ${typeErrors.join('; ')}`] };
    return this.write(rel, r.code, r.fixed);
  }

  /**
   * The checker and the file's syntax, then the disk, at once: what a section writer's call does while twelve write (its types are read after, off the call:
   * build-run's Looks, which sends a part whose types fail back to a writer).
   */
  putQuick(rel: string, code: string): PutResult {
    const r = checkFile(rel, code, this.ctx);
    if (!r.ok) return { ok: false, reasons: r.reasons };
    const syntax = syntaxErrors(rel, r.code);
    if (syntax.length) return { ok: false, reasons: [`Syntax errors: ${syntax.join('; ')}`] };
    return this.write(rel, r.code, r.fixed);
  }

  private write(rel: string, code: string, fixed: string[]): PutResult {
    const abs = path.join(this.dir, rel);
    this.snapshot?.save(abs);
    writeAtomic(abs, code);
    return { ok: true, fixed };
  }

  /** The file with one exact piece replaced, or why it can't be. */
  private replaced(rel: string, find: string, replace: string): { ok: true; text: string } | { ok: false; reasons: string[] } {
    const where = pathProblem(rel);
    if (where) return { ok: false, reasons: [where] };
    const abs = path.join(this.dir, rel);
    if (!existsSync(abs)) return { ok: false, reasons: [`There is no ${rel}`] };
    const text = readFileSync(abs, 'utf8');
    const at = text.indexOf(find);
    if (at === -1) return { ok: false, reasons: ['That text isn’t in the file: read it again and copy it exactly.'] };
    if (text.indexOf(find, at + 1) !== -1) return { ok: false, reasons: ['That text appears more than once: include more around it.'] };
    return { ok: true, text: text.slice(0, at) + replace + text.slice(at + find.length) };
  }

  /** Replaces one exact piece of a file. */
  edit(rel: string, find: string, replace: string): PutResult {
    const r = this.replaced(rel, find, replace);
    return r.ok ? this.put(rel, r.text) : r;
  }

  async editChecked(rel: string, find: string, replace: string): Promise<PutResult> {
    const r = this.replaced(rel, find, replace);
    return r.ok ? this.putChecked(rel, r.text) : r;
  }

  remove(rel: string): PutResult {
    const where = pathProblem(rel);
    if (where) return { ok: false, reasons: [where] };
    const abs = path.join(this.dir, rel);
    if (!existsSync(abs)) return { ok: false, reasons: [`There is no ${rel}`] };
    this.snapshot?.save(abs);
    rmSync(abs);
    return { ok: true, fixed: [] };
  }

  /** Reads any source file of the site except its settings. */
  read(rel: string): string | null {
    if (rel.includes('..') || path.isAbsolute(rel) || !rel.startsWith('src/') || /\.env/.test(rel)) return null;
    const abs = path.join(this.dir, rel);
    return existsSync(abs) && statSync(abs).isFile() ? readFileSync(abs, 'utf8') : null;
  }

  exists(rel: string) {
    return existsSync(path.join(this.dir, rel));
  }

  /** The files agents may write, for orientation: what `put` accepts (so not the kit's two bridge files, nor the pages' layout, which Studio writes). */
  list(): string[] {
    const out: string[] = [];
    const walk = (d: string) => {
      for (const n of readdirSync(path.join(this.dir, d))) {
        const rel = path.posix.join(d, n);
        if (statSync(path.join(this.dir, rel)).isDirectory()) walk(rel);
        else out.push(rel);
      }
    };
    for (const d of ['src/app/(pages)', 'src/sections', 'src/components', 'src/site/chrome']) if (existsSync(path.join(this.dir, d))) walk(d);
    return out.filter((f) => !pathProblem(f)).sort();
  }
}
