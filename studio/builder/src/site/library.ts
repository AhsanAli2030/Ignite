/**
 * The design library: reusable website designs, kept in git under studio/design-library/systems/<id>/ so every machine
 * that pulls the repo can reuse them. A system holds only what can move between clients: a structural fingerprint, a
 * generalised design family, the look's reusable parts, the header and footer directions and the signature pieces, with
 * every client name taken out. This file is the shape, the loading (each entry validated alone: a bad one is skipped,
 * never a crash), the keyword shortlist and the leak check. Matching is in library-match.ts, saving in library-save.ts.
 *
 *   bun studio/builder/src/site/library.ts --check
 *
 * Read from this checkout and the main one; written to the main one, so a replica Studio's tree stays clean.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { MOTION_EFFECTS, STYLE_IDS, siteBriefSchema, type SiteBrief } from 'studio-shared';
import { z } from 'zod';
import { supportedFonts } from '../fonts.ts';
import { AXES, KNOWN, closest, isFingerprint, rulesFrom, type Fingerprint } from './axes.ts';
import { ROOT } from './common.ts';
import { FAMILIES, type Family } from './families.ts';
import { PHOTOS } from './invent.ts';

const TONES = ['canvas', 'surface', 'ink', 'accent'] as const;
const SCALES = ['calm', 'editorial', 'display'] as const;
const BUTTONS = ['square', 'rounded', 'pill'] as const;
const lines = z.array(z.string().min(1)).min(1);
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

/** A family as stored: no id, and none of the rules (`never`, `must`), which are always re-derived from the fingerprint. */
export const storedFamilySchema = z.object({
  name: z.string().min(2), idea: z.string().min(10),
  photos: z.enum(['lead', 'support', 'none']), paper: z.boolean().default(false),
  structure: lines, headings: z.string().min(1), lists: z.string().min(1), pictures: z.string().min(1),
  tones: z.array(z.enum(TONES)).min(1), toneRule: z.string().min(1),
  scales: z.array(z.enum(SCALES)).min(1), radius: z.tuple([z.number().min(0).max(28), z.number().min(0).max(28)]),
  buttons: z.array(z.enum(BUTTONS)).min(1), buttonRule: z.string().min(1),
  moves: lines, fonts: z.array(z.tuple([z.string(), z.string()])).min(1), colours: lines,
  heroes: lines, innerOpenings: lines, closings: lines, headers: lines, footers: lines, rhythms: lines,
  pageShape: z.string().min(1), example: z.string().min(1),
});

export const systemSchema = z.object({
  v: z.literal(1),
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  status: z.enum(['proven', 'seed']),
  /** A hash of the site it came from, or the brand document's id: never a slug or a name. */
  origin: z.string().min(1),
  createdAt: z.string(),
  card: z.object({
    summary: z.string().min(10), suits: z.string().min(3), avoid: z.string().default(''),
    mood: z.string().default(''), surface: z.enum(['light', 'dark', 'mixed']).default('light'), density: z.enum(['sparse', 'moderate', 'dense']).default('moderate'),
    /** Words a shortlist may also match on (a brand document's tags): never shown to a visitor. */
    aliases: z.array(z.string()).default([]),
    /**
     * Made for a site with these parts of the kit: one (cinematic, depth, webgl, stored as the string, as before) or
     * several (stored as the list). Offered to a site that uses at least these parts (library-match.ts `eligible`).
     */
    experience: z.union([z.enum(STYLE_IDS), z.array(z.enum(STYLE_IDS)).min(2)]).optional(),
    /** Saved before the styles had one field: true is the cinematic style. */
    cinematic: z.boolean().optional(),
  }),
  fingerprint: z.record(z.string(), z.string()),
  family: storedFamilySchema,
  look: z.object({
    language: z.string().min(1),
    /** Only when nobody gave colours or a logo. */
    palette: z.object({ canvas: hex, ink: hex, accent: hex }).optional(),
  }),
  chrome: z.object({ header: z.string(), footer: z.string() }),
  pieces: z.array(z.object({ file: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*\.tsx$/), role: z.enum(['idea', 'device']) })).default([]),
});

export type StoredSystem = z.infer<typeof systemSchema>;
/** A system with its piece files and where it was read from. */
export type System = StoredSystem & { dir: string; files: Record<string, string> };

/** What a match looks at: a built-in family or a stored system, in one shape. */
export type Candidate = {
  /** Stored systems: their id. Built-in families: theirs. */
  id: string;
  kind: 'builtin' | 'stored';
  name: string; idea: string; suits: string; avoid: string;
  status: 'proven' | 'seed';
  fingerprint: Fingerprint;
  system?: System;
  /** What the shortlist matches on. */
  text: string;
};

export const IDEA_FILE = 'idea-mark.tsx';
export const IDEA_NAME = 'IdeaMark';

/* ---------- where it lives ---------- */

export const mainRoot = () => ROOT.split(`${path.sep}.claude${path.sep}worktrees${path.sep}`)[0];
const libDir = (root: string) => path.join(root, 'studio', 'design-library', 'systems');
/** Written here, always: untracked files in a replica's tree would block its merge and removal. */
export const writeDir = () => libDir(mainRoot());
export const readDirs = () => [...new Set([libDir(mainRoot()), libDir(ROOT)])].filter((d) => existsSync(d));
export const originOf = (slug: string) => createHash('sha1').update(`studio-site:${slug}`).digest('hex').slice(0, 12);
/** A brand document's origin: hashed too, so a design never carries the brand's name. */
export const brandOrigin = (id: string) => `brand:${createHash('sha1').update(`studio-brand:${id}`).digest('hex').slice(0, 12)}`;

/* ---------- reading ---------- */

const fontPairs = (f: { fonts: [string, string][] }, fonts: Set<string>) => f.fonts.filter(([h, b]) => fonts.has(h) && fonts.has(b));

/** Everything wrong with one raw entry; null problems means it is good. */
export function validateSystem(raw: unknown, fonts: Set<string>): { system?: StoredSystem; problems: string[] } {
  const parsed = systemSchema.safeParse(raw);
  if (!parsed.success) return { problems: parsed.error.issues.slice(0, 4).map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`) };
  const s = parsed.data;
  const out: string[] = [];
  if (!isFingerprint(s.fingerprint)) out.push(`the fingerprint needs one exact value on every axis: ${Object.keys(AXES).join(', ')}`);
  if (!fontPairs(s.family, fonts).length) out.push('no font pair of this entry exists in the font catalog');
  if (s.family.radius[0] > s.family.radius[1]) out.push('radius is [min, max]');
  const moves = s.family.moves.filter((m) => !(MOTION_EFFECTS as readonly string[]).includes(m));
  if (moves.length) out.push(`no such motion moves: ${moves.join(', ')}`);
  if (isFingerprint(s.fingerprint)) {
    const said = [...s.family.structure, s.family.headings, s.family.lists, s.family.pictures, s.family.buttonRule, s.family.example, ...s.family.heroes, ...s.family.innerOpenings, ...s.family.closings, ...s.family.headers, ...s.family.footers, ...s.family.rhythms, s.look.language, s.chrome.header, s.chrome.footer].join(' ');
    for (const n of rulesFrom(s.fingerprint).never) if (!n.files && new RegExp(n.regex).test(said)) out.push(`its own words break a rule of its fingerprint: ${n.why}`);
  }
  if (s.pieces.filter((p) => p.role === 'idea').length > 1) out.push('one idea piece at most');
  const idea = s.pieces.find((p) => p.role === 'idea');
  if (idea && idea.file !== IDEA_FILE) out.push(`the idea piece is ${IDEA_FILE}`);
  return out.length ? { problems: out } : { system: s, problems: [] };
}

/** Every stored system that can be used, and why the others can't (reported, never thrown). */
export function loadLibrary(): { systems: System[]; skipped: { dir: string; problems: string[] }[] } {
  const fonts = new Set(supportedFonts(ROOT));
  const seen = new Map<string, System>();
  const skipped: { dir: string; problems: string[] }[] = [];
  for (const root of readDirs()) {
    for (const entry of readdirSync(root, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name.includes('.tmp-')) continue;
      const dir = path.join(root, entry.name);
      try {
        const v = validateSystem(JSON.parse(readFileSync(path.join(dir, 'system.json'), 'utf8')), fonts);
        if (!v.system) { skipped.push({ dir, problems: v.problems }); continue; }
        if (v.system.id !== entry.name) { skipped.push({ dir, problems: [`the folder is ${entry.name} but the id is ${v.system.id}`] }); continue; }
        const files: Record<string, string> = {};
        const missing: string[] = [];
        for (const p of v.system.pieces) {
          try { files[p.file] = readFileSync(path.join(dir, 'pieces', p.file), 'utf8'); } catch { missing.push(p.file); }
        }
        if (missing.length) { skipped.push({ dir, problems: [`missing piece files: ${missing.join(', ')}`] }); continue; }
        if (!seen.has(v.system.id)) seen.set(v.system.id, { ...v.system, dir, files });
      } catch (e) {
        skipped.push({ dir, problems: [(e as Error).message.slice(0, 160)] });
      }
    }
  }
  return { systems: [...seen.values()], skipped };
}

/** The family of a stored system, ready for `drawDirection`: its rules are the fingerprint's, never stored text. */
export function systemFamily(s: StoredSystem): Family {
  const fp = s.fingerprint as Fingerprint;
  const { never, must } = rulesFrom(fp);
  return { id: `library-${s.id}`, suits: s.card.suits, ...s.family, photos: PHOTOS[fp.pictures] ?? s.family.photos, never, must };
}

export function candidates(): { all: Candidate[]; skipped: { dir: string; problems: string[] }[] } {
  const { systems, skipped } = loadLibrary();
  const built: Candidate[] = FAMILIES.filter((f) => KNOWN[f.id]).map((f) => ({
    id: f.id, kind: 'builtin' as const, name: f.name, idea: f.idea, suits: f.suits, avoid: '', status: 'proven' as const, fingerprint: KNOWN[f.id], text: `${f.name} ${f.idea} ${f.suits}`,
  }));
  const stored: Candidate[] = systems.map((s) => ({
    id: s.id, kind: 'stored' as const, name: s.family.name, idea: s.family.idea, suits: s.card.suits, avoid: s.card.avoid, status: s.status, fingerprint: s.fingerprint as Fingerprint, system: s,
    text: `${s.family.name} ${s.family.idea} ${s.card.summary} ${s.card.suits} ${s.card.mood} ${s.card.aliases.join(' ')}`,
  }));
  return { all: [...built, ...stored], skipped };
}

/* ---------- the shortlist ---------- */

const STOP = new Set('a an the and or but of to in on for with at by from is are be it this that you your do does should would can will what who how when which there their they them we our i me my any as if so not no yes site website page pages new one more most very also into out about'.split(' '));
export const words = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w));
export const stem = (w: string) => w.replace(/(?:ing|ers|er|es|s|ed|ly)$/, '');

const TYPE_WORDS: Record<string, string> = {
  business: 'business services professional clinic office practice company local',
  education: 'school university education course learning students college academic',
  hospitality: 'restaurant cafe food hotel menu booking hospitality table kitchen',
  event: 'event festival tickets conference programme lineup venue',
  portfolio: 'portfolio studio work creative designer photographer showcase',
  product: 'product app software saas platform tool',
  nonprofit: 'charity community nonprofit campaign donate volunteer',
  personal: 'personal portfolio author writer artist',
};

/** What this brief is about, as stems: its type, industry, one-liner, audience, tone and the person's own words. */
export function briefStems(b: SiteBrief): Set<string> {
  const text = [TYPE_WORDS[b.site.type] ?? '', b.site.type, b.context.industry, b.site.oneLiner, b.site.audience, b.voice.tone, b.design.imagery, b.design.fromPerson ? b.design.direction : '', ...b.pages.map((p) => p.title)].join(' ');
  return new Set(words(text).map(stem));
}

const scoreOf = (c: Candidate, stems: Set<string>) => {
  const mine = new Set(words(c.text).map(stem));
  let n = 0;
  for (const w of mine) if (stems.has(w)) n++;
  const avoid = new Set(words(c.avoid).map(stem));
  for (const w of avoid) if (stems.has(w)) n -= 2;
  return n;
};

/** Keyword-ranked candidates: up to `reserved` proven ones always make it, so a pile of seeds can't crowd them out. */
export function shortlist(list: Candidate[], b: SiteBrief, size = 12, reserved = 6): Candidate[] {
  const stems = briefStems(b);
  const ranked = list.map((c) => ({ c, s: scoreOf(c, stems) })).sort((x, y) => y.s - x.s || (x.c.status === 'proven' ? -1 : 1) - (y.c.status === 'proven' ? -1 : 1));
  const proven = ranked.filter((x) => x.c.status === 'proven').slice(0, reserved);
  const picked = new Set(proven.map((x) => x.c.id));
  const rest = ranked.filter((x) => !picked.has(x.c.id)).slice(0, Math.max(0, size - proven.length));
  return [...proven, ...rest].sort((x, y) => y.s - x.s).map((x) => x.c);
}

/** The smallest number of axes this fingerprint differs by from any in the list (9 for none). */
export const distanceTo = (f: Fingerprint, others: Fingerprint[]) => closest(f, others);

/* ---------- leaks: a client's own words never go into a shared design ---------- */

/** Text as lowercase words, camelCase and kebab-case split, with a space at each end so a phrase matches whole words. */
export const flat = (t: string) => ` ${t.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
const NAME_STOP = new Set(['the', 'and', 'for', 'with', 'from', 'this', 'that']);

/** What would identify the client: the name and its words, people, places, addresses, contact details and socials. */
export function leakTerms(b: SiteBrief, slug: string): { phrases: string[]; digits: string[] } {
  const industry = new Set(words(`${b.context.industry} ${b.site.type}`));
  const phrases = new Set<string>();
  const add = (t: string | undefined, min = 4) => { const f = flat(t ?? '').trim(); if (f.length >= min) phrases.add(f); };
  add(b.site.name); add(slug); add(b.site.slug);
  for (const w of words(b.site.name)) if (w.length >= 4 && !NAME_STOP.has(w) && !industry.has(w)) add(w);
  for (const p of b.content.people) { add(p.name); for (const w of words(p.name)) if (w.length >= 4) add(w); }
  for (const p of b.content.places) { add(p.name); add(p.address); }
  add(b.contact.address); add(b.contact.email);
  for (const s of b.contact.socials) { add(s.url); add(s.network === 'instagram' || s.network === 'facebook' ? '' : s.network, 99); }
  const domain = (b.contact.email.split('@')[1] ?? '').split('.')[0];
  if (domain && domain.length >= 4) add(domain);
  const digits = [b.contact.phone, ...b.content.places.map((p) => p.hours ?? '')].map((t) => t.replace(/\D/g, '')).filter((d) => d.length >= 7);
  return { phrases: [...phrases], digits };
}

const RAW_LEAKS: [RegExp, string, 'prose'?][] = [
  [/[\w.+-]+@[\w-]+\.[a-z]{2,}/i, 'an email address'],
  [/https?:\/\/(?!images\.unsplash\.com|www\.w3\.org)/i, 'a web address'],
  // prose only: the numbers in a drawing's path data look like a phone number, and the client's own number is caught below
  [/(?:\+?\d[\s().-]?){9,}/, 'a phone number', 'prose'],
  [/\b(?:asset|unsplash):[\w-]+/, 'a reference to an upload or a photograph'],
];

/** What leaks, as sentences. `texts`: words and code (comments count). Empty when clean. */
export function findLeaks(texts: Record<string, string>, terms: ReturnType<typeof leakTerms>): string[] {
  const out: string[] = [];
  for (const [where, text] of Object.entries(texts)) {
    const f = flat(`${where} ${text}`);
    for (const t of terms.phrases) if (f.includes(` ${t} `)) out.push(`${where}: "${t}" is the client's own word`);
    const d = text.replace(/\D/g, '');
    for (const n of terms.digits) if (d.includes(n)) out.push(`${where}: a phone number of the client`);
    for (const [re, what, only] of RAW_LEAKS) if ((!only || !where.startsWith('piece ')) && re.test(text)) out.push(`${where}: ${what}`);
  }
  return [...new Set(out)];
}

/* ---------- writing ---------- */

const kebab = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 36) || 'design';
export const makeId = (name: string, seed: string) => `${kebab(name)}-${createHash('sha1').update(seed).digest('hex').slice(0, 4)}`;

/** Written whole or not at all: a temporary folder, then one rename. */
export function writeSystem(system: StoredSystem, files: Record<string, string>): string {
  const root = writeDir();
  const dir = path.join(root, system.id);
  const tmp = `${dir}.tmp-${process.pid}`;
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(path.join(tmp, 'pieces'), { recursive: true });
  writeFileSync(path.join(tmp, 'system.json'), `${JSON.stringify(system, null, 2)}\n`);
  for (const [name, code] of Object.entries(files)) writeFileSync(path.join(tmp, 'pieces', name), code);
  rmSync(dir, { recursive: true, force: true });
  renameSync(tmp, dir);
  return dir;
}

export const removeSystem = (id: string) => { rmSync(path.join(writeDir(), id), { recursive: true, force: true }); };

/** A piece's `@/components/<name>` imports, to order pieces so each comes after what it uses. */
export function importOrder(files: Record<string, string>): string[] {
  const names = Object.keys(files);
  const uses = (f: string) => [...files[f].matchAll(/@\/components\/([\w-]+)/g)].map((m) => `${m[1]}.tsx`).filter((n) => n !== f && n in files);
  const done: string[] = [];
  const visit = (f: string, trail: string[]) => {
    if (done.includes(f) || trail.includes(f)) return;
    for (const u of uses(f)) visit(u, [...trail, f]);
    done.push(f);
  };
  for (const f of names) visit(f, []);
  return done;
}

/* ---------- self-check ---------- */

if (import.meta.main && process.argv.includes('--check')) {
  const fonts = new Set(supportedFonts(ROOT));
  const failed: string[] = [];
  const ok = (name: string, cond: boolean) => { if (!cond) failed.push(name); };
  const sample = (over: Record<string, unknown> = {}) => {
    const f = FAMILIES.find((x) => x.id === 'front-desk')!;
    const { id: _id, suits: _s, never: _n, must: _m, ...family } = f;
    return { v: 1, id: 'front-desk-test', status: 'proven', origin: 'abc', createdAt: '2026-11-05', card: { summary: 'A calm clinic front desk.', suits: 'clinics' }, fingerprint: KNOWN['front-desk'], family, look: { language: 'Calm.' }, chrome: { header: 'h', footer: 'f' }, pieces: [], ...over };
  };
  ok('a stored built-in validates', !!validateSystem(sample(), fonts).system || (console.log(validateSystem(sample(), fonts).problems), false));
  ok('a bad fingerprint is refused', !validateSystem(sample({ fingerprint: { align: 'nope' } }), fonts).system);
  ok('a missing font pair is refused', !validateSystem(sample({ family: { ...(sample().family as object), fonts: [['no-such', 'font']] } }), fonts).system);
  ok('an id with capitals is refused', !validateSystem(sample({ id: 'Bad Id' }), fonts).system);
  ok('two ideas are refused', !validateSystem(sample({ pieces: [{ file: IDEA_FILE, role: 'idea' }, { file: 'other.tsx', role: 'idea' }] }), fonts).system);
  ok('the idea piece has its name', !validateSystem(sample({ pieces: [{ file: 'mark.tsx', role: 'idea' }] }), fonts).system);
  ok('words that break the fingerprint are refused', !validateSystem(sample({ fingerprint: KNOWN['public-record'], look: { language: 'Everything is text-center.' } }), fonts).system);
  const fam = systemFamily(validateSystem(sample(), fonts).system!);
  ok('rules come from the fingerprint', fam.never.length === rulesFrom(KNOWN['front-desk']).never.length && fam.id === 'library-front-desk-test');
  ok('imports order pieces', importOrder({ 'a.tsx': "import { B } from '@/components/b';", 'b.tsx': 'export const B = 1;' }).join() === 'b.tsx,a.tsx');
  ok('an import cycle still ends', importOrder({ 'a.tsx': "@/components/b", 'b.tsx': "@/components/a" }).length === 2);
  const brief = siteBriefSchema.parse({ site: { name: 'Fairview Family Dental', slug: 'fairviewfamilydental', oneLiner: 'A family dental clinic in Leeds.', type: 'business' }, context: { industry: 'family dental clinic' }, content: { people: [{ name: 'Anna Lopez' }], places: [{ name: 'Headingley', address: '12 Otley Road' }] }, contact: { email: 'hi@fairview-dental.co.uk', phone: '0113 496 0000', socials: [{ network: 'instagram', url: 'https://instagram.com/fairview' }] } });
  const terms = leakTerms(brief, 'fairviewfamilydental');
  ok('the client name leaks', findLeaks({ 'a.tsx': 'export function FairviewHorizon() {}' }, terms).length > 0);
  ok('a file name leaks', findLeaks({ 'fairview-window.tsx': 'export const A = 1;' }, terms).length > 0);
  ok('industry words are not leaks', findLeaks({ language: 'A calm family dental clinic.' }, terms).length === 0);
  ok('a person leaks', findLeaks({ language: 'Anna greets you.' }, terms).length > 0);
  ok('a phone number leaks', findLeaks({ language: 'Call 0113 496 0000' }, terms).length > 0);
  ok('an upload reference leaks', findLeaks({ 'a.tsx': 'src="asset:photo1"' }, terms).length > 0);
  ok('path data is not a phone number', findLeaks({ 'piece a.tsx': '<path d="M1 9 H38 M66 35 H100 L116 35 L132 9" />' }, terms).length === 0);
  ok('an svg namespace is not a web address', findLeaks({ 'piece a.tsx': '<svg xmlns="http://www.w3.org/2000/svg" />' }, terms).length === 0);
  ok('a number written in prose still leaks', findLeaks({ language: 'Ring 020 7946 0958 today' }, terms).length > 0);
  ok('plain design words are clean', findLeaks({ language: 'Hairlines, flush-left headings, a window drawn in code.' }, terms).length === 0);
  const cands: Candidate[] = Array.from({ length: 30 }, (_, i) => ({ id: `s${i}`, kind: 'stored', name: `Seed ${i}`, idea: 'x', suits: i === 29 ? 'dental clinics' : 'cars', avoid: '', status: 'seed', fingerprint: KNOWN['front-desk'], text: i === 29 ? 'dental clinic' : 'cars' }));
  const withBuilt = [...cands, ...candidates().all.filter((c) => c.kind === 'builtin')];
  const list = shortlist(withBuilt, brief);
  ok('the shortlist has twelve', list.length === 12);
  ok('proven entries are reserved', list.filter((c) => c.status === 'proven').length >= 6);
  ok('a keyword match makes it', list.some((c) => c.id === 's29'));
  console.log(failed.length ? `${failed.length} failed: ${failed.join('; ')}` : 'all passed');
  process.exit(failed.length ? 1 : 0);
}
