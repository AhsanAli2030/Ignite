/**
 * Negative fixtures for the view compiler: copy the VOLT spec, plant ONE typical mistake per
 * rule group (scope and paths, public data, sources, links, actions, forms and wizards, HTML
 * content, fragments, structure), and assert `app:check` reports it at the right JSON pointer
 * with a useful message. The clean copy must stay clean.
 *
 *   bun test/app/views-negative.ts
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { REPO } from '../../src/manifests';
import { planApp } from '../../src/app/pipeline';

type Json = any;
interface Case {
  name: string;
  mutate: (doc: Json) => void;
  where: RegExp;
  message: RegExp;
}

const SPEC = join(REPO, 'specs', 'volt');
const M = 'volt.manifest.json';
const page = (doc: Json, id: string) => doc.frontend.pages.find((p: Json) => p.id === id);
const add = (doc: Json, id: string, node: Json) => page(doc, id).view.push(node);
/** The first node (depth-first) that `hit` accepts. */
function find(node: Json, hit: (n: Json) => boolean): Json {
  if (Array.isArray(node)) for (const x of node) {
    const f = find(x, hit);
    if (f) return f;
  }
  else if (node && typeof node === 'object') {
    if (hit(node)) return node;
    for (const v of Object.values(node)) {
      const f = find(v, hit);
      if (f) return f;
    }
  }
  return undefined;
}
/** Removes the first node that `hit` accepts from whichever list holds it. */
function remove(node: Json, hit: (n: Json) => boolean): boolean {
  if (Array.isArray(node)) {
    const i = node.findIndex((x) => x && typeof x === 'object' && hit(x));
    if (i >= 0) return node.splice(i, 1).length > 0;
    return node.some((x) => remove(x, hit));
  }
  return !!node && typeof node === 'object' && Object.values(node).some((v) => remove(v, hit));
}
const at = (pageId: string, rest = '') => new RegExp(`volt\\.manifest\\.json#/frontend/pages/${pageId}/view/\\d+${rest}`);

const cases: Case[] = [
  // ── scope and paths ─────────────────────────────────────────────────────────
  {
    name: 'a $path to an alias nothing defines',
    mutate: (d) => add(d, 'home', { el: 'p', text: 'Hi {$member.firstName}' }),
    where: at('home'),
    message: /unknown \$member/,
  },
  {
    name: 'a relation read past its label fields',
    mutate: (d) => add(d, 'my-bookings', { el: 'each', as: 'x', source: { entity: 'Booking', limit: 3 }, children: [{ el: 'p', text: '{$x.session.capacity}' }] }),
    where: at('my-bookings', '/children/0'),
    message: /a related ClassSession carries only/,
  },
  {
    name: 'an unknown formatter',
    mutate: (d) => add(d, 'class', { el: 'p', text: '{cash:$page.type.name}' }),
    where: at('class'),
    message: /unknown formatter "cash:"/,
  },
  {
    name: 'a condition on a state the workflow does not have',
    mutate: (d) => add(d, 'desk-session', { el: 'p', when: { '$page.session.state': 'DONE' }, text: 'Done' }),
    where: at('desk-session', '/when'),
    message: /"DONE" is not a ClassSession/,
  },
  // ── public data ─────────────────────────────────────────────────────────────
  {
    name: 'a private field on a public list',
    mutate: (d) => add(d, 'schedule', { el: 'each', as: 'x', source: { entity: 'ClassSession', public: true, limit: 3 }, children: [{ el: 'p', text: '{$x.cancelledAt}' }] }),
    where: at('schedule', '/children/0'),
    message: /ClassSession\.cancelledAt is not public/,
  },
  {
    name: 'signed-in API rows on a page anyone can open',
    mutate: (d) => add(d, 'home', { el: 'each', as: 'x', source: { entity: 'Booking', limit: 3 }, children: [{ el: 'p', text: '{$x.className}' }] }),
    where: at('home', '/source'),
    message: /anyone can see this, but Booking rows come from the signed-in API/,
  },
  {
    name: 'an unread count for visitors who may not be signed in',
    mutate: (d) => add(d, 'home', { el: 'stat', source: 'notifications' }),
    where: at('home'),
    message: /unread notifications need a signed-in viewer/,
  },
  // ── sources ─────────────────────────────────────────────────────────────────
  {
    name: 'a date range on an entity without ui.dateField',
    mutate: (d) => add(d, 'coaches', { el: 'each', as: 'x', source: { entity: 'Coach', public: true, range: { days: 7 } }, children: [{ el: 'p', text: '{$x.name}' }] }),
    where: at('coaches', '/source/range'),
    message: /Coach has no ui\.dateField for a date range/,
  },
  {
    name: 'a list filtered on a text field',
    mutate: (d) =>
      add(d, 'schedule', { el: 'each', as: 'x', source: { entity: 'ClassSession', public: true, filter: { where: { title: 'Reset' } } }, children: [{ el: 'p', text: '{$x.title}' }] }),
    where: at('schedule', '/source/filter/where/title'),
    message: /lists filter on enum, boolean or relation fields; ClassSession\.title is string/,
  },
  // ── links ───────────────────────────────────────────────────────────────────
  {
    name: 'a link to a page that does not exist',
    mutate: (d) => add(d, 'home', { el: 'a', text: 'Shop', to: 'shop' }),
    where: at('home'),
    message: /unknown page "shop"/,
  },
  {
    name: 'a link that leaves out its page’s params',
    mutate: (d) => add(d, 'home', { el: 'a', text: 'Iron Hour', to: 'class' }),
    where: at('home'),
    message: /page "class" \(\/classes\/\[slug\]\) needs params\.slug/,
  },
  // ── actions ─────────────────────────────────────────────────────────────────
  {
    name: 'a transition run on the wrong kind of record',
    mutate: (d) =>
      add(d, 'desk-today', { el: 'each', as: 'x', source: { entity: 'ClassSession', limit: 3 }, children: [{ el: 'button', text: 'Cancel', action: { transition: 'bookingFlow.cancel', record: '$x' } }] }),
    where: at('desk-today', '/children/0/action/record'),
    message: /\$x is a ClassSession, but this action runs on Booking/,
  },
  {
    name: 'a button for a system-only transition',
    mutate: (d) => add(d, 'desk-session', { el: 'button', text: 'Complete', action: { transition: 'sessionFlow.complete', record: '$page.session' } }),
    where: at('desk-session', '/action/transition'),
    message: /sessionFlow\.complete is system-only/,
  },
  {
    name: 'a submit button outside any form',
    mutate: (d) => add(d, 'home', { el: 'button', text: 'Go', action: 'submit' }),
    where: at('home', '/action'),
    message: /a "submit" button sits in a form or wizard/,
  },
  // ── forms and wizards ───────────────────────────────────────────────────────
  {
    name: 'an input the form’s action does not take',
    mutate: (d) => (find(page(d, 'login'), (n) => n.el === 'input' && n.name === 'email').name = 'username'),
    where: /volt\.manifest\.json#\/frontend\/pages\/login\/view\/.*\/name$/,
    message: /"username" is not an input of this form's action/,
  },
  {
    name: 'a wizard that registers before asking for a required field',
    mutate: (d) => {
      if (!remove(page(d, 'join'), (n) => n.el === 'input' && n.name === 'lastName')) throw new Error('no lastName input in join');
    },
    where: /volt\.manifest\.json#\/frontend\/pages\/join\/view\/.*\/steps\/1\/run$/,
    message: /step "about" runs an action that needs "lastName"/,
  },
  // ── HTML content ────────────────────────────────────────────────────────────
  {
    name: 'a paragraph inside a button',
    mutate: (d) => add(d, 'home', { el: 'button', action: 'toggleTheme', children: [{ el: 'p', text: 'Theme' }] }),
    where: at('home', '/children/0'),
    message: /<p> can't sit inside text/,
  },
  {
    name: 'a quote in a class (markup injection)',
    mutate: (d) => (page(d, 'home').view[0].class = 'text-primary" onclick="alert(1)'),
    where: /volt\.manifest\.json#\/frontend\/pages\/(home|\d+)\/view\/0\/class/,
    message: /Tailwind classes only/,
  },
  // ── the schema, inside view trees (a union's "Invalid input" is unwrapped) ───
  {
    name: 'an unknown key in a list source',
    mutate: (d) => add(d, 'schedule', { el: 'each', as: 'x', source: { entity: 'ClassSession', public: true, filter: { title: 'Reset' } }, children: [] }),
    where: /volt\.manifest\.json#\/frontend\/pages\/(schedule|\d+)\/view\/\d+\/source\/filter$/,
    message: /Unrecognized key: "title"/,
  },
  {
    name: 'an element that does not exist',
    mutate: (d) => add(d, 'home', { el: 'sparkle', text: 'Hi' }),
    where: /volt\.manifest\.json#\/frontend\/pages\/\d+\/view\/\d+\/el$/,
    message: /Invalid discriminator value\. Expected 'div'/,
  },
  // ── fragments and structure ─────────────────────────────────────────────────
  {
    name: 'a fragment that includes itself',
    mutate: (d) => {
      const v = d.frontend.views.marquee;
      (Array.isArray(v) ? v : v.children).push({ el: 'use', view: 'marquee' });
    },
    where: /volt\.manifest\.json#\/frontend\/views\/marquee\/\d+\/view$/,
    message: /view fragment "marquee" includes itself/,
  },
  {
    name: 'a page with both a view and blocks',
    mutate: (d) => (page(d, 'coaches').content = []),
    where: /volt\.manifest\.json#\/frontend\/pages\/coaches$/,
    message: /a page has `view` or `content`, not both/,
  },
];

/** Valid trees that must stay clean — and, where `expect` is given, compile as intended. */
interface Clean {
  name: string;
  mutate: (doc: Json) => void;
  file?: string;
  expect?: RegExp;
}
const valid: Clean[] = [
  {
    name: 'a tbody each holds table rows, and its empty slot is a row too',
    mutate: (d) =>
      add(d, 'desk-today', {
        el: 'table',
        children: [
          { el: 'thead', children: [{ el: 'tr', children: [{ el: 'th', text: 'Class' }] }] },
          {
            el: 'each',
            tag: 'tbody',
            as: 'x',
            source: { entity: 'ClassSession', limit: 3 },
            empty: [{ el: 'tr', children: [{ el: 'td', text: 'Nothing today' }] }],
            children: [{ el: 'tr', children: [{ el: 'td', text: '{$x.title}' }] }],
          },
        ],
      }),
  },
  {
    name: "a wizard step requires what a later step's action needs (not only the next one's)",
    mutate: (d) => {
      const w = find(page(d, 'join'), (n) => n.el === 'wizard');
      const choice = find(w.steps[2], (n) => n.el === 'choice' && n.name === 'plan');
      remove(w.steps[2], (n) => n === choice);
      w.steps[0].children.push(choice);
    },
    file: 'web/src/app-gen/views/pages/join.tsx',
    expect: /\{ id: "account",[^}]*required: \{[^}]*plan: "Plan"/,
  },
];

let failed = 0;
const root = mkdtempSync(join(tmpdir(), 'views-negative-'));
try {
  const fresh = () => {
    const dir = join(root, 'volt');
    rmSync(dir, { recursive: true, force: true });
    cpSync(SPEC, dir, { recursive: true });
    return dir;
  };
  const clean = planApp('volt', { specDir: fresh() });
  if (clean.diagnostics.errors.length) {
    console.log(`✗ the unmodified copy has errors:\n${clean.diagnostics.format()}`);
    process.exit(1);
  }
  console.log('  ✓ unmodified spec: 0 errors');
  for (const c of cases) {
    const dir = fresh();
    const path = join(dir, M);
    const doc = JSON.parse(readFileSync(path, 'utf8'));
    c.mutate(doc);
    writeFileSync(path, JSON.stringify(doc, null, 2));
    const errors = planApp('volt', { specDir: dir }).diagnostics.errors;
    const hit = errors.find((e) => c.where.test(e.where) && c.message.test(e.message));
    if (hit) console.log(`  ✓ ${c.name}\n      ${hit.where}: ${hit.message}`);
    else {
      failed++;
      console.log(`  ✗ ${c.name} — not reported. Errors were:\n${errors.map((e) => `      ${e.where}: ${e.message}`).join('\n') || '      (none)'}`);
    }
  }
  for (const c of valid) {
    const dir = fresh();
    const path = join(dir, M);
    const doc = JSON.parse(readFileSync(path, 'utf8'));
    c.mutate(doc);
    writeFileSync(path, JSON.stringify(doc, null, 2));
    const plan = planApp('volt', { specDir: dir });
    const errors = plan.diagnostics.errors;
    const text = c.file && 'files' in plan ? plan.files.find((x) => x.path === c.file)?.contents : undefined;
    const compiled = !c.expect || (text !== undefined && c.expect.test(text));
    if (!errors.length && compiled) console.log(`  ✓ ${c.name}`);
    else {
      failed++;
      const why = errors.length ? errors.map((e) => `      ${e.where}: ${e.message}`).join('\n') : `      ${c.file} doesn't match ${c.expect}`;
      console.log(`  ✗ ${c.name}:\n${why}`);
    }
  }
} finally {
  rmSync(root, { recursive: true, force: true });
}
const total = cases.length + valid.length;
console.log(`\n${failed ? '✗' : '✓'} view fixtures: ${total - failed}/${total} (${cases.length} planted mistakes caught, ${valid.length} valid trees clean)`);
process.exit(failed ? 1 : 0);
