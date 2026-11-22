/**
 * The text dictionary: the defaults table, its pure helpers, the generator's check and the docs.
 * (text-lint.ts checks the other direction: the kit uses only known keys, and every key.)
 *
 *   bun test/app/text.ts
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fillText, pickForm, placeholdersOf, PLURAL_FORMS, TEXT_DEFAULTS, TEXT_FILTERS, type TextValue } from '../../runtime/web/text-defaults';
import { Diagnostics } from '../../src/app/diagnostics';
import { checkText, textDoc, textFor } from '../../src/app/text';

let failures = 0;
function check(label: string, ok: boolean, detail = ''): void {
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${ok || !detail ? '' : ` — ${detail}`}`);
  if (!ok) failures++;
}
const DEFAULTS: Record<string, TextValue> = TEXT_DEFAULTS;

console.log('\ndefaults');
const source = readFileSync(join(import.meta.dir, '..', '..', 'runtime', 'web', 'text-defaults.ts'), 'utf8');
// it imports only its family files, and those import nothing but each other (the generator and the kit both load them)
const famDir = join(import.meta.dir, '..', '..', 'runtime', 'web');
const famFiles = readdirSync(famDir).filter((f) => /^text-defaults-[a-z-]+\.ts$/.test(f));
const importsOk = (src: string) => [...src.matchAll(/^\s*import\s.*from\s+'([^']+)'/gm)].every((m) => /^\.\/text-defaults-[a-z-]+$/.test(m[1]));
check('text-defaults.ts imports only its family files (the generator and the kit both load it)', importsOk(source));
check('the family text files import nothing but each other', famFiles.every((f) => importsOk(readFileSync(join(famDir, f), 'utf8'))));
const keys = Object.keys(DEFAULTS);
// a family of keys may end in a value it is for (`kind.recurrence.freq.DAILY`, `el.job.status.done`)
const KEY = /^[a-z][A-Za-z]*(\.[a-z][A-Za-z0-9]*){1,2}(\.[A-Za-z][A-Za-z0-9_]*)?$/;
check('keys are area.leaf or area.sub.leaf (and a value)', keys.every((k) => KEY.test(k)), keys.filter((k) => !KEY.test(k)).join(', '));
const plural = keys.filter((k) => typeof DEFAULTS[k] !== 'string');
check('every plural default has "other"', plural.every((k) => typeof (DEFAULTS[k] as Record<string, string>).other === 'string'));
check('plural defaults use only CLDR forms or exact counts ("0")', plural.every((k) => Object.keys(DEFAULTS[k]).every((f) => (PLURAL_FORMS as readonly string[]).includes(f) || /^\d+$/.test(f))));
const badFilter = keys.filter((k) => {
  const v = DEFAULTS[k];
  return (typeof v === 'string' ? [v] : Object.values(v)).some((s) => [...s.matchAll(/\{[A-Za-z][A-Za-z0-9]*\|([a-z]+)\}/g)].some((m) => !(TEXT_FILTERS as readonly string[]).includes(m[1])));
});
check('defaults use only known filters', badFilter.length === 0, badFilter.join(', '));
check('no default has a stray brace', keys.every((k) => (typeof DEFAULTS[k] === 'string' ? [DEFAULTS[k] as string] : Object.values(DEFAULTS[k])).every((s) => !/[{}]/.test(s.replace(/\{[A-Za-z][A-Za-z0-9]*(\|[a-z]+)?\}/g, '')))));

console.log('\npickForm / fillText');
check('one / other in en-US', pickForm({ one: 'a', other: 'b' }, 1, 'en-US') === 'a' && pickForm({ one: 'a', other: 'b' }, 2, 'en-US') === 'b');
check('an exact count wins over its category', pickForm({ '0': 'none', one: 'a', other: 'b' } as TextValue, 0, 'en-US') === 'none');
check('a form the text lacks falls back to other', pickForm({ other: 'b' }, 1, 'en-US') === 'b');
check('a plain string ignores the count', pickForm('x', 3, 'en-US') === 'x');
check('an unknown locale falls back to other', pickForm({ one: 'a', other: 'b' }, 2, 'xx-invalid-locale') === 'b');
check('numbers are formatted for the locale', fillText('{n} items', { n: 1234 }, 'en-US') === '1,234 items');
check('filters lower / upper / cap', fillText('{a|lower} {b|upper} {c|cap}', { a: 'Order', b: 'sku', c: 'paid' }, 'en-US') === 'order SKU Paid');
check('a missing value stays visible', fillText('Hi {name}', {}, 'en-US') === 'Hi {name}');
check('placeholdersOf reads every plural form', placeholdersOf({ one: '{n} {entity}', other: '{n} {entities}' }).sort().join() === 'entities,entity,n');

console.log('\ncheckText');
const d = new Diagnostics();
const out = checkText({ 'cart.title': 'Your bag', 'cart.items': { one: '{n} piece', other: '{n} pieces' }, 'page.notFound.title': '{brand}: not here' }, 'en-US', d);
check('valid overrides pass and are returned as given', d.items.length === 0 && Object.keys(out).length === 3, d.format());
const bad = new Diagnostics();
checkText({ nope: 'x', 'cart.title': 'A {missing}', 'cart.items': { one: 'x' } }, 'en-US', bad);
check('unknown key, unknown placeholder and missing "other" are errors', bad.errors.length === 3, bad.format());
check('the document title template resolves from text', textFor('page.documentTitle', {}, { title: '%s', brand: 'Acme' }, 'en-US') === '%s · Acme');
check('an override changes the template', textFor('page.documentTitle', { 'page.documentTitle': '{brand} — {title}' }, { title: '%s', brand: 'Acme' }, 'en-US') === 'Acme — %s');

console.log('\nTEXT.md');
const doc = textDoc();
check('lists every key', keys.every((k) => doc.includes(`\`${k}\``)));
const committed = readFileSync(join(import.meta.dir, '..', '..', '..', '..', 'docs', 'app-spec', 'TEXT.md'), 'utf8');
check('docs/app-spec/TEXT.md is up to date (run `bun run app:schemas`)', committed === `${doc}\n`);

console.log(`\n${failures ? '✗' : '✓'} text: ${failures} failure(s); ${keys.length} keys, ${plural.length} count-dependent`);
process.exit(failures ? 1 : 0);
