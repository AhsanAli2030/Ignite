/**
 * Brand design documents into library designs, once: each markdown description of a well-known site's design becomes a
 * `seed` entry, with the brand taken out by construction (the model writes a structural family from the description and
 * never sees a colour; code refuses brand terms and hex values). Seeds are rated one point stricter when matching and
 * become `proven` the first time a site built from one passes. Safe to rerun: what is already imported is skipped.
 *
 *   bun studio/builder/src/site/library-cli.ts import-brands --from <design-systems dir> [--limit n]
 */
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { abort, def, reply, run, type Agent } from '../agent.ts';
import { effort, model } from '../models.ts';
import { log } from '../events.ts';
import { supportedFonts } from '../fonts.ts';
import { AXES, axesText, isFingerprint, type Fingerprint } from './axes.ts';
import { KIT_DIR, ROOT, dataBlock, prompt } from './common.ts';
import { PHOTOS } from './invent.ts';
import { brandOrigin, candidates, distanceTo, findLeaks, makeId, validateSystem, writeSystem, type StoredSystem } from './library.ts';
import { MOTION_EFFECTS } from 'studio-shared';

/** A seed this close to a design already in the library adds nothing. */
const MIN_NEW = 2;
const HEX = /#[0-9a-fA-F]{3,8}\b/;

type Entry = { id: string; name: string; file: string; description: string; tags: string[]; archetypes: string[]; enrichment?: { suitableFor?: string[]; avoidFor?: string[]; mood?: string; primarySurface?: string; contentDensity?: string } };

const lines = z.array(z.string().min(5)).min(1);
const shape = {
  name: z.string().min(2).max(40), idea: z.string().min(10), summary: z.string().min(10),
  fingerprint: z.record(z.string(), z.string()),
  structure: lines.max(8), headings: z.string().min(10), lists: z.string().min(10), pictures: z.string().min(10),
  tones: z.array(z.enum(['canvas', 'surface', 'ink', 'accent'])).min(1), toneRule: z.string().min(5),
  scales: z.array(z.enum(['calm', 'editorial', 'display'])).min(1), radius: z.tuple([z.number().min(0).max(28), z.number().min(0).max(28)]),
  buttons: z.array(z.enum(['square', 'rounded', 'pill'])).min(1), buttonRule: z.string().min(5),
  moves: z.array(z.string()).min(1).max(8), fonts: z.array(z.tuple([z.string(), z.string()])).min(1).max(3), colour: z.string().min(10),
  opening: z.string().min(10), innerOpening: z.string().min(10), closing: z.string().min(10), header: z.string().min(10), footer: z.string().min(10), rhythm: z.string().min(5),
  pageShape: z.string().min(10), example: z.string().min(20), language: z.string().min(40),
};
type Said = { [K in keyof typeof shape]: z.infer<(typeof shape)[K]> };

/** The structural sections of a brand document: not its colours or typefaces, which are the brand's own. */
function structural(md: string): string {
  const parts = md.split(/\n(?=## )/);
  const want = /visual theme|component|layout|depth|do'?s|responsive/i;
  return parts.filter((p) => want.test(p.split('\n')[0] ?? '')).join('\n\n').replace(HEX, '').slice(0, 11_000);
}

/** What would identify the brand in what the model wrote. */
const brandTerms = (e: Entry): string[] => [...new Set([e.name, e.id, ...e.name.split(/\s+/).filter((w) => w.length >= 4)].map((t) => t.toLowerCase()))];

export type Imported = { id: string; saved: boolean; why?: string };

export async function importBrand(entry: Entry, dir: string): Promise<Imported> {
  const file = path.join(dir, entry.file);
  if (!existsSync(file)) return { id: entry.id, saved: false, why: 'no document' };
  const origin = brandOrigin(entry.id);
  if (candidates().all.some((c) => c.system?.origin === origin)) return { id: entry.id, saved: false, why: 'already imported' };
  const terms = { phrases: brandTerms(entry).map((t) => ` ${t} `.trim()), digits: [] as string[] };
  const fonts = new Set(supportedFonts(ROOT));
  let result: StoredSystem | null = null;
  let why = '';

  const submit = def(tool('import_design', 'The design family, written for any organisation of this kind, with the brand taken out.', shape, async (said: Said) => {
    const problems: string[] = [];
    if (!isFingerprint(said.fingerprint)) problems.push(`the fingerprint needs one exact value on every axis: ${Object.keys(AXES).join(', ')}`);
    const all = { ...said, fingerprint: undefined };
    const text = JSON.stringify(all);
    if (HEX.test(text)) problems.push('no hex colours: say what each colour does, not what it is');
    problems.push(...findLeaks({ design: text }, terms).slice(0, 4));
    if (!said.language.trim().split(/(?<=[.!?])\s/)[0]?.includes('IdeaMark')) problems.push('the first sentence of the language mentions IdeaMark');
    if (/every page/i.test(said.language.trim().split(/(?<=[.!?])\s/)[0] ?? '')) problems.push('the first sentence doesn\'t place IdeaMark (not "at the head of every page"): each site decides where it appears');
    if (!problems.length && isFingerprint(said.fingerprint)) {
      const f = said.fingerprint as Fingerprint;
      const system = {
        v: 1 as const, id: makeId(said.name, origin), status: 'seed' as const, origin, createdAt: new Date().toISOString().slice(0, 10),
        card: {
          summary: said.summary, suits: (entry.enrichment?.suitableFor ?? entry.archetypes).join(', ') || entry.archetypes.join(', '), avoid: (entry.enrichment?.avoidFor ?? []).join(', '),
          mood: entry.enrichment?.mood ?? '', surface: (['light', 'dark', 'mixed'] as const).find((x) => x === entry.enrichment?.primarySurface) ?? 'light',
          density: (['sparse', 'moderate', 'dense'] as const).find((x) => x === entry.enrichment?.contentDensity) ?? 'moderate',
          aliases: [...entry.tags, ...entry.archetypes].filter((t) => !brandTerms(entry).some((b) => t.toLowerCase().includes(b))).slice(0, 12),
        },
        fingerprint: f,
        family: {
          name: said.name, idea: said.idea, photos: PHOTOS[f.pictures], paper: false, structure: said.structure, headings: said.headings, lists: said.lists, pictures: said.pictures,
          tones: said.tones, toneRule: said.toneRule, scales: said.scales, radius: said.radius, buttons: said.buttons, buttonRule: said.buttonRule,
          moves: said.moves, fonts: said.fonts, colours: [said.colour], heroes: [said.opening], innerOpenings: [said.innerOpening], closings: [said.closing], headers: [said.header], footers: [said.footer], rhythms: [said.rhythm],
          pageShape: said.pageShape, example: said.example,
        },
        look: { language: said.language },
        chrome: { header: said.header, footer: said.footer },
        pieces: [],
      };
      const valid = validateSystem(system, fonts);
      if (!valid.system) problems.push(...valid.problems);
      else if (distanceTo(f, candidates().all.map((c) => c.fingerprint)) < MIN_NEW) { why = 'a near-duplicate of a design already in the library'; result = null; return reply('ok — finished; stop here.'); }
      else result = valid.system;
    }
    return problems.length ? reply(`Not saved: ${problems.slice(0, 6).join('; ')}. Fix exactly these, then call import_design again.`, true) : reply('ok — finished; stop here.');
  }));

  const system = `${prompt('library-import.md').replace('{{AXES}}', axesText())}\n\n## Fonts\n${[...fonts].join(', ')}\n\n## Motion moves\n${MOTION_EFFECTS.join(', ')}\n\n# The kit your design is built on\n${readFileSync(path.join(KIT_DIR, 'KIT.md'), 'utf8')}`;
  const agent: Agent = { name: 'brand importer', model: model('PLAN'), effort: effort('SMALL'), maxTurns: 6, system, tools: [submit] };
  const text = `${dataBlock('description', `${entry.description}\nTags: ${entry.tags.join(', ')}\n\n${structural(readFileSync(file, 'utf8'))}`)}\n\nWrite this design as a family: call import_design.`;
  try {
    await run(agent, text, `import-${entry.id}`);
    if (!result && !why) await run(agent, 'You stopped before import_design succeeded. Call it now, fixing what was refused.', `import-${entry.id}-2`);
  } catch (e) {
    if (abort.signal.aborted) throw e;
    log(`import ${entry.id}: ${(e as Error).message}`);
  }
  if (!result) return { id: entry.id, saved: false, why: why || 'the importer could not make it clean' };
  writeSystem(result, {});
  return { id: entry.id, saved: true };
}

export function readBrandIndex(dir: string): Entry[] {
  const raw = JSON.parse(readFileSync(path.join(dir, 'index.json'), 'utf8')) as { designs?: Entry[] };
  return raw.designs ?? [];
}
