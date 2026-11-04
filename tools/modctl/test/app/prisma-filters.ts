/**
 * What the generator sends Prisma when a yes/no field is filtered by a list. Prisma has no `in` for booleans, so
 * `{ "published": [true] }` once compiled to `{ published: { in: [true] } }` and every public list of the app failed
 * with a 500 (joinery, 2026-11-03). This copies the ShopCart spec, plants such lists in a public filter
 * (`publicWhere`, compiled by staticWhere) and in a workflow condition (compileWhere), and asserts the emitted code
 * holds an equality, a negation or no condition — never `in` on a yes/no field.
 *
 *   bun test/app/prisma-filters.ts
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REPO } from '../../src/manifests';
import { planApp } from '../../src/app/pipeline';

type Json = any;
const root = mkdtempSync(join(tmpdir(), 'prisma-filters-'));
const dir = join(root, 'shopcart');
let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) console.log(`  ✓ ${name}`);
  else {
    failed++;
    console.log(`  ✗ ${name}${detail ? `\n      ${detail}` : ''}`);
  }
};

try {
  cpSync(join(REPO, 'specs', 'shopcart'), dir, { recursive: true });
  const file = join(dir, 'shopcart.manifest.json');
  const m: Json = JSON.parse(readFileSync(file, 'utf8'));
  const entity = (name: string) => m.backend.entities.find((e: Json) => e.model === name);
  entity('Category').publicWhere = { isActive: [true] }; // one value: equality
  entity('Brand').publicWhere = { isActive: [true, false] }; // both values: no condition
  entity('ShippingMethod').publicWhere = { isActive: { nin: [false] } }; // one value out: negation
  writeFileSync(file, JSON.stringify(m, null, 2));
  // a workflow condition (compileWhere): the variants a product's "from" price is the minimum of
  const frag = join(dir, 'workflows', '_shared.fragments.json');
  const text = readFileSync(frag, 'utf8');
  if (!text.includes('"where": {"isActive": true}')) throw new Error('the fixture moved: _shared.fragments.json has no "where": {"isActive": true}');
  writeFileSync(frag, text.replaceAll('"where": {"isActive": true}', '"where": {"isActive": [true]}'));

  const plan = planApp('shopcart', { specDir: dir });
  const errors = plan.diagnostics.errors;
  check('the copy with yes/no lists still passes the check', !errors.length, errors.slice(0, 3).map((e) => `${e.where}: ${e.message}`).join(' · '));
  if (!('files' in plan)) throw new Error('no plan');
  const code = plan.files.map((f) => `${f.path}\n${f.contents}`).join('\n');
  const flat = code.replace(/\s+/g, '');

  const meta = plan.files.find((f) => f.path.endsWith('shopcart.meta.ts'))?.contents ?? '';
  const publicWhere = (model: string) => {
    const at = meta.indexOf(`name: "${model}"`) >= 0 ? meta.indexOf(`name: "${model}"`) : meta.indexOf(`name: '${model}'`);
    const block = at >= 0 ? meta.slice(at, at + 4000) : '';
    return /public:\s*\{[^]*?where:\s*(\{[^\n]*?\})\s*,/.exec(block)?.[1]?.replace(/\s+/g, '') ?? '(not found)';
  };
  check('publicWhere [true] → equality', publicWhere('Category') === '{"isActive":true}', `Category: ${publicWhere('Category')}`);
  check('publicWhere [true, false] → no condition', publicWhere('Brand') === '{}', `Brand: ${publicWhere('Brand')}`);
  check('publicWhere nin [false] → not false', publicWhere('ShippingMethod') === '{"isActive":{"not":false}}', `ShippingMethod: ${publicWhere('ShippingMethod')}`);
  // the "from" price: the minimum over the product's variants, those `isActive: [true]` (spread into the aggregate's where)
  check('a workflow condition [true] → equality', flat.includes('...{isActive:true}'), 'no `...{ isActive: true }` in the workflow code');
  if (!code.includes('isActive')) throw new Error('the emitted code has no isActive at all: the test reads the wrong files');
  const bad = /isActive"?:\{"?in"?:\[|isActive"?:\{"?notIn"?:\[/.exec(flat);
  check('never `in` / `notIn` on a yes/no field', !bad, bad ? `found ${bad[0]}` : '');
} finally {
  rmSync(root, { recursive: true, force: true });
}
console.log(`\n${failed ? '✗' : '✓'} prisma filters: ${failed ? `${failed} failed` : 'yes/no lists compile to what Prisma takes'}`);
process.exit(failed ? 1 : 0);
