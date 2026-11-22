/**
 * The Explore job's agents: typed tools only, no web, shell or files. Whatever a crawled page says, a contact detail, a
 * price or a link reaches the brief only if it is really on the site or in the person's own words: the tool handlers
 * check, because prompts alone can't hold against text a stranger wrote.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { IMAGERY, MOTION_LEVELS, PROOF_KINDS, SITE_PATH, SITE_TYPES, type SiteBrief } from 'studio-shared';
import { costStopped, def, reply, run, type Agent } from '../../agent.ts';
import { effort, model, type ModelRole } from '../../models.ts';
import { emit, log } from '../../events.ts';
import { supportedFonts } from '../../fonts.ts';
import { ROOT, dataBlock, prompt } from '../common.ts';

const HEX = /^#[0-9a-fA-F]{6}$/;

const LANES: Record<'request' | 'reader' | 'eye' | 'labeller', { label: string; role: ModelRole }> = {
  request: { label: 'Your request', role: 'PLAN' },
  reader: { label: 'What the site says', role: 'PLAN' },
  eye: { label: 'How the site looks', role: 'PLAN' },
  labeller: { label: 'Describing the images', role: 'JUDGE' },
};
export const lane = (id: keyof typeof LANES, state: 'working' | 'done' | 'failed', text: string) => emit({ type: 'build.agent', id, label: LANES[id].label, model: model(LANES[id].role), state, text });

/**
 * One agent, until its work is in. A session can stay open after its last tool call has landed (seen with `done` called
 * and no answer coming back), and waiting for it would hold the whole job until the stall watchdog: the job needs what
 * the tools wrote, not the session's goodbye. `finished`: it called its last tool. `enough`: what it wrote will do if
 * it goes quiet. Anything else that goes quiet is a real failure, and says so well before the watchdog.
 */
async function runUntil(agent: Agent, text: string, tag: string, finished: () => boolean, enough: () => boolean, quietMs = 90_000, limitMs = 300_000) {
  agent.stream = true;
  try {
    await attempt(agent, text, tag, finished, enough, quietMs, limitMs);
  } catch (e) {
    if (costStopped() || !/stopped answering/.test((e as Error).message)) throw e;
    // what it had written stays: its tools can safely be called again
    log(`${agent.name}: went quiet; trying once more`);
    agent.session = undefined;
    await attempt(agent, text, `${tag}-again`, finished, enough, quietMs, limitMs);
  }
}

async function attempt(agent: Agent, text: string, tag: string, finished: () => boolean, enough: () => boolean, quietMs: number, limitMs: number) {
  let last = Date.now();
  agent.tools = agent.tools.map((t) => ({ ...t, handler: async (a: unknown, e: unknown) => { last = Date.now(); return t.handler(a as never, e); } }));
  let settled = false;
  let failure: unknown = null;
  const work = run(agent, text, tag).catch((e) => { failure = e; }).finally(() => { settled = true; });
  const started = Date.now();
  let doneAt = 0;
  while (!settled) {
    await new Promise((r) => setTimeout(r, 400));
    if (costStopped()) break;
    if (finished()) {
      doneAt ||= Date.now();
      if (Date.now() - doneAt > 8_000) { log(`${agent.name}: finished, its session is still open; moving on`); return; }
    } else if (Date.now() - last > quietMs || Date.now() - started > limitMs) {
      if (enough()) { log(`${agent.name}: quiet with its work in; moving on`); return; }
      throw new Error(`${agent.name} stopped answering`);
    }
  }
  await work;
  if (failure) throw failure;
}

const camel = (s: string) => {
  const w = s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
  const k = w.map((x, i) => (i ? x[0].toUpperCase() + x.slice(1) : x)).join('');
  return /^[a-z]/.test(k) ? k.slice(0, 40) : `page${k}`.slice(0, 40);
};
const squash = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '');

export type Reading = { changes: string[]; design: 'follow' | 'new'; lookWords: string; motion: (typeof MOTION_LEVELS)[number] };

/** Your request, as Studio understood it. It sees only the person's words: nothing a page says can change this. */
export async function readRequest(request: string): Promise<Reading> {
  const out: Reading = { changes: [], design: 'follow', lookWords: '', motion: 'lively' };
  if (!request.trim()) { lane('request', 'done', 'No changes: follow the site as it is'); return out; }
  let said = false;
  const set = def(tool('set_changes', 'What the person asked for, and whether they want a new design.', {
    changes: z.array(z.string().max(300)).max(20), design: z.enum(['follow', 'new']), look_words: z.string().max(400), motion: z.enum(MOTION_LEVELS),
  }, async (a) => {
    Object.assign(out, { changes: a.changes.map((c) => c.trim()).filter(Boolean), design: a.design, lookWords: a.look_words.trim(), motion: a.motion });
    said = true;
    return reply('ok — stop here.');
  }));
  lane('request', 'working', 'Reading your request');
  try {
    await runUntil({ name: 'Your request', model: model('PLAN'), effort: effort('SMALL'), maxTurns: 3, system: prompt('explore-request.md'), tools: [set] }, dataBlock('person_request', request), 'request', () => said, () => said, 60_000, 120_000);
    lane('request', 'done', out.design === 'new' ? 'A new design, with the site’s information' : out.changes.length ? `${out.changes.length} change${out.changes.length === 1 ? '' : 's'}` : 'Read');
  } catch (e) {
    // not fatal: the request is still there in full for the others, and plain words can still say what they want
    log(`request reader: ${(e as Error).message}`);
    if (/\b(revamp|redesign|re-design|new design|new look|from scratch|completely new|brand new)\b/i.test(request)) out.design = 'new';
    lane('request', 'failed', 'Read as written');
  }
  return out;
}

/** A label and description per picture, so the Plan knows what each shows. Not fatal: they fall back to the site's own. */
export async function labelImages(dir: string, items: { id: string; thumb: string }[]): Promise<Map<string, { label: string; alt: string }>> {
  const out = new Map<string, { label: string; alt: string }>();
  if (!items.length) { lane('labeller', 'done', 'No pictures to describe'); return out; }
  lane('labeller', 'working', `${items.length} image${items.length === 1 ? '' : 's'}`);
  try {
    for (let i = 0; i < items.length; i += 10) {
      if (costStopped()) break;
      const batch = items.slice(i, i + 10);
      const set = def(tool('label_images', 'A label and description per picture.', { labels: z.array(z.object({ n: z.number().int(), label: z.string().max(120), alt: z.string().max(300) })).max(10) }, async ({ labels }) => {
        for (const l of labels) { const it = batch[l.n - 1]; if (it) out.set(it.id, { label: l.label.trim(), alt: l.alt.trim() }); }
        return reply('ok — stop here.');
      }));
      const agent: Agent = {
        name: 'Describing the images', model: model('JUDGE'), effort: effort('SMALL'), maxTurns: 3, system: prompt('explore-labels.md'), tools: [set],
        images: batch.map((b) => ({ mediaType: b.thumb.endsWith('.png') ? 'image/png' as const : 'image/jpeg' as const, data: readFileSync(path.join(dir, 'shots', b.thumb)).toString('base64') })),
      };
      const before = out.size;
      await runUntil(agent, `${batch.length} pictures, numbered 1 to ${batch.length} in the order shown.`, `labels-${i}`, () => out.size > before, () => out.size > before, 60_000, 120_000);
    }
    lane('labeller', 'done', 'Every image has a description');
  } catch (e) {
    log(`labeller: ${(e as Error).message}`);
    lane('labeller', 'failed', 'Left with the site’s own descriptions');
  }
  return out;
}

export type Evidence = { text: string; emails: string[]; phones: string[]; links: string[]; request: string };

/** The reader: everything in the brief that comes from the site's words. */
export async function readSite(put: (key: keyof SiteBrief, value: unknown) => void, draft: SiteBrief, ev: Evidence, siteText: string, runTag: string) {
  const known = squash(`${ev.text} ${ev.request}`);
  const isReal = (s: string | undefined) => !s?.trim() || known.includes(squash(s));
  const links = new Set(ev.links);
  const missing = (what: string, value: string) => `"${value.slice(0, 80)}" isn't in the site's text or the person's request, so it can't be ${what}. Leave it out and add it to note_missing.`;
  let finished = false;
  let wroteContent = false;
  const tools = [
    def(tool('set_overview', 'What the organisation is, who visits, the main action, and how it reads in search.', {
      name: z.string().max(120), one_liner: z.string().max(300), type: z.enum(SITE_TYPES), audience: z.string().max(400), main_action_label: z.string().max(60), main_action_goal: z.string().max(200), industry: z.string().max(120), goals: z.string().max(300), seo_title: z.string().max(120), seo_description: z.string().max(300),
    }, async (a) => {
      if (!isReal(a.name)) return reply(missing('its name', a.name), true);
      put('site', { ...draft.site, name: a.name.trim() || draft.site.name, oneLiner: a.one_liner.trim(), type: a.type, audience: a.audience.trim(), primaryAction: { label: a.main_action_label.trim(), goal: a.main_action_goal.trim() } });
      put('context', { ...draft.context, industry: a.industry.trim(), goals: a.goals.trim() });
      put('seo', { title: a.seo_title.trim(), description: a.seo_description.trim() });
      return reply({ ok: true });
    })),
    def(tool('set_pages', 'The pages of the new site, home first (path "/").', {
      pages: z.array(z.object({ title: z.string().max(80), path: z.string().max(120), purpose: z.string().max(240), sections: z.array(z.string().max(200)).max(20) })).min(1).max(12),
    }, async ({ pages }) => {
      const bad = pages.filter((p) => !SITE_PATH.test(p.path)).map((p) => p.path);
      if (bad.length) return reply(`These aren't usable addresses: ${bad.join(', ')}. Use "/" or lowercase "/kebab-case" with no extension or query.`, true);
      if (!pages.some((p) => p.path === '/')) return reply('The home page, path "/", must be one of them.', true);
      if (new Set(pages.map((p) => p.path)).size !== pages.length) return reply('Two pages have the same address.', true);
      const keys = new Set<string>();
      const out = pages.map((p) => { let k = p.path === '/' ? 'home' : camel(p.title || p.path); while (keys.has(k)) k += '2'; keys.add(k); return { key: k, title: p.title.trim(), path: p.path, purpose: p.purpose.trim(), sections: p.sections.map((s) => s.trim()).filter(Boolean) }; });
      put('pages', [...out].sort((a, b) => (a.path === '/' ? -1 : b.path === '/' ? 1 : 0)));
      return reply({ ok: true, pages: out.length });
    })),
    def(tool('set_content', 'The real story, offerings, people, places, proof and questions.', {
      story: z.string().max(2000),
      offerings: z.array(z.object({ title: z.string().max(160), text: z.string().max(500), price: z.string().max(40).optional() })).max(40),
      people: z.array(z.object({ name: z.string().max(100), role: z.string().max(120), bio: z.string().max(600).optional() })).max(40),
      places: z.array(z.object({ name: z.string().max(120), address: z.string().max(240), hours: z.string().max(240).optional() })).max(12),
      proof: z.array(z.object({ kind: z.enum(PROOF_KINDS), text: z.string().max(500), by: z.string().max(120).optional() })).max(30),
      faqs: z.array(z.object({ q: z.string().max(240), a: z.string().max(800) })).max(30),
    }, async (a) => {
      const refused = [
        ...a.offerings.filter((o) => !isReal(o.price)).map((o) => missing('a price', o.price!)),
        ...a.people.filter((p) => !isReal(p.name)).map((p) => missing('a person', p.name)),
        ...a.places.flatMap((p) => [isReal(p.address) ? '' : missing('an address', p.address), isReal(p.hours) ? '' : missing('opening hours', p.hours!)]).filter(Boolean),
        ...a.proof.flatMap((p) => [isReal(p.text) ? '' : missing('proof', p.text), isReal(p.by) ? '' : missing('a source', p.by!)]).filter(Boolean),
      ];
      if (refused.length) return reply(`Not saved. ${refused.slice(0, 6).join(' ')}`, true);
      put('content', a);
      wroteContent = true;
      return reply({ ok: true });
    })),
    def(tool('set_contact', 'The email, phone, address and social links it shows.', {
      email: z.string().max(200).optional(), phone: z.string().max(60).optional(), address: z.string().max(300).optional(),
      socials: z.array(z.object({ network: z.string().max(40), url: z.string().max(400) })).max(12).optional(),
    }, async (a) => {
      const refused = [
        a.email && !ev.emails.includes(a.email.trim().toLowerCase()) && !isReal(a.email) ? missing('its email', a.email) : '',
        a.phone && !ev.phones.includes(a.phone.trim()) && !isReal(a.phone) ? missing('its phone', a.phone) : '',
        !isReal(a.address) ? missing('its address', a.address!) : '',
        ...(a.socials ?? []).filter((s) => !/^https?:\/\//i.test(s.url) || (!links.has(s.url) && !isReal(s.url))).map((s) => missing('a link', s.url)),
      ].filter(Boolean);
      if (refused.length) return reply(`Not saved. ${refused.join(' ')}`, true);
      put('contact', { ...draft.contact, email: a.email?.trim().toLowerCase() ?? '', phone: a.phone?.trim() ?? '', address: a.address?.trim() ?? '', socials: a.socials ?? [] });
      return reply({ ok: true });
    })),
    def(tool('set_voice', 'How it sounds.', { tone: z.string().max(200), avoid: z.string().max(200) }, async (a) => { put('voice', { tone: a.tone.trim(), avoid: a.avoid.trim() }); return reply({ ok: true }); })),
    def(tool('note_missing', 'What the person needs to fill in or confirm.', { questions: z.array(z.string().max(240)).max(12) }, async ({ questions }) => { put('openQuestions', questions.map((q) => q.trim()).filter(Boolean).map((text) => ({ text, label: '', about: '' }))); return reply({ ok: true }); })),
    def(tool('done', 'Finish. Refused until the overview and pages are in.', { summary: z.string() }, async () => {
      if (!draft.site.oneLiner || !draft.pages.length) return reply('Not finished: set_overview and set_pages first.', true);
      finished = true;
      return reply('ok — stop here.');
    })),
  ];
  const agent: Agent = { name: 'What the site says', model: model('PLAN'), effort: effort('GENERATE'), maxTurns: 16, system: prompt('explore-reader.md'), tools };
  const text = [
    dataBlock('person_request', ev.request || 'No changes: keep it as it is.'),
    dataBlock(`site_text_${runTag}`, siteText),
    dataBlock('contact_details_found', JSON.stringify({ emails: ev.emails, phones: ev.phones, links: ev.links.filter((l) => !l.startsWith('mailto:')).slice(0, 60) })),
    'Write the brief: the tools in order, then done.',
  ].join('\n\n');
  lane('reader', 'working', 'Reading every page');
  const written = () => !!draft.site.oneLiner && draft.pages.length > 0 && wroteContent;
  await runUntil(agent, text, 'reader', () => finished, written);
  if (!finished && !written() && !costStopped()) await runUntil(agent, 'You stopped before done. Fix what was refused, put what is missing, and call done.', 'reader-2', () => finished, written);
  if (!finished && !written()) throw new Error('The reader stopped before the brief was written');
  lane('reader', 'done', `${draft.pages.length} page${draft.pages.length === 1 ? '' : 's'}, their words and contact details`);
}

export type EyeNotes = { character: string; hero: string; header: string; rhythm: string; layouts: Map<string, string> };

/** The design eye: what the site looks like, from its screenshots and what was measured. */
export async function readLook(put: (key: keyof SiteBrief, value: unknown) => void, draft: SiteBrief, slices: { file: string; label: string }[], dir: string, measured: unknown, paths: string[], request: string, onFonts: (h: string, b: string) => void): Promise<EyeNotes> {
  const fonts = supportedFonts(ROOT);
  const notes: EyeNotes = { character: '', hero: '', header: '', rhythm: '', layouts: new Map() };
  let finished = false;
  const tools = [
    def(tool('set_design', 'The design of the site.', {
      direction: z.string().max(800), canvas: z.string(), ink: z.string(), accent: z.string(), heading_font: z.string(), body_font: z.string(),
      corners: z.enum(['sharp', 'rounded', 'pill']), dark_mode: z.boolean(), imagery: z.enum(IMAGERY), motion_level: z.enum(MOTION_LEVELS), motion_ideas: z.array(z.string().max(120)).max(6),
      character: z.string().max(200), hero: z.string().max(400), header: z.string().max(400), rhythm: z.string().max(400),
    }, async (a) => {
      const bad = [a.canvas, a.ink, a.accent].filter((c) => !HEX.test(c));
      if (bad.length) return reply(`Colours must be #rrggbb: ${bad.join(', ')}`, true);
      const unknown = [a.heading_font, a.body_font].filter((f) => !fonts.includes(f));
      if (unknown.length) return reply(`There is no font ${unknown.join(', ')}. Use a key from the list.`, true);
      put('design', { direction: a.direction.trim(), palette: { canvas: a.canvas.toLowerCase(), ink: a.ink.toLowerCase(), accent: a.accent.toLowerCase() }, typeface: { heading: a.heading_font, body: a.body_font }, corners: a.corners, darkMode: a.dark_mode, imagery: a.imagery, fromPerson: true });
      put('motion', { level: a.motion_level, ideas: a.motion_ideas.map((x) => x.trim()).filter(Boolean) });
      Object.assign(notes, { character: a.character.trim(), hero: a.hero.trim(), header: a.header.trim(), rhythm: a.rhythm.trim() });
      onFonts(a.heading_font, a.body_font);
      return reply({ ok: true });
    })),
    def(tool('set_page_layout', 'How one page is composed.', { path: z.string(), layout: z.string().max(1500) }, async (a) => {
      if (!paths.includes(a.path)) return reply(`The pages are: ${paths.join(', ')}`, true);
      notes.layouts.set(a.path, a.layout.trim());
      return reply({ ok: true });
    })),
    def(tool('done', 'Finish. Refused until the design is in.', { summary: z.string() }, async () => {
      if (!notes.character) return reply('Not finished: set_design first.', true);
      finished = true;
      return reply('ok — stop here.');
    })),
  ];
  const agent: Agent = {
    name: 'How the site looks', model: model('PLAN'), effort: effort('GENERATE'), maxTurns: 14, tools,
    system: `${prompt('explore-eye.md')}\n\n## Fonts\n${fonts.join(', ')}`,
    images: slices.map((s) => ({ mediaType: 'image/jpeg' as const, data: readFileSync(path.join(dir, 'slices', s.file)).toString('base64') })),
  };
  const text = [
    `The screenshots, in order:\n${slices.map((s, i) => `${i + 1}. ${s.label}`).join('\n')}`,
    dataBlock('measured', JSON.stringify(measured)),
    dataBlock('person_request', request || 'No changes: keep it as it is.'),
    'Describe the design: set_design, set_page_layout per page, then done.',
  ].join('\n\n');
  lane('eye', 'working', 'Looking at the screenshots');
  const described = () => !!notes.character;
  await runUntil(agent, text, 'eye', () => finished, described);
  if (!finished && !described() && !costStopped()) await runUntil(agent, 'You stopped before done. Fix what was refused, put what is missing, and call done.', 'eye-2', () => finished, described);
  if (!finished && !described()) throw new Error('The design eye stopped before the look was described');
  lane('eye', 'done', 'Colours, type and a note on each page’s layout');
  return notes;
}
