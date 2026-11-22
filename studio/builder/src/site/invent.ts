/**
 * Invents the design family of one website, before anything else in its Plan: new for this organisation, and checked in
 * code against every earlier site on this machine. A family too close comes back to the inventor; after a few tries the
 * furthest attempt stands. If the inventor fails altogether the caller falls back to a fixed family.
 */
import { tool } from '@anthropic-ai/claude-agent-sdk';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { MOTION_EFFECTS, hasStyle, stylesOf, type SiteAsset, type SiteBrief } from 'studio-shared';
import { def, reply, run, type Agent } from '../agent.ts';
import { log } from '../events.ts';
import { supportedFonts } from '../fonts.ts';
import { effort, model } from '../models.ts';
import { KIT_DIR, ROOT, kitDoc, prompt, stylePrompt } from './common.ts';
import { AXES, MIN_DIFFERENT, axesText, closest, fingerprintText, isFingerprint, rulesFrom, tooClose, type Fingerprint } from './axes.ts';
import { FAMILIES, type Family } from './families.ts';
import type { Direction } from './seed.ts';
import { fingerprintOf, history, recentLooks } from './seed.ts';
import { NOT_TECHNICAL, isTechnical } from './industry.ts';

/** Refused for being too close this many times, the furthest attempt stands: a site always gets made. */
const TRIES = 3;
const TONES = ['canvas', 'surface', 'ink', 'accent'] as const;

const shape = {
  name: z.string().min(2), idea: z.string().min(10), fingerprint: z.record(z.string(), z.string()),
  structure: z.array(z.string()).min(3).max(8), headings: z.string().min(10), lists: z.string().min(10), pictures: z.string().min(10),
  tones: z.array(z.enum(TONES)).min(1), toneRule: z.string().min(5),
  scales: z.array(z.enum(['calm', 'editorial', 'display'])).min(1), radius: z.tuple([z.number().min(0).max(28), z.number().min(0).max(28)]), buttons: z.array(z.enum(['square', 'rounded', 'pill'])).min(1), buttonRule: z.string().min(5),
  moves: z.array(z.string()).min(1).max(8), fonts: z.array(z.tuple([z.string(), z.string()])).min(1).max(4), colour: z.string().min(10),
  opening: z.string().min(10), innerOpening: z.string().min(10), closing: z.string().min(10), header: z.string().min(10), footer: z.string().min(10), rhythm: z.string().min(5), pageShape: z.string().min(10), example: z.string().min(20),
};
type Raw = { [K in keyof typeof shape]: z.infer<(typeof shape)[K]> };

export const PHOTOS: Record<Fingerprint['pictures'], Family['photos']> = { 'full-bleed': 'lead', 'framed-shapes': 'support', tiled: 'support', 'small-inset': 'support', 'drawn-only': 'none', 'type-only': 'none' };

function toFamily(slug: string, r: Raw, f: Fingerprint): Family {
  const { never, must } = rulesFrom(f);
  return {
    id: `invented-${slug}`, name: r.name, idea: r.idea, suits: '', photos: PHOTOS[f.pictures], paper: false, structure: r.structure, headings: r.headings, lists: r.lists, pictures: r.pictures,
    tones: r.tones, toneRule: r.toneRule, scales: r.scales, radius: r.radius, buttons: r.buttons, buttonRule: r.buttonRule, moves: r.moves, fonts: r.fonts, colours: [r.colour], heroes: [r.opening], innerOpenings: [r.innerOpening], closings: [r.closing], headers: [r.header], footers: [r.footer], rhythms: [r.rhythm], pageShape: r.pageShape, example: r.example, never, must,
  };
}

/** What's wrong with it besides being too close. */
function wordProblems(r: Raw, f: Fingerprint): string[] {
  const out: string[] = [];
  const fonts = new Set(supportedFonts(ROOT));
  for (const [h, b] of r.fonts) for (const k of [h, b]) if (!fonts.has(k)) out.push(`there is no font "${k}"`);
  const moves = r.moves.filter((m) => !(MOTION_EFFECTS as readonly string[]).includes(m));
  if (moves.length) out.push(`no such motion moves: ${moves.join(', ')}`);
  if (r.radius[0] > r.radius[1]) out.push('radius is [min, max]');
  const said = [...r.structure, r.headings, r.lists, r.pictures, r.buttonRule, r.opening, r.innerOpening, r.closing, r.header, r.rhythm, r.example].join(' ');
  for (const n of rulesFrom(f).never) if (!n.files && new RegExp(n.regex).test(said)) out.push(`your own words break a rule of your fingerprint: ${n.why}`);
  return out;
}

/** Two fixed families as examples of the standard: another pair each time, so it doesn't lean on one. */
function examples(seen: number): string {
  const pick = [FAMILIES[seen % FAMILIES.length], FAMILIES[(seen + 3) % FAMILIES.length]];
  return pick.map((x) => JSON.stringify({ name: x.name, idea: x.idea, structure: x.structure, headings: x.headings, lists: x.lists, pictures: x.pictures, toneRule: x.toneRule, buttonRule: x.buttonRule, opening: x.heroes[0], innerOpening: x.innerOpenings[0], closing: x.closings[0], header: x.headers[0], footer: x.footers[0], rhythm: x.rhythms[0], pageShape: x.pageShape, example: x.example })).join('\n\n');
}

export type Invented = { family: Family; fingerprint: Fingerprint; tries: number; distance: number };

export async function inventFamily(slug: string, brief: SiteBrief, assets: SiteAsset[], old?: Direction | null): Promise<Invented | null> {
  const past = [...(old ? [old] : []), ...history(slug)];
  const prints = past.map(fingerprintOf);
  const person = brief.design.fromPerson;
  // a redesign of an existing site keeps its real photographs, so a family that has none can't be it
  const photos = assets.filter((a) => a.kind === 'photo').length;
  const hasOwnPhotos = !!brief.source?.exploredAt && photos >= 3;
  const fontLine = supportedFonts(ROOT).join(', ');
  let accepted: Invented | null = null;
  let best: { raw: Raw; f: Fingerprint; distance: number } | null = null;
  let tries = 0;

  const accept = (raw: Raw, f: Fingerprint) => { accepted = { family: toFamily(slug, raw, f), fingerprint: f, tries, distance: closest(f, prints) }; return reply('ok — finished; stop here.'); };
  const set = def(tool('set_family', 'The design family of this site.', shape, async (raw) => {
    const f = raw.fingerprint;
    if (!isFingerprint(f)) return reply(`The fingerprint needs one exact value on every axis: ${Object.keys(AXES).join(', ')}.`, true);
    if (hasOwnPhotos && (f.pictures === 'drawn-only' || f.pictures === 'type-only')) return reply(`This organisation has ${photos} real photographs from its own site, and they stay: pictures can't be ${f.pictures}.`, true);
    if (hasStyle(brief, 'cinematic') && (f.pictures === 'drawn-only' || f.pictures === 'type-only')) return reply(`This site uses film: it is made of moving pictures, so pictures can't be ${f.pictures}.`, true);
    if (hasStyle(brief, 'depth') && (f.pictures === 'drawn-only' || f.pictures === 'type-only')) return reply(`This site uses depth: its scenes are pictures set in depth, so pictures can't be ${f.pictures}.`, true);
    const words = [...wordProblems(raw as Raw, f), ...(raw.moves.includes('shader') && !isTechnical(brief) ? [NOT_TECHNICAL] : [])];
    if (words.length) return reply(`Not saved. ${words.slice(0, 6).join('; ')}`, true);
    tries++;
    const near = tooClose(f, prints, person);
    if (!near.length) return accept(raw as Raw, f);
    const distance = closest(f, prints);
    if (!best || distance > best.distance) best = { raw: raw as Raw, f, distance };
    if (tries >= TRIES) {
      log(`family: kept the furthest of ${tries} attempts, ${best.distance} axes from the closest site`);
      return accept(best.raw, best.f);
    }
    return reply(`Too close to what this studio has already made: ${near.join('; ')}. Change the fingerprint, and rewrite whatever depends on it.`, true);
  }));

  const technical = isTechnical(brief);
  const effects = process.env.STUDIO_KIT_BLOCKS === 'on' ? `\n\nA few more moves exist, for a family whose idea truly calls for one, never as decoration: highlight (words marked with a highlighter), word-rotate (one word in a sentence that changes), stack-cards (cards pinning over each other on scrolling), text-path (a phrase running along a curve), pattern (a quiet field of dots, a grid or lines), globe (a turning globe, for an organisation really working across places), rolling-number (digits rolling into place)${technical ? ', shader (a field drawn in code behind one section: dots, contour lines, ridgelines, a halftone print or soft grain; this organisation has a technical subject, so it can, and once on a page at most)' : ''}. At most two of them.` : '';
  const system = `${prompt('plan-family-invent.md').replace('{{AXES}}', axesText())}${effects}\n\n## Fonts\n${fontLine}\n\n# Two families as examples of the standard expected. Don't copy them\n${examples(past.length)}\n\n# The kit\n${kitDoc(brief)}${stylesOf(brief).length ? `\n\n${stylePrompt('plan-family', brief)}` : ''}`;
  const agent: Agent = { name: 'family inventor', model: model('PLAN'), effort: effort('GENERATE'), maxTurns: TRIES + 4, system, tools: [set] };
  const unique = [...new Map(prints.map((p) => [fingerprintText(p), p])).keys()];
  const used = [...new Set(past.slice(0, 8).flatMap((d) => (d.ids?.font ? [d.ids.font] : [])))];
  const accents = recentLooks(slug).slice(0, 4).map((r) => r.look.palette.light.accent);
  const { site, voice, design, motion, pages } = brief;
  const who = { name: site.name, what: site.oneLiner, type: site.type, audience: site.audience, mainAction: site.primaryAction, voice, ...(brief.kit.why ? { whatTheKitIsFor: brief.kit.why } : {}), ...(person ? { lookInThePersonsWords: design.direction } : {}), ...(design.avoid ? { looksToAvoid: design.avoid } : {}), ...(brief.source?.changes.length ? { whatThePersonAsked: brief.source.changes } : {}), imagery: design.imagery, motion: motion.level, pages: pages.map((p) => p.title), uploads: assets.map((a) => a.kind) };
  const text = [
    `<organisation>\n${JSON.stringify(who)}\n</organisation>`,
    `<already_made newest="first">\nDiffer from every one of these on at least ${MIN_DIFFERENT} axes.${person ? '' : ' Your alignment, pictures and opening also have to differ from the first two.'}\n${unique.slice(0, 40).map((l) => `- ${l}`).join('\n')}\n</already_made>`,
    used.length ? `Type pairings used lately, not to repeat: ${used.join('; ')}.` : '',
    accents.length ? `Accent colours used lately: ${accents.join(', ')}.` : '',
    'Invent this site\'s family: call set_family.',
  ].filter(Boolean).join('\n\n');
  try {
    await run(agent, text, 'family');
    if (!accepted) await run(agent, 'You stopped before set_family. Call it now.', 'family-2');
  } catch (e) {
    log(`family inventor: ${(e as Error).message}`);
  }
  if (!accepted && best) { const b = best as { raw: Raw; f: Fingerprint }; accept(b.raw, b.f); }
  return accepted;
}
