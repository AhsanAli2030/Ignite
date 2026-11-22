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
/** A place on each class session: an optional geo field, `venue`. */
const withGeo = (doc: Json) => { doc.backend.entities.find((e: Json) => e.model === 'ClassSession').fields.venue = 'geo?'; };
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
const LINKS9 = Array.from({ length: 9 }, (_, i) => ({ label: `Page ${i + 1}`, to: 'home' }));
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
  // ── query params, results, fragments with params, plurals ──────────────────
  {
    name: 'a list param the entity does not take',
    mutate: (d) => add(d, 'classes', { el: 'each', as: 'c', source: { entity: 'ClassType', public: true, query: { coachx: '$query.coach' } }, children: [{ el: 'p', text: '{$c.name}' }] }),
    where: at('classes', '/source/query/coachx'),
    message: /ClassType public lists take no "coachx" param/,
  },
  {
    name: 'a search form for a page that declares no query',
    mutate: (d) => add(d, 'classes', { el: 'form', action: { query: 'coaches' }, children: [{ el: 'button', action: 'submit', text: 'Go' }] }),
    where: at('classes', '/action/query'),
    message: /page "coaches" declares no `query` params/,
  },
  {
    name: '$result outside an action\'s onDone',
    mutate: (d) => add(d, 'home', { el: 'p', text: '{$result.bookingId}' }),
    where: at('home'),
    message: /\$result is an action's result/,
  },
  {
    name: 'a fragment used without a required param',
    mutate: (d) => {
      d.frontend.views = { ...(d.frontend.views ?? {}), sessionCard: { params: { s: {} }, children: [{ el: 'p', text: '{$s.title}' }] } };
      add(d, 'home', { el: 'use', view: 'sessionCard' });
    },
    where: at('home', '/with'),
    message: /view fragment "sessionCard" needs param "s"/,
  },
  {
    name: 'a fragment writing a literal param it does not declare',
    mutate: (d) => {
      d.frontend.views = { ...(d.frontend.views ?? {}), badge: { params: { tone: { default: 'muted' } }, children: [{ el: 'span', class: 'text-{@size}', text: 'New' }] } };
      add(d, 'home', { el: 'use', view: 'badge' });
    },
    where: /frontend\/views\/badge/,
    message: /"\{@size\}" is not a literal param of "badge"/,
  },
  {
    name: 'several values for an input that holds one',
    mutate: (d) => {
      page(d, 'classes').query = { intensity: { of: 'ClassType.intensity' } };
      add(d, 'classes', { el: 'form', action: { query: 'classes' }, children: [{ el: 'choice', name: 'intensity', as: 'o', multiple: true, option: { children: ['{$o.label}'] } }] });
    },
    where: at('classes', '/children/0/multiple'),
    message: /`multiple` needs a list input/,
  },
  {
    name: 'plural forms that are not one|other',
    mutate: (d) => add(d, 'schedule', { el: 'each', as: 'x', source: { entity: 'ClassSession', public: true, limit: 1 }, children: [{ el: 'p', text: '{plural:$x.spotsLeft|spots}' }] }),
    where: at('schedule', '/children/0'),
    message: /plural forms are \|one\|other/,
  },
  {
    name: 'a fill button outside a form',
    mutate: (d) => add(d, 'home', { el: 'button', action: { fill: 'email', text: 'x' }, text: 'Fill' }),
    where: at('home', '/action'),
    message: /a "fill" button sits in a form or wizard/,
  },
  {
    name: 'a starting value for an input the form does not have',
    mutate: (d) => add(d, 'login', { el: 'form', action: { auth: 'signIn' }, initial: { mail: 'x@y.z' }, children: [{ el: 'input', name: 'email' }, { el: 'input', name: 'password' }] }),
    where: at('login', '/initial/mail'),
    message: /"mail" is not an input of this form \(did you mean "email"\?\)/,
  },
  // ── kit elements (widgets) ────────────────────────────────────────────────────
  {
    name: 'a widget without a required prop',
    mutate: (d) => add(d, 'home', { el: 'meter', label: 'Spots' }),
    where: at('home'),
    message: /a meter needs "value"/,
  },
  {
    name: 'a widget variant it does not have',
    mutate: (d) => add(d, 'home', { el: 'meter', value: 3, variant: 'donut' }),
    where: /volt\.manifest\.json#\/frontend\/pages\/\d+\/view\/\d+\/variant/,
    message: /expected one of "bar"\|"segmented"\|"ring"/,
  },
  {
    name: 'a counter outside a form',
    mutate: (d) => add(d, 'home', { el: 'counter', rows: [{ name: 'guests', label: 'Guests' }] }),
    where: at('home'),
    message: /a counter sits in a form or wizard/,
  },
  {
    name: 'a counter row bound to an input that is not an int',
    mutate: (d) => {
      const w = find(page(d, 'join'), (n) => n.el === 'wizard');
      w.steps[0].children.push({ el: 'counter', rows: [{ name: 'email', label: 'Email' }] });
    },
    where: /pages\/join\/view\/\d+.*\/rows\/0\/name/,
    message: /"email" is a email; a counter sets int/,
  },
  {
    name: 'a part name the widget does not have',
    mutate: (d) => add(d, 'home', { el: 'meter', value: 3, parts: { bubble: 'text-xs' } }),
    where: /volt\.manifest\.json#\/frontend\/pages\/\d+\/view\/\d+\/parts/,
    message: /bubble|Invalid key|expected one of/,
  },
  {
    name: 'a map over fields that are not coordinates',
    mutate: (d) => add(d, 'schedule', { el: 'map', source: { entity: 'ClassSession', public: true }, lat: 'title', lng: 'spotsLeft' }),
    where: at('schedule', '/lat'),
    message: /ClassSession\.title is string; this needs int/,
  },
  // a geo field ({ lat, lng }) goes on a map as `geo`: a fixer once guessed lat/lng over one for a whole build
  {
    name: 'a geo field named as lat / lng: the message says `geo`',
    mutate: (d) => {
      withGeo(d);
      add(d, 'schedule', { el: 'map', source: { entity: 'ClassSession', public: true }, lat: 'venue.lat', lng: 'venue.lng' });
    },
    where: at('schedule', '/lat'),
    message: /ClassSession\.venue is a geo field: show it with `geo: "venue"`/,
  },
  {
    name: 'a map with `geo` and `lat` / `lng` too',
    mutate: (d) => {
      withGeo(d);
      add(d, 'schedule', { el: 'map', source: { entity: 'ClassSession', public: true }, geo: 'venue', lat: 'spotsLeft', lng: 'spotsLeft' });
    },
    where: at('schedule', '/geo'),
    message: /not both/,
  },
  {
    name: 'a map whose `geo` is not a geo field',
    mutate: (d) => add(d, 'schedule', { el: 'map', source: { entity: 'ClassSession', public: true }, geo: 'title' }),
    where: at('schedule', '/geo'),
    message: /ClassSession\.title is string; this needs geo/,
  },
  {
    name: 'a search bar writing a param its page never declares',
    mutate: (d) => {
      page(d, 'classes').query = { q: 'string' };
      add(d, 'home', { el: 'searchBar', page: 'classes', where: { param: 'city' } });
    },
    where: at('home', '/where/param'),
    message: /page "classes" declares no query param "city"/,
  },
  {
    name: 'a host calendar without its listing',
    mutate: (d) => add(d, 'home', { el: 'calendar', mode: 'host' }),
    where: at('home'),
    message: /the host calendar edits a `listing`/,
  },
  {
    name: 'a fragment given an icon lucide does not have',
    mutate: (d) => {
      d.frontend.views = { ...(d.frontend.views ?? {}), perk: { params: { label: {}, glyph: {} }, children: [{ el: 'icon', icon: '{@glyph}' }, { el: 'span', text: '{@label}' }] } };
      add(d, 'home', { el: 'use', view: 'perk', with: { label: 'Sauna', glyph: 'Saunaa' } });
    },
    where: /#\/frontend\/pages\/home\/view\/\d+\/with\/glyph/,
    message: /"Saunaa" is not a lucide icon/,
  },
  {
    name: 'a map that picks a spot outside a form',
    mutate: (d) => add(d, 'home', { el: 'map', pick: { lat: 'latE6', lng: 'lngE6' } }),
    where: at('home', '/pick/lat'),
    message: /names a form input, but this map is not in a form or wizard/,
  },
  {
    name: 'a booking page on a calendar that is not the host\'s',
    mutate: (d) => add(d, 'home', { el: 'calendar', bookingPage: 'classes' }),
    where: at('home'),
    message: /bookingPage belong to the host calendar/,
  },
  {
    name: 'a host calendar opening an unknown page',
    mutate: (d) => add(d, 'home', { el: 'calendar', mode: 'host', listing: 'x', bookingPage: 'reservation' }),
    where: at('home', '/bookingPage'),
    message: /unknown page "reservation"/,
  },
  {
    name: 'a host calendar opening a page without the booking\'s id',
    mutate: (d) => add(d, 'home', { el: 'calendar', mode: 'host', listing: 'x', bookingPage: 'home' }),
    where: at('home', '/bookingPage'),
    message: /must take one param: the booking's id/,
  },
  {
    name: 'a toggle on an entity the viewer can not create',
    mutate: (d) => add(d, 'schedule', { el: 'each', as: 'x', source: { entity: 'ClassSession', public: true, limit: 2 }, children: [{ el: 'toggle', entity: 'Coach', field: 'name', target: '$x' }] }),
    where: at('schedule', '/children/0/field'),
    message: /Coach\.name is string; this needs relation/,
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
  // ── named styles, design presets, page shells ──────────────────────────────
  {
    name: 'a class names a style the design does not have',
    mutate: (d) => {
      d.frontend.design.styles = { eyebrow: 'text-xs uppercase' };
      add(d, 'home', { el: 'p', class: '@eybrow mt-2', text: 'Hi' });
    },
    where: at('home', '/class'),
    message: /unknown style "@eybrow" \(did you mean "eyebrow"\?\)/,
  },
  {
    name: 'a style that uses itself',
    mutate: (d) => {
      d.frontend.design.styles = { card: '@panel p-6', panel: '@card border' };
      add(d, 'home', { el: 'div', class: '@card', text: 'Hi' });
    },
    where: /volt\.manifest\.json#\/frontend\/design\/styles\/card$/,
    message: /style "@card" uses itself \(@card → @panel → @card\)/,
  },
  {
    name: "a design preset with a variant the element doesn't have",
    mutate: (d) => (d.frontend.design.elements = { meter: { variant: 'donut' } }),
    where: /volt\.manifest\.json#\/frontend\/design\/elements\/meter\/variant$/,
    message: /Invalid option/,
  },
  {
    name: 'a view page given a block page header',
    mutate: (d) => (page(d, 'coaches').header = { eyebrow: 'The team' }),
    where: /volt\.manifest\.json#\/frontend\/pages\/coaches\/header$/,
    message: /a view page puts its heading in its view: \{ "el": "pageHeader"/,
  },
  {
    name: 'a page header in a chrome, with no page title to fall back on',
    mutate: (d) => d.frontend.surfaces.site.chrome.header.push({ el: 'pageHeader', eyebrow: 'Hello' }),
    where: /volt\.manifest\.json#\/frontend\/surfaces\/site\/chrome\/header\/\d+$/,
    message: /a pageHeader outside a page needs a "title"/,
  },
  {
    name: 'a header row of nine links in a staff area (a side menu is what holds that many)',
    mutate: (d) => d.frontend.surfaces.desk.chrome.header.push({ el: 'navLinks', links: LINKS9 }),
    where: /volt\.manifest\.json#\/frontend\/surfaces\/desk\/chrome\/header\/\d+/,
    message: /desk: \S+ sees 9 links in this header row, and it holds at most 7/,
  },
  // ── frames: a signed-in area drawn in the shape it names ─────────────────
  {
    name: 'a "tabbar" frame with no tabBar in its header',
    mutate: (d) => { d.frontend.surfaces.desk.chrome.frame = 'tabbar'; },
    where: /volt\.manifest\.json#\/frontend\/surfaces\/desk\/chrome\/frame$/,
    message: /a "tabbar" frame \(.*\) has a `tabBar` \(variant "bottom" or "side"\) at the top level of its header/,
  },
  {
    name: 'a "dual" frame that also has a sideBar (that is another frame)',
    mutate: (d) => {
      d.frontend.surfaces.desk.chrome = { frame: 'dual', header: [{ el: 'dualSide', children: [{ el: 'accountMenu' }] }, { el: 'sideBar', children: [{ el: 'brand' }] }, { el: 'headerBar', children: [{ el: 'mobileNav', links: [{ label: 'Today', to: 'desk-today' }] }] }] };
    },
    where: /volt\.manifest\.json#\/frontend\/surfaces\/desk\/chrome\/frame$/,
    message: /a "dual" frame \(.*\) has no `sideBar`: that is another frame/,
  },
  {
    name: 'a "launcher" frame whose home page has no launcher',
    mutate: (d) => {
      d.frontend.surfaces.desk.chrome = { frame: 'launcher', header: [{ el: 'headerBar', children: [{ el: 'brand' }, { el: 'breadcrumbs' }, { el: 'accountMenu' }] }] };
    },
    where: /volt\.manifest\.json#\/frontend\/surfaces\/desk\/chrome\/frame$/,
    message: /a "launcher" frame starts from a page of its sections: put a `launcher` on its home page "desk-today"/,
  },
  {
    name: 'a "column" frame with a row of eight links (it holds 6)',
    mutate: (d) => {
      d.frontend.surfaces.desk.chrome = { frame: 'column', header: [{ el: 'headerBar', children: [{ el: 'brand' }, { el: 'navLinks', variant: 'pill', phone: 'scroll', links: LINKS9.slice(0, 8) }, { el: 'accountMenu' }] }] };
    },
    where: /volt\.manifest\.json#\/frontend\/surfaces\/desk\/chrome\/header\/\d+/,
    message: /desk: \S+ sees 8 links in this header row, and it holds at most 6/,
  },
  // ── complex elements: board, gantt, files, chat ───────────────────────────
  {
    name: 'a board over an entity with no workflow and no enum to make columns of',
    mutate: (d) => add(d, 'desk-today', { el: 'board', source: { entity: 'Coach' } }),
    where: at('desk-today'),
    message: /Coach has no workflow: say which enum field the columns are/,
  },
  {
    name: 'a board column that is not a state',
    mutate: (d) => add(d, 'desk-today', { el: 'board', source: { entity: 'ClassSession' }, columns: ['NOPE'] }),
    where: at('desk-today', '/columns/0'),
    message: /"NOPE" is not one of/,
  },
  {
    name: 'a gantt that starts on a text field',
    mutate: (d) => add(d, 'desk-today', { el: 'gantt', source: { entity: 'Coach' }, start: 'name' }),
    where: at('desk-today', '/start'),
    message: /Coach\.name is not a date field/,
  },
  {
    name: 'gantt lanes with nothing to name a lane',
    mutate: (d) => add(d, 'desk-today', { el: 'gantt', variant: 'lanes', source: { entity: 'ClassSession' }, start: 'startsAt', end: 'endsAt' }),
    where: at('desk-today'),
    message: /lanes need `group`/,
  },
  {
    name: 'files on a record whose entity takes none',
    mutate: (d) => add(d, 'desk-session', { el: 'attachments', record: '$page.session' }),
    where: at('desk-session'),
    message: /ClassSession takes no files/,
  },
  {
    name: 'a chat in an app that has no chat',
    mutate: (d) => add(d, 'desk-today', { el: 'chat' }),
    where: at('desk-today'),
    message: /this app has no chat: add `backend\.chat`/,
  },
  {
    name: 'a hand-kept order on a number field',
    mutate: (d) => (d.backend.entities.find((e: Json) => e.model === 'ClassSession').ui = { ...(d.backend.entities.find((e: Json) => e.model === 'ClassSession').ui ?? {}), rank: 'capacity' }),
    where: /volt\.manifest\.json#\/backend\/entities\/\d+\/ui\/rank$/,
    message: /must be an optional string field/,
  },
  {
    name: 'a loop check on a field that is not a relation',
    mutate: (d) => (d.backend.entities.find((e: Json) => e.model === 'Booking').invariants = [{ acyclic: { from: 'className', to: 'session' } }]),
    where: /volt\.manifest\.json#\/backend\/entities\/\d+\/invariants\/0\/acyclic\/from$/,
    message: /Booking has no relation "className"/,
  },
  {
    name: 'a record chat for an entity the chat doesn\'t cover',
    mutate: (d) => {
      d.backend.chat = { direct: ['@STAFF'], records: [{ entity: 'Booking', members: ['$row.member.user'] }] };
      add(d, 'desk-session', { el: 'chat', record: '$page.session' });
    },
    where: at('desk-session', '/record'),
    message: /ClassSession has no chat/,
  },
  // ── new elements ───────────────────────────────────────────────────────────
  {
    name: 'a site header whose tabs name a menu that does not exist',
    mutate: (d) => d.frontend.surfaces.desk.chrome.header.push({ el: 'siteHeader', tabs: 'desk' }),
    where: /volt\.manifest\.json#\/frontend\/surfaces\/desk\/chrome\/header\/\d+\/tabs$/,
    message: /unknown menu "desk" \(frontend\.menus\)/,
  },
  {
    name: 'a footer line that links both to a page and outside the app',
    mutate: (d) => d.frontend.surfaces.site.chrome.footer.push({ el: 'siteFooter', columns: [{ title: 'Visit', lines: [{ label: 'Us', to: 'home', href: 'https://example.com' }] }] }),
    where: /volt\.manifest\.json#\/frontend\/surfaces\/site\/chrome\/footer\/\d+\/columns\/0\/lines\/0$/,
    message: /not both/,
  },
  {
    name: "a field naming something that isn't an input of its form",
    mutate: (d) => {
      const form = find(page(d, 'login'), (n) => n.el === 'form');
      form.children.push({ el: 'field', name: 'emial' });
    },
    where: /volt\.manifest\.json#\/frontend\/pages\/login\/view\/.*\/name$/,
    message: /"emial" is not an input of this form \(did you mean "email"\?\)/,
  },
  {
    name: 'a form that has children and also says which fields to draw',
    mutate: (d) => (find(page(d, 'login'), (n) => n.el === 'form').fields = ['email']),
    where: /volt\.manifest\.json#\/frontend\/pages\/login\/view\//,
    message: /`fields`, `submit` and `columns` are for a form with no children/,
  },
  {
    name: 'a feature list over a field that is not true / false',
    mutate: (d) => add(d, 'class', { el: 'featureList', record: '$page.type', fields: ['minutes'] }),
    where: at('class', '/fields/0'),
    message: /ClassType\.minutes is int; a featureList shows boolean fields/,
  },
  {
    name: 'a status pill over a field that is not a workflow state',
    mutate: (d) => add(d, 'schedule', { el: 'each', as: 's', source: { entity: 'ClassSession', public: true }, children: [{ el: 'status', value: '$s.title' }] }),
    where: /volt\.manifest\.json#\/frontend\/pages\/schedule\/view\/.*\/value$/,
    message: /\$s\.title is not a workflow state/,
  },
  {
    name: 'an image source that is not a photo reference, a URL or a path',
    mutate: (d) => add(d, 'home', { el: 'img', src: 'ftp://example.com/a.jpg', alt: '' }),
    where: at('home', '/src'),
    message: /an image src is unsplash:<photo id>, an https:\/\/ URL, a \/path, or a template/,
  },
  {
    name: 'a guarded node that compiles to nothing is reported, and stops nothing else',
    mutate: (d) => add(d, 'home', { el: 'use', view: 'noSuchFragment', when: 'signedIn' }),
    where: at('home', '/view'),
    message: /unknown view fragment/,
  },
  {
    name: 'a load that reads a record the page does not load',
    mutate: (d) => { page(d, 'desk-session').load.other = { entity: 'Coach', by: { id: '$page.nothing.coach.id' } }; },
    where: /volt\.manifest\.json#\/frontend\/pages\/desk-session\/load\/other/,
    message: /doesn't load first/,
  },
  {
    name: 'a load that reads something no load can',
    mutate: (d) => { page(d, 'desk-session').load.other = { entity: 'Coach', by: { id: '$user.id' } }; },
    where: /volt\.manifest\.json#\/frontend\/pages\/desk-session\/load\/other/,
    message: /a load reads/,
  },
  // ── Wave 2: a record's richer fields, and a page's own state ─────────────────
  {
    name: 'a richText over a field that is not rich text',
    mutate: (d) => {
      d.backend.entities.find((e: Json) => e.model === 'Member').fields.bio = 'text?';
      add(d, 'desk-member', { el: 'richText', record: '$page.member', field: 'bio' });
    },
    where: at('desk-member', '/field'),
    message: /Member\.bio is text; a richText takes a richtext field/,
  },
  // ── the element families: each refuses what it can't do, by name ──────────────────────
  {
    name: 'a signaturePad over a text field',
    mutate: (d) => add(d, 'desk-member', { el: 'signaturePad', record: '$page.member', field: 'firstName' }),
    where: at('desk-member', '/field'),
    message: /Member\.firstName is string; a signaturePad takes/,
  },
  {
    name: 'a mediaPlayer over a field that holds no film or recording',
    mutate: (d) => add(d, 'desk-member', { el: 'mediaPlayer', record: '$page.member', field: 'firstName' }),
    where: at('desk-member', '/field'),
    message: /Member\.firstName is string; this takes file/,
  },
  {
    name: 'a plan placed by fields its rows lack',
    mutate: (d) => add(d, 'desk-member', { el: 'plan', source: { entity: 'Member' }, x: 'posX', y: 'posY', label: '{$p.firstName}' }),
    where: at('desk-member', '/x'),
    message: /Member has no field "posX"/,
  },
  {
    name: 'a formRenderer keeping answers on an entity with no json field',
    mutate: (d) => add(d, 'desk-member', { el: 'formRenderer', form: '$page.member.firstName', create: 'Member', answers: 'firstName' }),
    where: at('desk-member', '/answers'),
    message: /firstName/,
  },
  {
    name: 'a colorPicker given both a field and a form input',
    mutate: (d) => {
      d.backend.entities.find((e: Json) => e.model === 'Member').fields.colour = 'color?';
      add(d, 'desk-member', { el: 'colorPicker', record: '$page.member', field: 'colour', input: 'colour' });
    },
    where: at('desk-member'),
    message: /keeps a record's `field` or fills a form `input`, not both/,
  },
  {
    name: 'a fileInput over a field that holds no file',
    mutate: (d) => add(d, 'desk-member', { el: 'fileInput', record: '$page.member', field: 'firstName' }),
    where: at('desk-member', '/field'),
    message: /a fileInput takes a file field/,
  },
  {
    name: 'a keyValue given both a field and a value',
    mutate: (d) => {
      d.backend.entities.find((e: Json) => e.model === 'Member').fields.prefs = 'json?';
      add(d, 'desk-member', { el: 'keyValue', record: '$page.member', field: 'prefs', value: '$page.member' });
    },
    where: at('desk-member'),
    message: /a record's `field` or a `value`, not both/,
  },
  {
    name: "a prose field with no record to read it from",
    mutate: (d) => add(d, 'desk-member', { el: 'prose', field: 'notes' }),
    where: at('desk-member', '/record'),
    message: /say which \("record": "\$page\.x"\)/,
  },
  {
    name: '$state on a page that remembers nothing',
    mutate: (d) => add(d, 'desk-member', { el: 'p', when: { '$state.open': true }, text: 'Open' }),
    where: at('desk-member'),
    message: /\$state needs the page to say what it remembers/,
  },
  {
    name: 'a toggle of a state value that is not yes/no',
    mutate: (d) => {
      page(d, 'desk-member').state = { panel: 'list' };
      add(d, 'desk-member', { el: 'button', action: { toggle: 'panel' }, text: 'Flip' });
    },
    where: at('desk-member', '/action/toggle'),
    message: /only a yes\/no value toggles/,
  },
  {
    name: 'a set of a state value the page never declared',
    mutate: (d) => {
      page(d, 'desk-member').state = { panel: 'list' };
      add(d, 'desk-member', { el: 'button', action: { set: { pane: 'map' } }, text: 'Map' });
    },
    where: at('desk-member', '/action/set/pane'),
    message: /the page's state has no "pane"/,
  },
  // ── Wave 3: forms that make and change records, values worked out on the page, wizards ──
  {
    name: 'a form that both runs an action and changes a record',
    mutate: (d) => add(d, 'desk-member', { el: 'form', edit: '$page.member', action: { procedure: 'bookSession', record: '$page.member' } }),
    where: at('desk-member'),
    message: /a form does one thing: an `action`, `create` \(a new record\) or `edit` \(a record\)/,
  },
  {
    name: 'a form that makes an entity that does not exist',
    mutate: (d) => add(d, 'desk-member', { el: 'form', create: 'Membr' }),
    where: at('desk-member', '/create'),
    message: /unknown entity "Membr"/,
  },
  {
    name: 'an edit form over a value, not a record',
    mutate: (d) => add(d, 'desk-member', { el: 'form', edit: '$user.email' }),
    where: at('desk-member', '/edit'),
    message: /\$user\.email is not a record the page holds/,
  },
  {
    name: 'an edit form listing a field the server works out',
    mutate: (d) => {
      d.backend.entities.find((e: Json) => e.model === 'Member').fields.fullName = { computed: '{firstName} {lastName}' };
      add(d, 'desk-member', { el: 'form', edit: '$page.member', fields: ['firstName', 'fullName'] });
    },
    where: at('desk-member', '/fields/1'),
    message: /Member\.fullName is worked out by the server/,
  },
  {
    name: "a picker's condition on a field that picks nothing",
    mutate: (d) => add(d, 'desk-member', { el: 'form', edit: '$page.member', fields: [{ name: 'firstName', where: { active: true } }] }),
    where: at('desk-member', '/fields/0/where'),
    message: /"where" narrows the rows a record picker offers; "firstName" is not one/,
  },
  {
    name: 'a value only the server can make, worked out on a page',
    mutate: (d) => add(d, 'desk-member', { el: 'p', let: { roll: { random: [1, 6] } }, text: '{$roll}' }),
    where: at('desk-member', '/let/roll/random'),
    message: /"random" is made by the server/,
  },
  {
    name: 'a wizard step that lists fields in a wizard that makes nothing',
    mutate: (d) =>
      add(d, 'desk-member', {
        el: 'wizard',
        steps: [
          { id: 'one', title: 'One', fields: ['firstName'] },
          { id: 'two', title: 'Two', children: [{ el: 'p', text: 'Done' }] },
        ],
      }),
    where: at('desk-member', '/steps/0/fields'),
    message: /a step lists `fields` in a wizard that makes or changes a record/,
  },
  {
    name: "a wizard's URL step named like the page's own query",
    mutate: (d) => {
      page(d, 'desk-member').query = { tab: 'string' };
      add(d, 'desk-member', {
        el: 'wizard',
        edit: '$page.member',
        param: 'tab',
        steps: [
          { id: 'name', title: 'Name', fields: ['firstName', 'lastName'] },
          { id: 'goal', title: 'Goal', fields: ['goal'] },
        ],
      });
    },
    where: at('desk-member', '/param'),
    message: /the page already reads "tab" from its URL/,
  },
  // ── the elements that came from Studio's kit ─────────────────────────────────
  {
    name: 'a figure that reads nothing',
    mutate: (d) => add(d, 'desk-today', { el: 'figures', items: [{ label: 'Open' }] }),
    where: at('desk-today', '/items/0'),
    message: /reads an `entity` or shows a `value`/,
  },
  {
    name: "a figure's metric that doesn't exist",
    mutate: (d) => add(d, 'desk-today', { el: 'figures', items: [{ label: 'Open', entity: 'Session', metric: 'most.popular' }] }),
    where: at('desk-today', '/items/0/metric'),
    message: /isn't a metric/,
  },
  {
    name: 'comparing a figure with no period',
    mutate: (d) => add(d, 'desk-today', { el: 'figures', items: [{ label: 'Open', entity: 'Session', compare: true }] }),
    where: at('desk-today', '/items/0/compare'),
    message: /needs a `period`/,
  },
  {
    name: 'a drawn chart with nothing to draw',
    mutate: (d) => add(d, 'desk-today', { el: 'chart', type: 'donut' }),
    where: at('desk-today'),
    message: /draws `rows`, or a `source`/,
  },
  {
    name: 'a chart with no type and no date',
    mutate: (d) => add(d, 'desk-today', { el: 'chart', source: { entity: 'Session' }, field: 'count' }),
    where: at('desk-today'),
    message: /needs "date"/,
  },
  {
    name: 'a drawing whose path holds something else',
    mutate: (d) => add(d, 'desk-today', { el: 'drawing', viewBox: '0 0 10 10', shapes: [{ kind: 'path', d: 'url(#x)' }] }),
    where: at('desk-today', '/shapes/0/d'),
    message: /only path commands/,
  },
  {
    name: 'a drawing in a colour that is not the app\'s',
    mutate: (d) => add(d, 'desk-today', { el: 'drawing', viewBox: '0 0 10 10', shapes: [{ kind: 'circle', cx: 5, cy: 5, r: 4, fill: '#ff0000' }] }),
    where: /volt\.manifest\.json#\/frontend\/pages\/\d+\/view\/\d+\/shapes\/0\/fill/,
    message: /Invalid/,
  },
  {
    name: 'motion on a staff page',
    mutate: (d) => add(d, 'desk-today', { el: 'section', motion: 'reveal', text: 'Hello' }),
    where: at('desk-today', '/motion'),
    message: /public and customer pages/,
  },
  {
    name: 'motion on a table cell',
    mutate: (d) => add(d, 'home', { el: 'table', children: [{ el: 'tbody', children: [{ el: 'tr', motion: 'reveal', children: [{ el: 'td', text: 'x' }] }] }] }),
    where: at('home', '/children/0/children/0/motion'),
    message: /goes on a block/,
  },
  {
    name: 'a section on a staff page',
    mutate: (d) => add(d, 'desk-today', { el: 'ctaBand', heading: 'Join', cta: { label: 'Go', to: { page: 'home' } } }),
    where: at('desk-today'),
    message: /public and customer pages/,
  },
  {
    name: 'a section with both items and a source',
    mutate: (d) => add(d, 'home', { el: 'featureGrid', items: [{ title: 'A' }], source: { entity: 'ClassType', public: true }, as: 'c', item: { title: '{$c.name}' } }),
    where: at('home'),
    message: /lists its `items` or draws them/,
  },
  {
    name: 'a section over a source with no item',
    mutate: (d) => add(d, 'home', { el: 'testimonials', source: { entity: 'ClassType', public: true } }),
    where: at('home'),
    message: /says what each record shows/,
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
    name: 'a map over one geo field: `geo` reads each place\'s { lat, lng }',
    mutate: (d) => {
      withGeo(d);
      add(d, 'schedule', { el: 'map', source: { entity: 'ClassSession', public: true }, geo: 'venue', as: 's', title: '{$s.title}' });
    },
    file: 'web/src/app-gen/views/pages/schedule.tsx',
    expect: /<ElMap[^>]*geo=\{"venue"\}/,
  },
  {
    name: 'fileInput, richText, prose and keyValue over fields of their kinds, and page state, compile to their kit elements',
    mutate: (d) => {
      Object.assign(d.backend.entities.find((e: Json) => e.model === 'Member').fields, { avatar: 'image?', bio: 'richtext?', notesMd: 'markdown?', prefs: 'json?' });
      page(d, 'desk-member').state = { open: false, pane: 'about' };
      add(d, 'desk-member', { el: 'fileInput', record: '$page.member', field: 'avatar', variant: 'avatar' });
      add(d, 'desk-member', { el: 'richText', record: '$page.member', field: 'bio' });
      add(d, 'desk-member', { el: 'prose', record: '$page.member', field: 'notesMd', toc: true });
      add(d, 'desk-member', { el: 'keyValue', record: '$page.member', field: 'prefs', variant: 'tree' });
      add(d, 'desk-member', { el: 'button', action: { toggle: 'open' }, text: 'More' });
      add(d, 'desk-member', { el: 'button', action: { set: { pane: 'history' } }, text: 'History' });
      add(d, 'desk-member', { el: 'p', when: { '$state.open': true }, text: 'Pane {$state.pane}' });
    },
    file: 'web/src/app-gen/views/pages/desk-member.tsx',
    expect: /ElFileInput[\s\S]*ElRichText[\s\S]*ElProse[\s\S]*ElKeyValue[\s\S]*v\.setState\?\.\(\{ open: !v\.state\?\.open \}\)/,
  },
  {
    name: 'an edit form and an edit wizard (branch, draft, URL step) save through the record route; let values compile for the browser',
    mutate: (d) => {
      add(d, 'desk-member', {
        el: 'form',
        edit: '$page.member',
        fields: ['firstName', 'lastName', { name: 'phone', when: { '$form.goal': 'ENDURANCE' } }, { name: 'goal', requiredWhen: { '$form.phone': { isNull: false } } }],
        onDone: { toast: 'Saved {$result.firstName}' },
      });
      add(d, 'desk-member', {
        el: 'wizard',
        edit: '$page.member',
        draft: true,
        param: 'step',
        steps: [
          { id: 'name', title: 'Name', fields: ['firstName', 'lastName'] },
          { id: 'reach', title: 'Reach', when: { '$form.goal': 'ENDURANCE' }, fields: ['phone'] },
          { id: 'goal', title: 'Goal', fields: ['goal'] },
        ],
      });
      add(d, 'desk-member', { el: 'p', let: { visits: { add: ['$page.member.classesAttended', 1] }, loud: { upper: '$page.member.firstName' } }, text: '{$loud}: visit {$visits}' });
    },
    file: 'web/src/app-gen/views/pages/desk-member.tsx',
    expect:
      /^(?=[\s\S]*useSave\("Member", \{ edit: true \}\))(?=[\s\S]*resetKey: v\.page\.member\?\.id)(?=[\s\S]*hidden: !\()(?=[\s\S]*\(x: ViewRow\) => \(\{ firstName: "First name")(?=[\s\S]*when: \(x: ViewRow\) => x\.goal === "ENDURANCE")(?=[\s\S]*draft: "desk-member:wizard")(?=[\s\S]*param: "step")(?=[\s\S]*toast: \(r: ViewRow\) =>)(?=[\s\S]*vx\.add\(v\.page\.member\?\.classesAttended, 1\))(?=[\s\S]*vx\.upper\(v\.page\.member\?\.firstName\))/,
  },
  {
    name: "a fragment's own `state` param (a board column's workflow state) hides the page's $state inside it",
    mutate: (d) => {
      d.frontend.views = {
        ...(d.frontend.views ?? {}),
        stateNote: { params: { state: {}, label: {} }, children: [{ el: 'p', text: '{@label}: {@state}' }] },
        stateOf: { params: { state: {} }, children: [{ el: 'p', text: 'Goal {$state.goal}' }] },
      };
      page(d, 'desk-member').state = { open: false };
      add(d, 'desk-member', { el: 'use', view: 'stateNote', with: { state: 'BOOKED', label: 'Booked' } });
      add(d, 'desk-member', { el: 'use', view: 'stateOf', with: { state: '$page.member' } });
      add(d, 'desk-member', { el: 'p', when: { '$state.open': true }, text: 'Open' });
    },
    file: 'web/src/app-gen/views/pages/desk-member.tsx',
    expect: /^(?=[\s\S]*"Booked: BOOKED")(?=[\s\S]*v\.page\.member\?\.goal)(?=[\s\S]*v\.state\?\.open)/,
  },
  {
    name: 'widgets compile to one kit import each, with tokens-only props and the form they bind',
    mutate: (d) => {
      add(d, 'home', { el: 'meter', value: 7, max: 10, label: 'Spots', variant: 'segmented', parts: { fill: 'bg-primary' } });
      add(d, 'home', { el: 'accordion', type: 'multiple', items: [{ title: 'Lockers?', icon: 'Lock', children: ['Yes.'] }] });
    },
    file: 'web/src/app-gen/views/pages/home.tsx',
    expect: /^(?=[\s\S]*import \{ ElMeter \} from '@\/appkit\/el-meter';)(?=[\s\S]*import \{ ElAccordion \} from '@\/appkit\/el-accordion';)(?=[\s\S]*<ElMeter v=\{v\} value=\{7\} max=\{10\} label=\{"Spots"\} variant="segmented" parts=\{\{"fill":"bg-primary"\}\} studio="[^"]+" \/>)(?=[\s\S]*icon: LockIcon)/,
  },
  // A record form's start is one object, each key once: `{ ...own, ...initial }` wrote a key twice when `initial` set a
  // field with a default (or any field of an edit), which TypeScript refuses (TS2783) — a whole Studio build stopped on it
  {
    name: "a new record's form: its `initial` replaces a field's default in one object, each key once",
    mutate: (d) => add(d, 'desk-classes', { el: 'form', create: 'ClassType', initial: { intensity: 'HIGH' } }),
    file: 'web/src/app-gen/views/pages/desk-classes.tsx',
    expect: /initial: \{(?![^}]*\.\.\.)(?![^}]*\bintensity:[^}]*\bintensity:)[^}]*\bintensity: "HIGH"[^}]*\bminutes: 45[^}]*\}/,
  },
  {
    name: "an edit form: its `initial` replaces the record's own value in one object, each key once",
    mutate: (d) => add(d, 'desk-member', { el: 'form', edit: '$page.member', initial: { firstName: 'Sam' } }),
    file: 'web/src/app-gen/views/pages/desk-member.tsx',
    expect: /initial: \{(?![^}]*\.\.\.)(?![^}]*\bfirstName:[^}]*\bfirstName:)[^}]*\bfirstName: "Sam"[^}]*\}/,
  },
  {
    name: 'a search form fills its page\'s typed query, and a list reads it (empty params left out)',
    mutate: (d) => {
      page(d, 'classes').query = { q: 'string', intensity: { of: 'ClassType.intensity', multiple: true }, page: 'int' };
      add(d, 'classes', {
        el: 'form',
        action: { query: 'classes' },
        children: [
          { el: 'input', name: 'q', placeholder: 'Search' },
          { el: 'choice', name: 'intensity', as: 'o', multiple: true, option: { children: ['{$o.label}'] } },
          { el: 'button', action: 'submit', text: 'Search' },
        ],
      });
      add(d, 'classes', {
        el: 'each',
        as: 'c',
        source: { entity: 'ClassType', public: true, query: { q: '$query.q', intensity: '$query.intensity', page: '$query.page' } },
        children: [{ el: 'p', text: '{$c.name}' }],
      });
    },
    file: 'web/src/app-gen/views/pages/classes.tsx',
    expect: /useQuerySubmit\("classes", \{ q: "string", intensity: "list", page: "int" \}\)[\s\S]*initial: \{ q: qv\(v, "q", "string"\), intensity: qv\(v, "intensity", "list"\), page: qv\(v, "page", "int"\) \}[\s\S]*\.toggle\("intensity", \$o\.value\)[\s\S]*query: \{ q: qv\(v, "q", "string"\), intensity: qv\(v, "intensity", "list"\), page: qv\(v, "page", "int"\) \}/,
  },
  {
    name: "an action's onDone links with its $result, and plural forms follow the number",
    mutate: (d) =>
      add(d, 'schedule', {
        el: 'each',
        as: 'x',
        source: { entity: 'ClassSession', public: true, limit: 3 },
        children: [
          { el: 'p', text: '{plural:$x.spotsLeft|# spot left|# spots left}' },
          { el: 'button', roles: 'MEMBER', action: { procedure: 'book', record: '$x' }, onDone: { to: { page: 'my-bookings', query: { b: '$result.bookingId' } } }, text: 'Book' },
        ],
      }),
    file: 'web/src/app-gen/views/pages/schedule.tsx',
    expect: /^(?=[\s\S]*fmt\.plural\(\$x\?\.spotsLeft, \{ one: "# spot left", other: "# spots left" \}\))(?=[\s\S]*useRun\(\{ procedure: "book" \}, \{ href: \(r: ViewRow\) => pathTo\("my-bookings", \{  \}, \{ b: r\?\.bookingId \}\) \}\))/,
  },
  {
    name: 'a fragment with params: a $path alias and a literal written into its classes',
    mutate: (d) => {
      d.frontend.views = { ...(d.frontend.views ?? {}), sessionCard: { params: { s: {}, tone: { default: 'muted' } }, children: [{ el: 'p', class: 'text-{@tone}-foreground', text: '{$s.title}' }] } };
      add(d, 'schedule', { el: 'each', as: 'x', source: { entity: 'ClassSession', public: true, limit: 2 }, children: [{ el: 'use', view: 'sessionCard', with: { s: '$x' } }] });
    },
    file: 'web/src/app-gen/views/pages/schedule.tsx',
    expect: /<p data-view="[a-zA-Z]+" data-studio="[^"]+" className="text-muted-foreground">\{fmt\.text\(\$x\?\.title\)\}<\/p>/,
  },
  {
    name: 'a live list kept at its end, and a quick-fill button in a form',
    mutate: (d) => {
      add(d, 'my-bookings', { el: 'each', as: 'b', class: 'max-h-64 overflow-y-auto', scroll: 'end', live: 15, source: { entity: 'Booking', limit: 20 }, children: [{ el: 'p', text: '{$b.className}' }] });
      add(d, 'login', {
        el: 'form',
        action: { auth: 'signIn' },
        initial: { email: 'demo@volt.dev' },
        children: [{ el: 'input', name: 'password' }, { el: 'button', action: { fill: 'email', text: 'desk@volt.dev' }, text: 'Desk' }, { el: 'button', action: 'submit', text: 'Go' }],
      });
    },
    file: 'web/src/app-gen/views/pages/my-bookings.tsx',
    expect: /useViewList\(\{ entity: "Booking", limit: 20, live: 15 \}\)[\s\S]*<ViewScroll studio="[^"]+" className="max-h-64 overflow-y-auto" watch=\{list\.rows\.length\}>/,
  },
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
    name: "named styles, a design preset and a page shell: the page's container, its header titled by the page",
    mutate: (d) => {
      d.frontend.design.styles = { muted: 'text-sm text-muted-foreground', panel: 'rounded-2xl border border-border p-6 @muted' };
      d.frontend.design.elements = { pageHeader: { variant: 'split', parts: { eyebrow: 'text-primary' } } };
      d.frontend.design.page = { wide: 'mx-auto max-w-6xl px-6 py-12' };
      const p = page(d, 'coaches');
      p.layout = 'wide';
      p.class = 'grid gap-8';
      p.view.unshift({ el: 'pageHeader', eyebrow: 'The team' }, { el: 'div', class: '@panel', text: 'Hello' });
    },
    file: 'web/src/app-gen/views/pages/coaches.tsx',
    expect:
      /^(?=[\s\S]*<div className="mx-auto max-w-6xl px-6 py-12 grid gap-8">)(?=[\s\S]*<ElPageHeader v=\{v\} title=\{"Coaches"\} eyebrow=\{"The team"\} variant="split" parts=\{\{"eyebrow":"text-primary"\}\} studio="[^"]+" \/>)(?=[\s\S]*className="rounded-2xl border border-border p-6 text-sm text-muted-foreground")/,
  },
  {
    name: 'a form with no children draws its own fields, error and submit button',
    mutate: (d) => {
      const form = find(page(d, 'login'), (n) => n.el === 'form');
      delete form.children;
    },
    file: 'web/src/app-gen/views/pages/login.tsx',
    expect: /<ElFormFields v=\{v\} form=\{f\} fields=\{\[\{ name: "email", kind: "email", label: "Email", required: true \}, \{ name: "password", kind: "password", label: "Password", required: true \}\]\} submit=\{"Sign in"\} \/>/,
  },
  {
    name: 'a board over a workflow and a gantt over a dated entity compile to their kit elements',
    mutate: (d) => {
      add(d, 'desk-today', { el: 'board', source: { entity: 'Booking' }, as: 'b', title: '{$b.className}', due: '$b.sessionStartsAt' });
      add(d, 'desk-today', { el: 'gantt', source: { entity: 'ClassSession' }, start: 'startsAt', end: 'endsAt', group: 'room' });
    },
    file: 'web/src/app-gen/views/pages/desk-today.tsx',
    expect: /^(?=[\s\S]*import \{ ElBoard \} from '@\/appkit\/el-board';)(?=[\s\S]*<ElBoard v=\{v\})(?=[\s\S]*import \{ ElGantt \} from '@\/appkit\/el-gantt';)/,
  },
  {
    name: 'a "tabbar" frame: the tab bar beside the page, the page padded above it, the frame marked',
    mutate: (d) => {
      d.frontend.surfaces.desk.chrome = {
        frame: 'tabbar',
        header: [{ el: 'tabBar', variant: 'side', links: [{ label: 'Today', to: 'desk-today', icon: 'Sun' }, { label: 'Schedule', to: 'schedule', icon: 'CalendarDays' }] }, { el: 'headerBar', children: [{ el: 'brand' }, { el: 'breadcrumbs' }] }],
      };
    },
    file: 'web/src/app-gen/views/chrome/desk.tsx',
    expect: /^(?=[\s\S]*data-frame="tabbar")(?=[\s\S]*<ElTabBar v=\{v\})(?=[\s\S]*pb-\[var\(--frame-bottom,0px\)\])(?=[\s\S]*<ElBreadcrumbs v=\{v\})(?=[\s\S]*md:flex-row)/,
  },
  {
    name: 'nine links in a side menu are fine (only a header row has a limit)',
    mutate: (d) => d.frontend.surfaces.desk.chrome.header.push({ el: 'sideBar', variant: 'toggle', label: 'Menu', children: [{ el: 'navLinks', variant: 'list', links: LINKS9 }] }),
    file: 'web/src/app-gen/views/chrome/desk.tsx',
    expect: /variant="list"/,
  },
  {
    name: 'a chrome from data: a site header and footer',
    mutate: (d) => {
      d.frontend.surfaces.site.chrome = {
        header: [{ el: 'siteHeader', links: [{ label: 'Schedule', to: 'schedule' }], actions: [{ label: 'Join', to: 'join', variant: 'primary' }], theme: 'bar' }],
        footer: [{ el: 'siteFooter', about: 'A studio.', columns: [{ title: 'Studio', lines: [{ label: 'Classes', to: 'classes' }, { label: 'Call us', href: 'tel:+15550100' }] }] }],
      };
    },
    file: 'web/src/app-gen/views/chrome/site.tsx',
    expect: /^(?=[\s\S]*<ElSiteHeader v=\{v\} links=\{\[\{ label: "Schedule", to: "\/schedule" \}\]\} actions=\{\[\{ label: "Join", to: "\/join", variant: "primary" \}\]\} theme=\{"bar"\} studio="[^"]+" \/>)(?=[\s\S]*<ElSiteFooter v=\{v\} about=\{"A studio\."\})/,
  },
  {
    name: "cards and status pills over a list: the state worded by the row's workflow",
    mutate: (d) =>
      add(d, 'schedule', {
        el: 'each',
        as: 's',
        source: { entity: 'ClassSession', public: true },
        children: [{ el: 'card', title: '{$s.title}', subtitle: '{$s.coachName}', image: 'unsplash:1571019613454-1cb2f99b2d8b', children: [{ el: 'status', value: '$s.state' }] }],
      }),
    file: 'web/src/app-gen/views/pages/schedule.tsx',
    expect: /^(?=[\s\S]*<ElCard v=\{v\} title=\{fmt\.text\(\$s\?\.title\)\} image=\{"unsplash:1571019613454-1cb2f99b2d8b"\} subtitle=\{fmt\.text\(\$s\?\.coachName\)\}(?: variant="\w+")? studio="[^"]+">)(?=[\s\S]*<ElStatus v=\{v\} value=\{\$s\?\.state\} workflow="sessionFlow" studio="[^"]+" \/>)/,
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
