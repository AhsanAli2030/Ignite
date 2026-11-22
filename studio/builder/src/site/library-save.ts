/**
 * Saving a design to the library: after a site's Build passes with nothing left over, a librarian (the plan model) takes the
 * client out of the design, code applies and checks what it says, and the result is written to
 * studio/design-library/systems/<id>/. The librarian never decides what is true: it only removes, through exact text
 * swaps and file renames, and code refuses a result that still leaks a client term, still names an upload, doesn't
 * compile or sits too close to a design already in the library. It runs beside the page writers, so it never delays
 * "Ready", and nothing it does can fail a build.
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { stylesOf, type SiteAsset, type SiteBrief, type Style } from 'studio-shared';
import { abort, def, reply, run, type Agent } from '../agent.ts';
import { effort, model } from '../models.ts';
import { log } from '../events.ts';
import { supportedFonts } from '../fonts.ts';
import { checkFile, loadCheckContext } from './checker.ts';
import { KIT_DIR, ROOT, dataBlock, prompt, specDir } from './common.ts';
import { distanceTo, findLeaks, IDEA_FILE, IDEA_NAME, candidates, importOrder, leakTerms, loadLibrary, makeId, originOf, validateSystem, writeSystem, writeDir, type StoredSystem } from './library.ts';
import { LiveTypes } from './live-types.ts';
import { readFullDirection, type Direction } from './seed.ts';
import type { Fingerprint } from './axes.ts';

/** A card's styles: none left out, one as its name (as before), a Premium set as the list. */
const cardStyles = (styles: Style[]) => (styles.length === 0 ? {} : { experience: styles.length === 1 ? styles[0] : styles });

/** A new design must differ from every one in the library by more than this many axes. */
const MIN_NEW = 3;
/** The most the build waits for the librarian once the site is ready: it started with the writers, so it is nearly always done. */
export const WAIT_MS = 45_000;

export type Prepared = { system: StoredSystem; files: Record<string, string> };

/** Why this site's design won't be saved, or null. Checked before any money is spent and again at the end. */
export function whyNot(slug: string, brief: SiteBrief, direction: Direction | null): string | null {
  if (process.env.STUDIO_DESIGN_LIBRARY?.toLowerCase() === 'off') return 'the design library is off';
  if (brief.source) return 'a site made from an existing one never goes in the library';
  if (!direction?.invented || !direction.fingerprint) return 'it has no design of its own to save';
  if (direction.library) return 'it reuses a design that is already in the library';
  const { all } = candidates();
  if (all.some((c) => c.system?.origin === originOf(slug))) return 'this site is already in the library';
  if (distanceTo(direction.fingerprint, all.map((c) => c.fingerprint)) < MIN_NEW) return 'too close to a design already in the library';
  return null;
}

const kebab = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const shape = {
  name: z.string().min(2).max(40), idea: z.string().min(10), summary: z.string().min(10),
  suits: z.string().min(3), avoid: z.string(), mood: z.string(),
  surface: z.enum(['light', 'dark', 'mixed']), density: z.enum(['sparse', 'moderate', 'dense']),
  aliases: z.array(z.string()).max(12),
  colour: z.string().min(10), languageOpening: z.string().min(10),
  replacements: z.array(z.object({ from: z.string().min(2), to: z.string() })).max(100),
  renames: z.array(z.object({ from: kebab, to: kebab })).max(8),
  ideaPiece: z.object({ file: kebab, component: z.string().regex(/^[A-Z]\w*$/) }).nullable(),
};
type Said = { [K in keyof typeof shape]: z.infer<(typeof shape)[K]> };

const firstSentence = (t: string) => t.trim().split(/(?<=[.!?])\s/)[0] ?? '';

/** Every text of a design, by where it is, so a swap or a leak check reaches all of them. */
function textsOf(d: Direction, language: string, chrome: { header: string; footer: string }) {
  const f = d.invented!;
  const out: Record<string, string> = {};
  const add = (k: string, v: string | string[]) => { (Array.isArray(v) ? v : [v]).forEach((x, i) => { out[Array.isArray(v) ? `${k}.${i}` : k] = x; }); };
  add('structure', f.structure); add('headings', f.headings); add('lists', f.lists); add('pictures', f.pictures); add('toneRule', f.toneRule); add('buttonRule', f.buttonRule);
  add('heroes', f.heroes); add('innerOpenings', f.innerOpenings); add('closings', f.closings); add('headers', f.headers); add('footers', f.footers); add('rhythms', f.rhythms);
  add('pageShape', f.pageShape); add('example', f.example); add('language', language); add('chrome.header', chrome.header); add('chrome.footer', chrome.footer);
  return out;
}

/** Applies the librarian's swaps and renames. Returns what was done, or what is wrong. */
function apply(texts: Record<string, string>, pieces: Record<string, string>, said: Said): { texts: Record<string, string>; pieces: Record<string, string>; problems: string[] } {
  const problems: string[] = [];
  let t = { ...texts };
  let p = { ...pieces };
  for (const r of said.replacements) {
    const hit = [...Object.values(t), ...Object.values(p)].some((x) => x.includes(r.from));
    if (!hit) { problems.push(`"${r.from}" isn't in the design: swaps need the exact text`); continue; }
    t = Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v.split(r.from).join(r.to)]));
    p = Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v.split(r.from).join(r.to)]));
  }
  const rename = (from: string, to: string) => {
    if (!(`${from}.tsx` in p)) { problems.push(`there is no piece called ${from}`); return; }
    if (`${to}.tsx` in p && to !== from) { problems.push(`a piece called ${to} already exists`); return; }
    const swap = (s: string) => s.split(`@/components/${from}'`).join(`@/components/${to}'`).split(`@/components/${from}"`).join(`@/components/${to}"`);
    p = Object.fromEntries(Object.entries(p).map(([k, v]) => [k === `${from}.tsx` ? `${to}.tsx` : k, swap(v)]));
    t = Object.fromEntries(Object.entries(t).map(([k, v]) => [k, swap(v)]));
  };
  for (const r of said.renames) rename(r.from, r.to);
  if (said.ideaPiece) {
    const { file, component } = said.ideaPiece;
    const now = said.renames.find((r) => r.from === file)?.to ?? file;
    if (!(`${now}.tsx` in p)) problems.push(`the idea piece "${file}" isn't a piece of this design`);
    else {
      rename(now, IDEA_FILE.replace(/\.tsx$/, ''));
      const name = said.replacements.find((r) => r.from === component)?.to ?? component;
      const id = new RegExp(`\\b${name}\\b`, 'g');
      p = Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v.replace(id, IDEA_NAME)]));
      t = Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v.replace(id, IDEA_NAME)]));
    }
  }
  return { texts: t, pieces: p, problems };
}

/**
 * Takes the client out of a finished site's design. Never throws except for a stopped run: null when there is nothing
 * to save or the librarian couldn't make it clean (logged).
 */
export async function prepare(slug: string, brief: SiteBrief, assets: SiteAsset[]): Promise<Prepared | null> {
  const direction = readFullDirection(slug);
  const reason = whyNot(slug, brief, direction);
  if (reason) { log(`design library: not saved: ${reason}`); return null; }
  const look = readJson<{ language: string }>(path.join(specDir(slug), 'look.json'));
  const plan = readJson<{ chrome: { header: string; footer: string } }>(path.join(specDir(slug), 'plan.json'));
  const dir = path.join(specDir(slug), 'pieces');
  const pieces: Record<string, string> = {};
  if (existsSync(dir)) for (const f of readdirSync(dir)) if (f.endsWith('.tsx')) pieces[f] = readFileSync(path.join(dir, f), 'utf8');
  if (!look?.language || !plan || Object.keys(pieces).length < 2 || !plan.chrome.header) { log('design library: not saved: the site has no complete look'); return null; }

  const terms = leakTerms(brief, slug);
  const original = textsOf(direction!, look.language, plan.chrome);
  let result: Prepared | null = null;
  let compiler: LiveTypes | null = null;
  // a shared design can't use anyone's uploads: no asset keys exist for it
  const checkCtx = await loadCheckContext([], { styles: stylesOf(brief) });

  const submit = def(tool('generalise', 'The design with the client taken out: its name and card, the swaps, the renames and which piece is the idea.', shape, async (said: Said) => {
    const done = apply(original, pieces, said);
    const problems = [...done.problems];
    const f = direction!.invented!;
    if (!problems.length) {
      const rest = done.texts.language.trim().split(/(?<=[.!?])\s/).slice(1).join(' ');
      const language = `${said.languageOpening.trim()}${rest ? ` ${rest}` : ''}`;
      const texts: Record<string, string> = { ...done.texts, language, idea: said.idea, colour: said.colour, name: said.name, summary: said.summary, suits: said.suits, avoid: said.avoid, aliases: said.aliases.join(' ') };
      const pick = (k: string, n: number) => Array.from({ length: n }, (_, i) => done.texts[`${k}.${i}`]);
      const files = Object.fromEntries(Object.entries(done.pieces));
      for (const [file, code] of Object.entries(files)) texts[`piece ${file}`] = code;
      problems.push(...findLeaks(texts, terms).slice(0, 8));
      if (!problems.length) {
        compiler ??= new LiveTypes(KIT_DIR);
        for (const file of importOrder(files)) {
          const rel = `src/components/${file}`;
          const r = checkFile(rel, files[file], checkCtx);
          const errors = r.ok ? compiler.check(rel, r.code) : r.reasons;
          if (errors.length) problems.push(`${file}: ${errors.slice(0, 2).join('; ')}`);
        }
      }
      if (!problems.length) {
        const system = {
          v: 1 as const, id: makeId(said.name, originOf(slug)), status: 'proven' as const, origin: originOf(slug), createdAt: new Date().toISOString().slice(0, 10),
          card: { summary: said.summary, suits: said.suits, avoid: said.avoid, mood: said.mood, surface: said.surface, density: said.density, aliases: said.aliases, ...cardStyles(stylesOf(brief)) },
          fingerprint: direction!.fingerprint as Fingerprint,
          family: {
            name: said.name, idea: said.idea, photos: f.photos, paper: f.paper,
            structure: pick('structure', f.structure.length), headings: done.texts.headings, lists: done.texts.lists, pictures: done.texts.pictures,
            tones: f.tones, toneRule: done.texts.toneRule, scales: f.scales, radius: f.radius, buttons: f.buttons, buttonRule: done.texts.buttonRule,
            moves: f.moves, fonts: f.fonts, colours: [said.colour],
            heroes: pick('heroes', f.heroes.length), innerOpenings: pick('innerOpenings', f.innerOpenings.length), closings: pick('closings', f.closings.length),
            headers: pick('headers', f.headers.length), footers: pick('footers', f.footers.length), rhythms: pick('rhythms', f.rhythms.length),
            pageShape: done.texts.pageShape, example: done.texts.example,
          },
          look: { language },
          chrome: { header: done.texts['chrome.header'], footer: done.texts['chrome.footer'] },
          pieces: Object.keys(files).map((file) => ({ file, role: file === IDEA_FILE ? ('idea' as const) : ('device' as const) })),
        };
        const valid = validateSystem(system, new Set(supportedFonts(ROOT)));
        if (!valid.system) problems.push(...valid.problems);
        else {
          if (distanceTo(system.fingerprint, candidates().all.map((c) => c.fingerprint)) < MIN_NEW) problems.push('too close to a design already in the library');
          else result = { system: valid.system, files };
        }
      }
    }
    return problems.length ? reply(`Not saved: ${problems.slice(0, 8).join('; ')}. Fix exactly these, then call generalise again.`, true) : reply('ok — finished; stop here.');
  }));

  const agent: Agent = { name: 'librarian', model: model('PLAN'), effort: effort('SMALL'), maxTurns: 6, system: prompt('library-generalise.md'), tools: [submit] };
  const f = direction!.invented!;
  const design = JSON.stringify({ name: f.name, idea: f.idea, texts: original, pieces }, null, 1).replaceAll('</design>', '‹/design>');
  const text = `<design>\n${design}\n</design>\n\n${dataBlock('client_terms', [...terms.phrases, ...terms.digits].join('\n'))}\n\nTake the client out: call generalise.`;
  try {
    await run(agent, text, 'librarian');
    if (!result) await run(agent, 'You stopped before generalise succeeded. Call it now, fixing what was refused.', 'librarian-2');
  } catch (e) {
    if (abort.signal.aborted) throw e;
    log(`design library: the librarian stopped: ${(e as Error).message}`);
  }
  return result;
}

const readJson = <T>(file: string): T | null => { try { return JSON.parse(readFileSync(file, 'utf8')) as T; } catch { return null; } };

/** Writes what `prepare` made, if nothing changed in the meantime. Returns what happened, for the log. */
export function commit(slug: string, brief: SiteBrief, prepared: Prepared | null): string {
  if (!prepared) return 'nothing to save';
  const reason = whyNot(slug, brief, readFullDirection(slug));
  if (reason) return `not saved: ${reason}`;
  writeSystem(prepared.system, prepared.files);
  return `saved ${prepared.system.id} to ${path.relative(ROOT, path.join(writeDir(), prepared.system.id))}`;
}

/** A passed build of a site that reused a `seed` design shows it works: it becomes `proven`. */
export function promote(slug: string): string | null {
  const used = readFullDirection(slug)?.library;
  if (!used || used.status !== 'seed') return null;
  const found = loadLibrary().systems.find((s) => s.id === used.id);
  if (!found || found.status === 'proven') return null;
  const { dir: _dir, files, ...stored } = found;
  writeSystem({ ...stored, status: 'proven' }, files);
  return `${used.id} is now proven`;
}
