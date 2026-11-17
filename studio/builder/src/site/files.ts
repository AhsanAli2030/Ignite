/**
 * Writing an agent's file: the checker first, then the disk. A change also saves what it overwrites (touched.json +
 * before/), in the format the API's undo reads (studio/api/src/studio/site/snapshot.ts).
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT, siteDir, writeAtomic } from './common.ts';
import { checkFile, pathProblem, type CheckCtx } from './checker.ts';
import { PAGES_LAYOUT } from './generate.ts';
import type { LiveTypes } from './live-types.ts';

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
  constructor(slug: string, private readonly ctx: CheckCtx, private readonly snapshot?: Snapshot, private readonly types?: LiveTypes) {
    this.dir = siteDir(slug);
  }

  /** The checker, then the live compiler, then the disk: code that doesn't type-check never reaches the site. */
  put(rel: string, code: string): PutResult {
    const r = checkFile(rel, code, this.ctx);
    if (!r.ok) return { ok: false, reasons: r.reasons };
    const typeErrors = this.types?.check(rel, r.code) ?? [];
    if (typeErrors.length) {
      this.types?.forget(rel); // the file on disk is still the good one
      return { ok: false, reasons: [`Type errors: ${typeErrors.join('; ')}`] };
    }
    this.types?.forget(rel);
    const abs = path.join(this.dir, rel);
    this.snapshot?.save(abs);
    writeAtomic(abs, r.code);
    return { ok: true, fixed: r.fixed };
  }

  /** Replaces one exact piece of a file. */
  edit(rel: string, find: string, replace: string): PutResult {
    const where = pathProblem(rel);
    if (where) return { ok: false, reasons: [where] };
    const abs = path.join(this.dir, rel);
    if (!existsSync(abs)) return { ok: false, reasons: [`There is no ${rel}`] };
    const text = readFileSync(abs, 'utf8');
    const at = text.indexOf(find);
    if (at === -1) return { ok: false, reasons: ['That text isn’t in the file: read it again and copy it exactly.'] };
    if (text.indexOf(find, at + 1) !== -1) return { ok: false, reasons: ['That text appears more than once: include more around it.'] };
    return this.put(rel, text.slice(0, at) + replace + text.slice(at + find.length));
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

  /** The files agents write, for orientation: not the kit's two bridge files, nor the pages' layout, which Studio writes. */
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
    return out.filter((f) => f !== 'src/components/studio-bridge.tsx' && f !== 'src/components/studio-point.ts' && f !== PAGES_LAYOUT).sort();
  }
}
