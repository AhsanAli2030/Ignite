/**
 * Checked TypeScript modules: small pieces of an app's server logic, for what the JSON language can't express. They live
 * in specs/<app>/code/api and are copied into the project. A declared contract (name, inputs, what comes back) keeps
 * everything that uses them checked, the project's compiler checks the code itself, and an allow-list keeps a module to
 * its job. The allow-list catches mistakes; it is not a sandbox, because a module runs inside the API.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Diagnostics } from './diagnostics';
import type { AppModel } from './model';

const ALLOWED = new Set(['../../platform/code', 'zod']);
const FORBIDDEN: [RegExp, string][] = [
  [/\bprocess\s*\./, 'process (a module gets what it needs from its context)'],
  [/\bfetch\s*\(/, 'network calls'],
  [/\beval\s*\(/, 'eval'],
  [/\bnew\s+Function\b/, 'new Function'],
  [/\brequire\s*\(/, 'require'],
  [/\bimport\s*\(/, 'dynamic import'],
  [/\bglobalThis\b/, 'globalThis'],
];

/** What's wrong with a module's source, as sentences. Studio asks this before it accepts one. */
export function codeProblems(source: string): string[] {
  const out: string[] = [];
  for (const m of source.matchAll(/(?:from|import)\s+['"]([^'"]+)['"]/g)) {
    if (!ALLOWED.has(m[1]) && !m[1].startsWith('./')) out.push(`imports "${m[1]}": a module may only import ../../platform/code, zod and its neighbours`);
  }
  for (const [re, what] of FORBIDDEN) if (re.test(source)) out.push(`uses ${what}, which a module can't`);
  // the gateway's shapes: create(entity, write) · update(entity, id, write) · delete(entity, id)
  if (/c\.write\.update\(\s*(['"`][^'"`]+['"`])\s*,\s*(async\s*)?\(/.test(source)) out.push("c.write.update takes the entity, the record's id, then the write: c.write.update('Order', id, () => c.tx.order.update({ where: { id }, data }))");
  if (/c\.write\.delete\(\s*(['"`][^'"`]+['"`])\s*,\s*(async\s*)?\(/.test(source)) out.push("c.write.delete takes the entity and the record's id: c.write.delete('Order', id)");
  return out;
}

export function codeFiles(model: AppModel): { name: string; source: string }[] {
  const dir = join(model.specDir, 'code', 'api');
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith('.ts')).sort().map((name) => ({ name, source: readFileSync(join(dir, name), 'utf8') }));
}

export function checkCode(model: AppModel, d: Diagnostics): void {
  const files = new Map(codeFiles(model).map((f) => [f.name.replace(/\.ts$/, ''), f.source]));
  for (const [name, source] of files) for (const p of codeProblems(source)) d.error(`code/api/${name}.ts`, p);
  const exported = (source: string, name: string) => new RegExp(`export\\s+(const|function|async\\s+function)\\s+${name}\\b`).test(source);
  for (const p of model.procedures) {
    if (!p.code) continue;
    const source = files.get(p.code);
    if (source === undefined) d.error(`${p.where}/code`, `there is no code/api/${p.code}.ts`);
    else if (!exported(source, 'run')) d.error(`code/api/${p.code}.ts`, 'a procedure module exports a function called run');
  }
  for (const [name, fn] of model.functions) {
    const source = files.get(fn.file);
    if (source === undefined) d.error(fn.where, `there is no code/api/${fn.file}.ts`);
    else if (!exported(source, name)) d.error(`code/api/${fn.file}.ts`, `it doesn't export a function called ${name}`);
  }
}
