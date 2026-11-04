/**
 * A change's saved files, so it can be undone or fall back: `<jobDir>/touched.json` lists every file the change
 * touched, as it was before (`backup`: its copy in `<jobDir>/before/`; null: it didn't exist yet). The change agent
 * writes these (studio/builder/src/site/files.ts); an undo reads them, and saves what it overwrites the same way.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { REPO } from '../paths';

export type Touched = { rel: string; backup: string | null };

const listOf = (dir: string): Touched[] => {
  try {
    return JSON.parse(readFileSync(path.join(dir, 'touched.json'), 'utf8')) as Touched[];
  } catch {
    return [];
  }
};

/** Only paths inside the two folders a change may touch, whatever the file says. */
const allowed = (rel: string) => /^(gen-sites|site-specs)\/[a-z0-9-]+\//.test(rel) && !rel.split('/').includes('..');

/** Puts a job's touched files back. `saveTo`: a job folder that first saves what is being overwritten (an undo). */
export function restoreSnapshot(dir: string, saveTo?: string): number {
  const list = listOf(dir);
  const saved = saveTo ? listOf(saveTo) : [];
  const seen = new Set(saved.map((t) => t.rel));
  let n = 0;
  for (const t of list) {
    if (!allowed(t.rel)) continue;
    const abs = path.join(REPO, t.rel);
    if (saveTo && !seen.has(t.rel)) {
      seen.add(t.rel);
      let backup: string | null = null;
      if (existsSync(abs)) {
        mkdirSync(path.join(saveTo, 'before'), { recursive: true });
        backup = `${saved.length}.bak`;
        copyFileSync(abs, path.join(saveTo, 'before', backup));
      }
      saved.push({ rel: t.rel, backup });
    }
    if (t.backup && existsSync(path.join(dir, 'before', path.basename(t.backup)))) {
      mkdirSync(path.dirname(abs), { recursive: true });
      copyFileSync(path.join(dir, 'before', path.basename(t.backup)), abs);
    } else if (!t.backup) {
      rmSync(abs, { force: true });
    }
    n++;
  }
  if (saveTo) writeFileSync(path.join(saveTo, 'touched.json'), JSON.stringify(saved));
  return n;
}
