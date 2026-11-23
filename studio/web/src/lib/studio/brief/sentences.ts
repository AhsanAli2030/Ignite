/**
 * The brief as a document: what a Brief says, written as the sentences the person reads and writes in place (Kiln.write).
 * Pure functions, no DOM. Text is Kiln's markup: `[[shown words|ref]]` is a mention, with refs `role:<key>`, `rec:<key>` and
 * `page:<kebab key>` (the flow map's node ids), so lighting a mention finds its lane or node.
 *
 * A sentence that is exactly one text field of the Brief carries `bind`, and editing it patches that field. The rest are
 * composed from several fields ("The front desk starts on Today: …") and have no `bind`: an edit goes to Studio in the
 * person's words.
 */
import { type Brief, type BriefRole, iconOf, kebab, plural, snake, tablePlural } from 'studio-shared';
import type { Detail } from '@/lib/studio/detail';

export type Group = 'people' | 'how' | 'screens' | 'messages' | 'look';
/** Section headings, in the order the document has them; a heading shows only when something is under it. */
export const GROUPS: readonly (readonly [Group, string])[] = [
  ['people', 'People and records'], ['how', 'How it works'], ['screens', 'Screens'], ['messages', 'Messages'], ['look', 'Look'],
];

/** A Brief field that is one string, in `applyPatch`'s dot syntax. */
export type BriefPath =
  | 'app.name' | 'app.oneLiner' | 'design.direction'
  | `roles.${number}.description` | `rules.${number}.text` | `screens.${number}.purpose` | `notifications.${number}.when` | `openQuestions.${number}.text`;

/** A sentence as the document draws it: an app's (BriefSentence) or a website's (site-sentences.ts) fits it. */
export type DocSentence = { group: string; id: string; text: string; bind?: string; tech?: [string, string][] };

export type BriefSentence = {
  /** `intro`: the one line under the name, outside the sections. */
  group: Group | 'intro';
  /** Stable for a Brief's content: `roles`, `keeps`, `flow-<record>`, `rule-<i>`, `screen-<kebab key>`, `notify-<i>`, `look`, … */
  id: string;
  text: string;
  bind?: BriefPath;
  /** What Technical adds under the sentence: [key, detail] rows. Only when `detail` is `technical`. */
  tech?: [string, string][];
};

/* ---------------- words ---------------- */
const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A sentence's first word in the middle of another: "Today's" → "today's", "A visit" → "a visit"; "SMS" and "I" stay. */
export const lc = (s: string) => (/^(?:[A-Z][a-z]|A\s)/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const bare = (s: string) => s.trim().replace(/[\s.!?]+$/, '');
const list = (xs: string[], and = 'and') => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${and} ${xs[xs.length - 1]}`);
const spaced = (k: string) => k.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
const wordsOf = (label: string, key?: string) => [...new Set([label.toLowerCase(), plural(label).toLowerCase(), key ? spaced(key) : ''].filter(Boolean))];

/** `[[words|ref]]`. The markup's own characters can't be in the words. */
export const mark = (words: string, ref: string) => `[[${words.replace(/[|[\]]/g, ' ')}|${ref}]]`;
const MENTION = /\[\[([^|\]]+)\|[^\]]+\]\]/g;
/** The words of a sentence, without its markup. */
export const plainOf = (text: string) => text.replace(MENTION, '$1');

/* ---------------- what the brief can name ---------------- */
/** The people, pages and records `@` offers and Studio links by their words (Kiln.write's `things`). */
export function briefThings(b: Brief): KilnThing[] {
  const taken = new Set<string>();   // a person's words belong to the person: a record of the same name is reached with @ or by hand
  const people = b.roles.map((r): KilnThing => {
    const words = wordsOf(r.label, r.key);
    words.forEach((w) => taken.add(w));
    return { ref: `role:${r.key}`, name: r.label, kind: 'person', icon: 'user', tech: `role · ${r.key}`, words };
  });
  const pages = b.screens.map((s): KilnThing => ({ ref: `page:${kebab(s.key)}`, name: s.title, kind: 'page', icon: iconOf(s.kind), tech: `/${kebab(s.key)}`, words: [] }));
  const records = b.records.map((r): KilnThing => ({
    ref: `rec:${r.key}`, name: taken.has(r.label.toLowerCase()) ? `${r.label} record` : r.label, kind: 'record', icon: 'table', tech: r.label,
    words: wordsOf(r.label).filter((w) => !taken.has(w)),
  }));
  return [...people, ...pages, ...records];
}

/**
 * Links the words Studio knows in plain text, as Kiln.write does when a sentence is left: the longest names first, whole words,
 * a page only by its exact name and only when no person or record shares it. Mentions already in the text stay as they are.
 */
export function linker(things: KilnThing[]): (text: string) => string {
  const taken = new Set(things.filter((t) => t.kind !== 'page').flatMap((t) => t.words));
  const known = things.flatMap((t) => {
    if (t.kind === 'page') {
      const n = t.name.toLowerCase();
      return taken.has(n) || taken.has(n.replace(/s$/, '')) ? [] : [{ w: t.name, ref: t.ref, re: new RegExp(`(^|[^\\p{L}])(${escRe(t.name)})(?![\\p{L}])`, 'u') }];
    }
    return t.words.map((w) => ({ w, ref: t.ref, re: new RegExp(`(^|[^\\p{L}])(${escRe(w)})(?![\\p{L}])`, 'iu') }));
  }).sort((a, b) => b.w.length - a.w.length);

  const plain = (s: string) => {
    let out = '';
    for (;;) {
      let best: { i: number; len: number; ref: string } | null = null;
      for (const k of known) {
        const m = k.re.exec(s);
        if (m && (!best || m.index + m[1].length < best.i)) best = { i: m.index + m[1].length, len: m[2].length, ref: k.ref };
      }
      if (!best) return out + s;
      out += s.slice(0, best.i) + mark(s.slice(best.i, best.i + best.len), best.ref);
      s = s.slice(best.i + best.len);
    }
  };
  return (text) => text.split(/(\[\[[^|\]]+\|[^\]]+\]\])/).map((seg, i) => (i % 2 ? seg : plain(seg))).join('');
}

/** The refs of the mentions in text Kiln's markup has (`[[words|ref]]`), in order: what `linker`'s output names (`page:today`, `role:physio`, `rec:invoice`). */
export const refsOf = (marked: string): string[] => [...marked.matchAll(/\[\[[^|\]]+\|([^\]]+)\]\]/g)].map((m) => m[1]);

/* ---------------- the sentences ---------------- */
const KIND_WORD: Record<string, string> = { public: 'public page', record: 'record page' };
const startsWith = (text: string, word: string) => new RegExp(`^${escRe(word)}(?![\\p{L}])`, 'iu').test(text.trim());
const fieldRow = (f: Brief['records'][number]['fields'][number]) => (f.type === 'relation' ? `${snake(f.key)}_id → ${tablePlural(snake(f.relation?.to ?? ''))}` : snake(f.key));

/**
 * Every sentence of the document, in order: the one line, then each section's. `detail`: Technical adds each sentence's rows
 * (keys, kinds, routes, moves and colours); the document keeps them in both and lets `[data-view]` show them, so flipping the
 * view never rebuilds a sentence being written.
 */
export function briefSentences(b: Brief, detail: Detail = 'simple'): BriefSentence[] {
  const link = linker(briefThings(b));
  const out: BriefSentence[] = [];
  const add = (s: BriefSentence) => {
    if (detail === 'simple') delete s.tech;
    out.push(s);
  };
  const role = (r: BriefRole, words = lc(r.label)) => mark(words, `role:${r.key}`);

  // not linked: the one line describes the app, as the approved screen draws it (Kiln links the words once the person changes it)
  if (b.app.oneLiner) add({ group: 'intro', id: 'oneLiner', text: b.app.oneLiner, bind: 'app.oneLiner' });

  /* people and records */
  if (b.roles.length) {
    const staff = b.roles.filter((r) => r.staff), outside = b.roles.filter((r) => !r.staff);
    const said = [
      staff.length && `The ${list(staff.map((r) => role(r)))} use${staff.length > 1 ? '' : 's'} it.`,
      outside.length && `${list(outside.map((r, i) => role(r, i ? lc(plural(r.label)) : cap(plural(r.label)))))} use it from outside the team.`,
    ].filter(Boolean);
    add({ group: 'people', id: 'roles', text: said.join(' '), tech: [['roles', [...staff.map((r) => r.key), ...outside.map((r) => `${r.key} (public)`)].join(' · ')]] });
  }
  b.roles.forEach((r, i) => {   // a description that is already a sentence about its role is the sentence
    if (startsWith(r.description, r.label) || startsWith(r.description, plural(r.label))) add({ group: 'people', id: `role-${r.key}`, text: link(r.description), bind: `roles.${i}.description` });
  });
  if (b.records.length) {
    add({
      group: 'people', id: 'keeps', text: `It keeps ${list(b.records.map((r) => mark(lc(plural(r.label)), `rec:${r.key}`)))}.`,
      tech: b.records.map((r) => [tablePlural(snake(r.key)), r.fields.map(fieldRow).join(', ')]),
    });
  }

  /* how it works: each lifecycle, then the rules and what is still open */
  for (const l of b.lifecycles) {
    if (l.states.length < 2) continue;
    const rec = b.records.find((r) => r.key === l.record), label = rec?.label ?? l.record;
    const final = l.states.findIndex((s) => s.final), cut = final < 0 ? l.states.length : final + 1;
    const path = l.states.slice(0, cut), other = l.states.slice(cut);
    const words = path.map((s) => lc(s.label));
    const noun = rec ? mark(lc(label), `rec:${rec.key}`) : lc(label);
    const status = [path.map((s) => s.key).join(' → '), ...other.map((s) => s.key)].join(' · ');
    add({
      group: 'how', id: `flow-${l.record}`,
      text: `${/^[aeiou]/i.test(label) ? 'An' : 'A'} ${noun} is ${words.length > 1 ? `${words.slice(0, -1).join(', ')}, then ${words[words.length - 1]}` : words[0]}.${other.length ? ` It can be ${list(other.map((s) => lc(s.label)), 'or')}.` : ''}`,
      tech: [['status', status], ...l.moves.map((m): [string, string] => [m.key, `${m.from.join(', ') || 'start'} → ${m.to}${m.roles.length ? ` · ${m.roles.join(', ')}` : ''}${m.guard ? ` · ${m.guard}` : ''}`])],
    });
  }
  b.rules.forEach((r, i) => add({ group: 'how', id: `rule-${i}`, text: link(r.text), bind: `rules.${i}.text`, tech: [['rule', r.kind]] }));
  b.openQuestions.forEach((q, i) => add({ group: 'how', id: `open-${i}`, text: link(q.text), bind: `openQuestions.${i}.text` }));

  /* screens and reports */
  b.screens.forEach((s, i) => {
    const page = mark(s.title, `page:${kebab(s.key)}`), lands = b.roles.filter((r) => r.landsOn === s.key);
    const tech: [string, string][] = [[`/${kebab(s.key)}`, [s.kind, ...s.roles].join(' · ')]];
    const id = `screen-${kebab(s.key)}`;
    if (s.purpose && startsWith(s.purpose, s.title)) return add({ group: 'screens', id, text: link(s.purpose), bind: `screens.${i}.purpose`, tech });
    const about = s.purpose ? `: ${link(lc(bare(s.purpose)))}.` : null;
    const text = lands.length
      ? `The ${list(lands.map((r) => role(r)))} start${lands.length > 1 ? '' : 's'} on ${page}${about ?? '.'}`
      : `${page}${about ?? ` is ${/^[aeiou]/i.test(s.kind) ? 'an' : 'a'} ${KIND_WORD[s.kind] ?? s.kind}.`}`;
    add({ group: 'screens', id, text, tech });
  });
  b.reports.forEach((r, i) => add({
    group: 'screens', id: `report-${i}`, text: link(`${r.title} report${r.measures ? `: ${lc(bare(r.measures))}` : ''}.`),
    ...(r.roles.length ? { tech: [['report', r.roles.join(' · ')]] as [string, string][] } : {}),
  }));

  /* messages */
  b.notifications.forEach((n, i) => add({ group: 'messages', id: `notify-${i}`, text: link(`${/^when\b/i.test(n.when) ? cap(bare(n.when)) : `When ${lc(bare(n.when))}`}, tell ${lc(bare(n.to))}.`) }));

  /* look */
  const { direction, palette, typeface } = b.design;
  if (direction) {
    const tech: [string, string][] = [];
    if (palette.canvas || palette.ink || palette.accent) tech.push(['colours', [palette.canvas, palette.ink, palette.accent].filter(Boolean).join(' · ')]);
    if (typeface.heading || typeface.body) tech.push(['type', [typeface.heading, typeface.body].filter(Boolean).join(', ')]);
    add({ group: 'look', id: 'look', text: link(direction), bind: 'design.direction', ...(tech.length ? { tech } : {}) });
  }
  return out;
}
