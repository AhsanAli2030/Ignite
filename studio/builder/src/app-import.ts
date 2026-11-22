/**
 * Brand design documents into the app design library, once: each markdown description of a well-known product's design becomes a
 * `seed` look. The brand is out by construction, as in the website import (site/library-import.ts): the model reads the structural
 * sections only and never a colour or typeface, the stored palette and fonts are a neutral placeholder that every reuse remakes
 * anyway, and code refuses brand terms and hex values. Safe to rerun: what is already imported is skipped.
 *
 *   bun studio/builder/src/app-import.ts --from <design-systems dir> [--limit n] [--only a,b] [--max-cost usd] [--at-once n]
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { ViewNodeSchema } from '../../../tools/modctl/src/app/schema.ts';
import { abort, costStopped, def, reply, run, setMaxCost, zodWhy, type Agent } from './agent.ts';
import { effort, model } from './models.ts';
import { ArtSchema, KEPT, loadLooks, validateLook, writeLook, type StoredLook } from './app-library.ts';
import { authProblem } from './auth.ts';
import { AXES, DRAW_ORDER, optionOf, type Axis, type SeedIds } from './design-seed.ts';
import { lookIssues } from './distinct.ts';
import { log } from './events.ts';
import { supportedFonts } from './fonts.ts';
import { designPack } from './pack.ts';
import { ROOT, dataBlock } from './site/common.ts';
import { brandOrigin, flat, makeId } from './site/library.ts';

/** A look must differ from every other on this many structure axes, or the library fills with one idea. */
const MIN_NEW = 3;
const HEX = /#[0-9a-fA-F]{3,8}\b/;
const RAW_COLOUR = /\b(?:bg|text|border|from|to|via|ring|fill|stroke|divide|outline|decoration|caret|shadow)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}/;

/** Placeholders: a reuse remakes the colours and the type for each business, so nothing of the brand's is ever stored. */
const LIGHT = { background: '#F7F7F5', foreground: '#1C1C1E', card: '#FFFFFF', muted: '#ECECE8', mutedForeground: '#5C5C60', primary: '#2F3A45', primaryForeground: '#FFFFFF', accent: '#4A5866', border: '#DADAD4' };
const DARK = { background: '#17181A', foreground: '#EFEFEC', card: '#212225', muted: '#2C2D31', mutedForeground: '#B2B2AE', primary: '#C9D1D9', primaryForeground: '#17181A', accent: '#A9B4BF', border: '#3A3B40' };
const TYPOGRAPHY = { heading: 'inter', body: 'inter' };

type Entry = { id: string; name: string; file: string; description: string; tags: string[]; archetypes: string[] };
const prompt = () => readFileSync(path.join(ROOT, 'studio/builder/prompt/app-look-import.md'), 'utf8').replace(/^<!--.*?-->\n/, '');
const axesText = () => DRAW_ORDER.map((a) => `### ${a}\n${AXES[a].map((o) => `- \`${o.id}\`: ${o.text}${o.props ? ` (accountMenu preset: ${JSON.stringify(o.props)})` : ''}`).join('\n')}`).join('\n\n');

/** The parts of a brand document about structure: not its colours or typefaces. */
function structural(md: string): string {
  const parts = md.split(/\n(?=## )/);
  const want = /visual theme|component|layout|depth|do'?s|responsive/i;
  return parts.filter((p) => want.test(p.split('\n')[0] ?? '')).join('\n\n').replace(new RegExp(HEX.source, 'g'), '').slice(0, 11_000);
}
const brandTerms = (e: Entry) => [...new Set([e.name, e.id, ...e.name.split(/\s+/).filter((w) => w.length >= 4)].map((t) => flat(t).trim()))];
const differing = (a: SeedIds, b: Record<string, string>) => KEPT.filter((k) => a[k] !== b[k]).length;

const OBJECT = z.record(z.string(), z.unknown());
const shape = {
  name: z.string().min(2).max(40), idea: z.string().min(10), summary: z.string().min(10), suits: z.string().min(3), avoid: z.string(), mood: z.string(),
  surface: z.enum(['light', 'dark', 'mixed']), aliases: z.array(z.string()).max(12), seedIds: z.record(z.string(), z.string()), design: OBJECT, art: OBJECT,
};
type Said = { [K in keyof typeof shape]: z.infer<(typeof shape)[K]> };

async function importOne(entry: Entry, dir: string, library: StoredLook[], fonts: Set<string>): Promise<{ saved: boolean; why?: string; id?: string }> {
  const file = path.join(dir, entry.file);
  if (!existsSync(file)) return { saved: false, why: 'no document' };
  const origin = brandOrigin(entry.id);
  const terms = brandTerms(entry);
  let result: StoredLook | null = null;

  const submit = def(tool('import_look', 'The look, written for any business of this kind, with the brand taken out.', shape, async (said: Said) => {
    const problems: string[] = [];
    const seedIds = Object.fromEntries(DRAW_ORDER.flatMap((a) => (said.seedIds[a] ? [[a, said.seedIds[a]]] : []))) as SeedIds;
    const unknown = DRAW_ORDER.filter((a: Axis) => !optionOf(a, seedIds[a]));
    if (unknown.length) problems.push(`seedIds: an exact option id is needed for ${unknown.join(', ')}`);
    const art = ArtSchema.safeParse(said.art);
    if (!art.success) problems.push(`art: ${zodWhy(art.error)}`);
    else for (const s of art.data.signature) {
      const d = ViewNodeSchema.safeParse(s.drawing);
      if (!d.success) problems.push(`art.signature "${s.name}": ${zodWhy(d.error)}`);
      else if ((s.drawing as { el?: unknown }).el !== 'drawing') problems.push(`art.signature "${s.name}": the drawing is a { "el": "drawing", "viewBox": …, "shapes": […] } node`);
    }
    const text = JSON.stringify(said);
    if (HEX.test(text)) problems.push('no hex colours anywhere: say what each colour does, by the app\'s colour names');
    const raw = RAW_COLOUR.exec(JSON.stringify([said.design.styles ?? {}, said.design.elements ?? {}]));
    if (raw) problems.push(`"${raw[0]}" is a fixed colour: use the app's own colour names`);
    const plainText = flat(text);
    for (const w of terms) if (plainText.includes(` ${w} `)) problems.push(`"${w}" names the brand: take it out everywhere, style names included`);
    const { colors: _c, typography: _t, ...design } = said.design;
    const surfaceDark = said.surface === 'dark';
    const look = {
      v: 1 as const, id: makeId(said.name, origin), status: 'seed' as const, origin, createdAt: new Date().toISOString().slice(0, 10),
      card: { name: said.name, summary: said.summary, suits: said.suits, avoid: said.avoid, mood: said.mood, surface: said.surface, aliases: said.aliases },
      seedIds: seedIds as Record<string, string>,
      theme: { preset: 'default', font: 'inter', mode: surfaceDark ? 'dark' : 'light', radius: 'md' },
      design: { ...design, colors: { ...LIGHT, dark: DARK }, typography: TYPOGRAPHY },
      art: art.success ? art.data : said.art,
    };
    if (!problems.length) {
      const v = validateLook(look, fonts);
      if (!v.look) problems.push(...v.problems);
      else {
        // the rules on the presets a new look is held to; the rest (palette, fonts) are about what a reuse remakes
        problems.push(...lookIssues(ROOT, '(import)', { theme: look.theme, design: look.design }, { ids: seedIds, person: { colours: true, fonts: true } }).filter((i) => ['L7', 'L8', 'L9'].includes(i.rule)).map((i) => `${i.rule}: ${i.text}`));
        const near = library.find((l) => differing(seedIds, l.seedIds) < MIN_NEW);
        if (near) problems.push(`seedIds: it differs from "${near.card.name}" on only ${differing(seedIds, near.seedIds)} of ${KEPT.length} structure axes. Look again at what makes this design itself, and let at least ${MIN_NEW} of them show it`);
        if (!problems.length) result = v.look;
      }
    }
    return problems.length ? reply(`Not saved:\n${problems.slice(0, 8).map((p) => `- ${p}`).join('\n')}\nFix exactly these, then call import_look again.`, true) : reply('ok — finished; stop here.');
  }));

  const agent: Agent = { name: 'look importer', model: model('PLAN'), effort: effort('SMALL'), maxTurns: 10, system: `${prompt().replace('{{AXES}}', axesText())}\n\n---\n\n${designPack(ROOT)}`, tools: [submit] };
  const body = `${entry.description}\nTags: ${entry.tags.join(', ')}\nFits: ${entry.archetypes.join(', ')}\n\n${structural(readFileSync(file, 'utf8'))}`;
  try {
    await run(agent, `${dataBlock('description', body)}\n\nWrite this as a look for business apps: call import_look.`, `import-look-${entry.id}`);
    if (!result) await run(agent, 'You stopped before import_look succeeded. Call it now, fixing what was refused.', `import-look-${entry.id}-2`);
  } catch (e) {
    if (abort.signal.aborted) throw e;
    log(`import ${entry.id}: ${(e as Error).message}`);
  }
  if (!result) return { saved: false, why: 'could not be made clean' };
  const saved = result as StoredLook;
  writeLook(saved);
  library.push(saved);
  return { saved: true, id: saved.id };
}

if (import.meta.main) {
  const arg = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i > -1 ? process.argv[i + 1] : undefined; };
  const from = arg('from');
  if (!from) throw new Error('--from <the design-systems folder with index.json>');
  const problem = authProblem();
  if (problem) throw new Error(problem);
  setMaxCost(Number(arg('max-cost') ?? 30));
  const dir = path.resolve(ROOT, from);
  const only = arg('only')?.split(',');
  const library: StoredLook[] = loadLooks().looks;
  const done = new Set(library.map((l) => l.origin));
  const all = (JSON.parse(readFileSync(path.join(dir, 'index.json'), 'utf8')) as { designs: Entry[] }).designs;
  const todo = all.filter((e) => !done.has(brandOrigin(e.id)) && (!only || only.includes(e.id))).slice(0, Number(arg('limit') ?? 1000));
  const fonts = new Set(supportedFonts(ROOT));
  const queue = [...todo];
  let saved = 0;
  const why = new Map<string, number>();
  await Promise.all(Array.from({ length: Number(arg('at-once') ?? 3) }, async () => {
    for (let e = queue.shift(); e && !costStopped(); e = queue.shift()) {
      const r = await importOne(e, dir, library, fonts);
      if (r.saved) saved++;
      else why.set(r.why ?? '?', (why.get(r.why ?? '?') ?? 0) + 1);
      console.error(`LOOK ${e.id.padEnd(14)} ${r.saved ? `saved ${r.id}` : `— ${r.why}`}`);
    }
  }));
  console.error(`LOOK ${saved} saved of ${todo.length} tried (${all.length} in the index, ${all.length - todo.length} already here). Not saved: ${[...why].map(([k, n]) => `${n} ${k}`).join('; ') || 'none'}.`);
  process.exit(0);
}
