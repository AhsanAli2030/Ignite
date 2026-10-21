/** Load a fixture module (def + workflow JSON + defaults) from the harness's
 *  own fixtures/ dir — the same three inputs `generate()` reads from
 *  template/modules/. */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { ModuleDef } from '../../../src/gen/def';
import type { WorkflowDoc } from '../../../src/gen/workflow';
import { EDGE } from './env';

export const FIXTURES = join(EDGE, 'fixtures');

export interface Fixture {
  name: string;
  def: ModuleDef;
  doc: WorkflowDoc | null;
  defaults: Map<string, string>;
  /** Absolute source paths, for copying into template/modules/. */
  files: { def: string; doc?: string; defaults?: string };
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

export async function loadFixture(name: string): Promise<Fixture> {
  const defPath = join(FIXTURES, `${name}.def.ts`);
  const mod = (await import(defPath)) as Record<string, ModuleDef>;
  const def = Object.values(mod)[0];
  const docPath = join(FIXTURES, `${name}.workflow.json`);
  const doc = existsSync(docPath) ? (JSON.parse(readFileSync(docPath, 'utf8')) as WorkflowDoc) : null;
  const defDir = join(FIXTURES, `${name}.defaults`);
  const defaults = new Map<string, string>();
  if (existsSync(defDir)) for (const f of walk(defDir).sort()) defaults.set(relative(defDir, f), readFileSync(f, 'utf8'));
  return {
    name,
    def: structuredClone(def),
    doc: doc ? structuredClone(doc) : null,
    defaults,
    files: { def: defPath, ...(doc ? { doc: docPath } : {}), ...(existsSync(defDir) ? { defaults: defDir } : {}) },
  };
}
