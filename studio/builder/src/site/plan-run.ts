/**
 * The website Plan (a SPEC job for a SITE project), where the design thinking happens. An inventor writes this site's own
 * design family, clear of every earlier site, and the direction comes from it. A content agent writes every
 * page with its words, looking at each photograph before using it. An art director decides the look and the design
 * language, and writes the signature pieces and the header and footer directions. A composer for each page decides every
 * section's layout and the kit pieces it is built with (its `kit`, from the kit's digest), starting as soon as that page's
 * words and the language exist. All of it overlaps and all of it streams to the Plan page; everything is checked the moment
 * it lands and written to site-specs/<slug>/. The Build then only has to implement it.
 *
 *   bun studio/builder/src/site/plan-run.ts --job <id> --slug <slug> --brief <file> --dir <jobDir>
 *        [--max-cost 8] [--mode look | --mode edit --prompt <file> [--target <file>] | --mode recompose]
 *   bun studio/builder/src/site/plan-run.ts --self-test | --show-prompts --slug <slug> [--out <dir>]
 *
 * cwd: the repo root. stdout: NDJSON JobEvents. Exit 0: the plan passes its checks. 2: it doesn't, after its fix
 * rounds, or a cost limit. 1: a crash or bad input.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import {
  CINEMATIC_EFFECTS, CINEMA_PINNED, cinemaLookSchema, DEPTH_PINNED, MEDIA_REF, MODEL_FINISHES, MODEL_KEY, MOTION_EFFECTS, PICTURE_KEY, depthWorldSchema, modelRefs, sceneRefs, SECTION_TONES, SITE_PATH, STYLES, VIDEO_KEY, isPremiumStyles, premiumLabel, siteLookKey, siteMapKey, shellFromBrief, stylesOf, styleOfEffect, blockCatalogText, blockProblems, cleanSay, contrastIssues, planBlockSchema, planPageSchema, planProblems, siteBriefSchema, siteFormSchema, siteLookSchema, sitePlanSchema, asksOfPage, untaggedAsks,
  type ListStyle, type PlanBlock, type PlanPage, type Style, type PlanSection, type SiteAsset, type SiteBrief, type SiteLook, type SiteModel, type SitePicture, type SitePlan, type SiteReference,
} from 'studio-shared';
import { CHART_ADAPTERS, chartProblem, type ChartRow } from '../../../sitekit/src/kit/charts/adapters.ts';
import { abort, costStopped, def, reply, run, setMaxCost, zodWhy, type Agent, type AnyTool } from '../agent.ts';
import { authProblem } from '../auth.ts';
import { canvasTemperature, hexLab } from '../design-seed.ts';
import { emit, log } from '../events.ts';
import { supportedFonts } from '../fonts.ts';
import { effort, model, modelProblem, type ModelRole } from '../models.ts';
import { partialJson } from '../partial-json.ts';
import { readTargetFile, targetBlock } from '../target-block.ts';
import { KIT_DIR, ROOT, arg, briefText, dataBlock, kitDoc, need, prompt, stylePrompt, readAssets, readBrief, readIngested, readLook, readPlan, readReference, realSpecDir, recipients, specDir, writeAtomic, writeLook, writePlan } from './common.ts';
import { blockAsComposition, blockSectionSource, chartFactProblems } from './block-source.ts';
import { checkFile, loadCheckContext, weekdayMismatches, type CheckCtx } from './checker.ts';
import { NOT_TECHNICAL, industryNotes, isTechnical, shaderProblems } from './industry.ts';
import { KIT_MAX, checkKit, kitDigest, type DigestFor } from './kit-digest.ts';
import { AXES } from './axes.ts';
import { askCatalog, askMoves, asksOn, checkAsks, composerAsksText, keepKnownTags, pageAsksText, settleAskPieces } from './asks.ts';
import { LiveTypes } from './live-types.ts';
import { FAMILIES, type Family } from './families.ts';
import { inventFamily } from './invent.ts';
import { IDEA_FILE, importOrder, type Candidate, type System } from './library.ts';
import { libraryOn, matchBar, matchDesign, reuseFamily } from './library-match.ts';
import { savedLooksOnly } from '../look-settings.ts';
import { canvasAsked, coloursAsked, cornersAsked, scaleAsked, chooseFamily, designRules, directionFromSite, directionText, drawDirection, familyForContent, familyOf, fingerprintOf, history, hueName, isCream, readFullDirection, recentLooks, recentOpenings, writeDirection, writeOpening, type Direction } from './seed.ts';
import { sectionFile } from './generate.ts';
import { checkOptions } from './style.ts';
import { dropModel, prepareModel, readModels, searchModels, type ModelCandidate } from './model-source.ts';
import { sketchfabOn } from './remote-models.ts';
import { clipSheet, dropVideo, ownClips, ownSheet, prepareReel, prepareVideo, readVideos, searchClips, videoSearchOn, videosDir, type Candidate as Clip } from './video-source.ts';
import { recentCinemaLooks } from './depth-worlds.ts';
import { dropPicture, preparePictureFor, readPictures, warmPictures } from './picture-source.ts';
import { recentDepthWorlds } from './depth-worlds.ts';
import { shapeText, structureFor, type Structure } from './structure.ts';
import { dealPages, recentHeadings, variety2 } from './page-variety.ts';
import { cardLookProblems, cardText, cardWorldProblems, drawCard, MARKS, neutralMark, readCard, saveCard, type VarietyCard } from './variety.ts';

const MAX_PIECES = 4;
const OBJECT = z.record(z.string(), z.unknown());
const FIX_ROUNDS = 2;
const PHOTOS_AT_ONCE = 12;

/** Ready-made sections are for sites made from an interview, while they prove themselves (docs: 2026-11-06-studio-kit-blocks-design.md). */
const blocksOn = (brief: SiteBrief) => process.env.STUDIO_KIT_BLOCKS === 'on' && !brief.source;

/* ---------- checks ---------- */

const known = new Map<string, Promise<boolean>>();
/** False only when Unsplash says the photo doesn't exist: a network problem never refuses a plan. */
function photoExists(id: string): Promise<boolean> {
  let hit = known.get(id);
  if (!hit) {
    hit = fetch(`https://images.unsplash.com/photo-${id}?w=16&q=1`, { method: 'HEAD', signal: AbortSignal.timeout(6000) }).then((r) => r.status !== 404, () => true);
    known.set(id, hit);
  }
  return hit;
}

/** `real`: a page of a site rebuilt from an existing one, whose words are the site's own: only what the kit can't hold is refused. */
const isCinematic = (m: string) => (CINEMATIC_EFFECTS as readonly string[]).includes(m);

/**
 * `styles`: the kit's heavy parts the site uses (none for a site with only the ordinary moves), chosen from its needs
 * at the interview. Only their own pieces and media are allowed: clips on a site with film, 3D models on one with live
 * 3D or depth, and each part's moves on its sites alone.
 */
function pageWordProblems(p: PlanPage, family: Family | null, real = false, styles: Style[] = []): string[] {
  const out: string[] = [];
  if (!SITE_PATH.test(p.path)) out.push(`path "${p.path}" must be "/" or "/kebab-case"`);
  if (!p.sections.length) out.push('a page needs sections');
  const ids = new Set<string>();
  let prev = '';
  for (const s of p.sections) {
    if (ids.has(s.id)) out.push(`two sections are called "${s.id}"`);
    ids.add(s.id);
    if (!real && s.kind === prev && s.kind !== 'custom') out.push(`two "${s.kind}" sections in a row ("${s.id}"): change the pace`);
    prev = s.kind;
    const maxHeading = real ? 300 : 140;
    if (s.heading.length > maxHeading) out.push(`"${s.id}": the heading is ${s.heading.length} characters; keep it under ${maxHeading}`);
    const body = typeof s.copy.body === 'string' ? s.copy.body : '';
    if (!real && body.length > 1400) out.push(`"${s.id}": the body is ${body.length} characters; keep it under 1400`);
    if (!real && Array.isArray(s.copy.items) && s.copy.items.length > 24) out.push(`"${s.id}": ${s.copy.items.length} items is too many; keep it under 24`);
    // a section still has to fit in one file its writer can save
    if (real && Buffer.byteLength(JSON.stringify(s.copy)) > 60_000) out.push(`"${s.id}": its words are too long for one section: split them into another section`);
    if (s.copy.data !== undefined && (!Array.isArray(s.copy.data) || s.copy.data.some((r) => typeof r === 'string'))) out.push(`"${s.id}": copy.data is a list of rows, each a set of strings: [{ "label": "Jan", "value": "48" }]`);
    for (const m of s.media) if (!MEDIA_REF.test(m)) out.push(`"${s.id}": "${m}" isn't unsplash:<id> or asset:<key>`);
    const foreign = s.motion.filter((m) => { const st = styleOfEffect(m); return st !== null && !styles.includes(st); });
    if (foreign.length) out.push(`"${s.id}": ${foreign.join(', ')} ${styles.length ? `belong to a website style this site doesn't have: this site is ${premiumLabel(styles)}, whose moves are ${styles.flatMap((x) => STYLES[x].effects).join(', ')}` : "belong to a website style this site doesn't have"}`);
    if (!styles.includes('cinematic') && s.media.some((m) => m.startsWith('video:'))) out.push(`"${s.id}": this site isn't cinematic: no video: clips`);
    if (!styles.includes('webgl') && !styles.includes('depth') && s.media.some((m) => m.startsWith('model:'))) out.push(`"${s.id}": this site isn't 3D WebGL or 3D Parallax: no model: 3D models`);
    if (!styles.includes('depth') && s.media.some((m) => m.startsWith('scene:'))) out.push(`"${s.id}": this site isn't 3D Parallax: no scene: prepared photos`);
    if (family?.photos === 'none' && s.media.some((m) => m.startsWith('unsplash:'))) out.push(`"${s.id}": this design family uses no stock photographs: what it needs to show is drawn in code, so take them out`);
    // a style's own pieces are the style's, not the family's: never counted against its moves
    const moves = family ? s.motion.filter((m) => !(family.moves as readonly string[]).includes(m) && styleOfEffect(m) === null) : [];
    if (moves.length) out.push(`"${s.id}": ${moves.join(', ')} isn't one of this design family's moves (${family!.moves.join(', ')})`);
    const alts = Array.isArray(s.copy.alts) ? s.copy.alts : [];
    if (s.media.length && alts.length !== s.media.length) out.push(`"${s.id}": copy.alts needs one line for each of its ${s.media.length} picture${s.media.length === 1 ? '' : 's'}, saying what it shows`);
  }
  return out;
}

/* ---------- the site's structure: how its pages open and end, against the last sites' (2026-11-27) ---------- */

/** A home opening the last this many sites all used is refused (unless the person asked for it). */
const OPENING_RUN = 3;
/** What a home page can open with instead, by how its family opens (the fingerprint's `opening`): the job its first section does. */
const OPENING_KINDS: Record<string, string[]> = {
  'type-only': ['intro', 'story'], 'picture-over': ['story', 'gallery'], 'product-drawing': ['features', 'custom'], split: ['intro', 'services'], 'task-panels': ['services', 'pricing'], collage: ['gallery', 'custom'],
};
/** A page whose job is the main action, by its name (shell.ts's contact words, and prices). */
/** A page whose name says its job is the action (prices, a visit, a menu are things to read, not to do). Read in its key, path and title, never its purpose (a menu's "list with prices" made every page an action page, 2026-11-27). */
const ACTION_WORDS = /\b(contact|enquir\w*|inquir\w*|book\w*|reserv\w*|appointment\w*|apply|quote|order\w*|donat\w*|join|tickets?|sign[- ]?up|register|subscribe|get[- ]?started)\b/i;
/** The person's own words ask for a banner of an opening. */
const ASKED_BANNER = /\b(hero|banner|splash|full[- ]?(?:screen|width|bleed)|big (?:photo|picture|image|video)|large (?:photo|picture|image|video))\b/i;

/** Is the main action this page's job? It holds a form, the nav's button goes to it, or its name or purpose says so. */
function isActionPage(p: PlanPage, ctx: Ctx): boolean {
  if (p.sections.some((s) => typeof s.copy.form === 'string') || ctx.plan.nav.cta?.page === p.key) return true;
  return ACTION_WORDS.test(`${p.key.replace(/([A-Z])/g, ' $1')} ${p.path.replace(/[/-]/g, ' ')} ${p.title}`);
}

/** The person's own words (never the interviewer's section intents): the look they described, what they said of the kit, a URL's request. */
const personWords = (b: SiteBrief) => [b.design.fromPerson ? b.design.direction : '', ...b.kit.said.map((x) => x.text), b.source?.request ?? '', ...(b.source?.changes ?? [])].join(' ');

/** The pages whose job is the main action, by title. */
const actionTitles = (ctx: Ctx) => ctx.plan.pages.filter((x) => x.path !== '/' && isActionPage(x, ctx)).map((x) => x.title);

/**
 * How this page opens and ends, against the rest of the site and the last sites: only the home page and a page whose job is the main
 * action end on a `cta` section (the action itself lives in the nav's button), and a home page doesn't open the way the last
 * OPENING_RUN sites all did. Not for a site rebuilt from an existing one, nor a change the person asked for.
 */
function structureProblems(p: PlanPage, ctx: Ctx, recent: { kind: string }[] = p.path === '/' ? recentOpenings(ctx.slug, OPENING_RUN) : []): string[] {
  if (ctx.reference || ctx.editing || !p.sections.length) return [];
  const out: string[] = [];
  const last = p.sections[p.sections.length - 1];
  if (p.path !== '/' && last.kind === 'cta' && !isActionPage(p, ctx)) {
    const pages = actionTitles(ctx);
    out.push(`"${last.id}": ${p.title} doesn't end on a call to action. The main action lives in the navigation's button, and a cta section closes only the home page and the pages whose job it is${pages.length ? ` (${pages.join(', ')})` : ''}. End this page on its own last word: what it exists for, or one quiet line onward`);
  }
  // the home page ends the way its drawn shape says (structure.ts): told up front, and refused here, since every writer ended on a cta band anyway (2026-11-28, 10 of 10)
  const end = ctx.structure?.end.kinds;
  if (p.path === '/' && end?.length && !end.includes(last.kind)) {
    out.push(`"${last.id}": this home page ends on a "${last.kind}" section, but its shape ends with ${end.map((k) => `"${k}"`).join(' or ')} (${ctx.structure!.end.job}). Make the last section that kind: the main action stays in the navigation's button, so the page doesn't need a closing band that asks for it again`);
  }
  if (p.path === '/') {
    const kind = p.sections[0].kind;
    if (recent.length === OPENING_RUN && recent.every((r) => r.kind === kind) && !(kind === 'hero' && ASKED_BANNER.test(personWords(ctx.brief)))) {
      const fp = ctx.direction && ctx.direction.from !== 'site' ? fingerprintOf(ctx.direction) : null;
      const ways = [...(fp ? OPENING_KINDS[fp.opening] ?? [] : []), 'intro', 'services', 'gallery', 'story'].filter((k, i, all) => k !== kind && all.indexOf(k) === i).slice(0, 3);
      const named = ways.map((k) => `"${k}"`);
      out.push(`"${p.sections[0].id}": the last ${OPENING_RUN} sites all opened their home page with a "${kind}" section. Open this one another way: with what this visitor came for first${fp ? `, in this design family's opening (${AXES.opening.values[fp.opening]})` : ''}, as a section of the kind ${named.slice(0, -1).join(', ')} or ${named[named.length - 1]}, or whatever its job is. Its words can stay; change its kind and what it leads with`);
    }
  }
  return out;
}

/** Records the home page's opening beside the plan once it is accepted: the next sites read it (`recentOpenings`). */
function recordOpening(p: PlanPage, ctx: Ctx) {
  if (p.path !== '/' || !p.sections.length || ctx.reference) return;
  const d = ctx.direction;
  try {
    writeOpening(ctx.slug, {
      kind: p.sections[0].kind, family: d && d.from !== 'site' ? String(fingerprintOf(d).opening) : '', ...(d?.library ? { design: d.library.id } : d?.family ? { design: d.family } : {}),
      ...(ctx.structure ? { archetype: ctx.structure.archetype } : {}), ending: p.sections[p.sections.length - 1].kind,
    });
  } catch (e) { log(`opening: ${(e as Error).message}`); }
}

/** On a site rebuilt from an existing one: a link in its words goes to its own pages or to addresses it really had. */
function linkProblems(p: PlanPage, plan: SitePlan, allowed: Set<string>): string[] {
  const out: string[] = [];
  const bad = (href: string) => /^[a-z][a-z0-9+.-]*:/i.test(href) && !allowed.has(href.trim()) && !allowed.has(href.trim().replace(/\/$/, ''));
  const walk = (v: unknown, where: string) => {
    if (typeof v === 'string') { if (/^\s*javascript:/i.test(v) || (/^(https?:|mailto:|tel:)/i.test(v.trim()) && bad(v))) out.push(`"${where}": "${v.slice(0, 80)}" isn't an address from the site or the brief`); return; }
    if (Array.isArray(v)) v.forEach((x) => walk(x, where));
    else if (v && typeof v === 'object') Object.values(v).forEach((x) => walk(x, where));
  };
  for (const s of p.sections) walk(s.copy, s.id);
  void plan;
  return out;
}

/** A cinematic site's clips: chosen (by key), and those chosen for the scroll. */
type Clips = { chosen: Set<string>; scroll: Set<string> };

/** How a cinematic page uses its moving moments: clips that exist, the right media for each piece, calm between them. */
/** The cinematic moves that show a clip, and how many clips each takes from its media (or its copy.items). */
const CLIP_MOVES = ['video', 'video-band', 'video-type', 'video-portal', 'video-mosaic', 'video-words', 'video-reel', 'video-credits', 'scroll-video'];
const ITEM_CLIP_MOVES = ['video-acts', 'video-split', 'video-gallery'];
/** Moments big enough to happen once on a whole site. */
const CINEMA_ONCE = ['scroll-video', 'video-acts', 'video-reel', 'video-credits'];
/** Pinned or full-screen moments that never open a page. */
const CINEMA_NEVER_FIRST = ['scroll-video', 'video-acts', 'video-portal', 'video-mosaic', 'video-split', 'video-credits'];

/** How a cinematic page uses its clips: chosen ones, the right number for each piece, the once-a-site moments, calm between. */
function cinematicProblems(p: PlanPage, plan: SitePlan, clips: Clips): string[] {
  const out: string[] = [];
  const has = (s: PlanSection, m: string) => (s.motion as string[]).includes(m);
  let moving = 0;
  p.sections.forEach((s, i) => {
    const vids = s.media.filter((m) => m.startsWith('video:'));
    const items = Array.isArray(s.copy.items) ? s.copy.items : [];
    const itemVids = items.flatMap((it) => (typeof it === 'object' && typeof it.media === 'string' && it.media.startsWith('video:') ? [it.media] : []));
    for (const v of [...vids, ...itemVids]) if (!clips.chosen.has(v.slice(6))) out.push(`"${s.id}": ${v} hasn't been chosen: call choose_video (or make_reel) first (chosen so far: ${[...clips.chosen].map((k) => `video:${k}`).join(', ') || 'none'})`);
    const one = CLIP_MOVES.filter((m) => has(s, m));
    if (one.length > 1) out.push(`"${s.id}": one cinematic piece a section (${one.join(', ')})`);
    if (one.length && !has(s, 'scroll-video') && vids.length !== 1) out.push(`"${s.id}": ${one[0]} shows exactly one video: clip, in its media`);
    if (has(s, 'parallax-layers') && (s.media.length < 2 || s.media.length > 4)) out.push(`"${s.id}": parallax-layers takes two to four layers in its media, back to front`);
    if (has(s, 'scroll-video')) {
      if (vids.length !== 1) out.push(`"${s.id}": a scroll-video plays one video: clip`);
      else if (!clips.scroll.has(vids[0].slice(6))) out.push(`"${s.id}": ${vids[0]} wasn't chosen for the scroll: choose_video again with scroll: true`);
      if (items.length < 2 || items.length > 5) out.push(`"${s.id}": a scroll-video's captions are two to five copy.items`);
    }
    if (has(s, 'video-type')) {
      const w = String(s.copy.word ?? '').trim();
      if (!w || /\s/.test(w) || w.length > 10) out.push(`"${s.id}": video-type sets one word of up to ten letters, the clip playing inside it: copy.word`);
    }
    if (has(s, 'video-acts')) {
      if (items.length < 3 || items.length > 5) out.push(`"${s.id}": video-acts tells three to five acts: copy.items, each { title, text, media: "video:<key>" }`);
      if (itemVids.length !== items.length) out.push(`"${s.id}": every act needs its own clip: copy.items[].media`);
    }
    if (has(s, 'video-split') && (items.length !== 2 || itemVids.length !== 2)) out.push(`"${s.id}": video-split sets two clips side by side: two copy.items, each with media`);
    if (has(s, 'video-gallery') && (items.length < 4 || items.length > 9 || itemVids.length !== items.length)) out.push(`"${s.id}": video-gallery shows four to nine films: copy.items, each with media`);
    if ((has(s, 'video-mosaic') || has(s, 'video-words')) && (items.length < 2 || items.length > (has(s, 'video-words') ? 5 : 4))) out.push(`"${s.id}": ${has(s, 'video-mosaic') ? 'video-mosaic shows two to four' : 'video-words says two to five'} short lines: copy.items`);
    if (has(s, 'video-credits') && (items.length < 4 || items.length > 12)) out.push(`"${s.id}": video-credits rolls four to twelve credits: copy.items, each { role, name }`);
    if (has(s, 'video-reel') && i !== 0) out.push(`"${s.id}": a video-reel opens a page: make it the first section`);
    if (CINEMA_NEVER_FIRST.some((m) => has(s, m)) && i === 0) out.push(`"${s.id}": ${CINEMA_NEVER_FIRST.find((m) => has(s, m))} never opens a page`);
    if (vids.length && !s.motion.some(isCinematic)) out.push(`"${s.id}": a clip shows through a cinematic move: add one to its motion`);
    if ([...CLIP_MOVES, ...ITEM_CLIP_MOVES, 'parallax-layers'].some((m) => has(s, m))) moving++;
  });
  if (moving > 3) out.push(`${moving} sections on clips on one page: three at most, with calm ones between, so each lands`);
  const pinned = p.sections.filter((s) => CINEMA_PINNED.some((m) => has(s, m))).length;
  if (pinned > 2) out.push(`${pinned} pinned film moments on one page: two at most`);
  for (const once of CINEMA_ONCE) {
    const n = plan.pages.filter((x) => x.key !== p.key).flatMap((x) => x.sections).filter((s) => (s.motion as string[]).includes(once)).length + p.sections.filter((s) => has(s, once)).length;
    if (n > 1) out.push(`a ${once} is once on the whole site`);
  }
  return out;
}

const itemsOf = (s: PlanSection) => (Array.isArray(s.copy.items) ? s.copy.items.length : 0);
const hasMove = (s: PlanSection, m: string) => (s.motion as string[]).includes(m);
/** How many sections of the whole site (this page as it is now) use a move. */
const siteCount = (p: PlanPage, plan: SitePlan, m: string) => plan.pages.filter((x) => x.key !== p.key).flatMap((x) => x.sections).filter((s) => hasMove(s, m)).length + p.sections.filter((s) => hasMove(s, m)).length;

/** A 3D parallax site's prepared photos (scene:<key>): made, and what Studio found in each. */
type Pictures = { prepared: Set<string>; records: () => SitePicture[] };

/** The depth pieces that show one model taken apart or turned: the model in the section's media. */
const DEPTH_MODEL = ['parts-breakdown', 'scroll-turn'];
/** Moments big enough to happen once on a whole site. */
const DEPTH_ONCE = ['depth-dolly', 'parts-breakdown', 'scroll-turn', 'zoom-through', 'infinite-zoom'];
/** Pinned pieces that never open a page: the visitor should first see where they are. */
const NEVER_FIRST = ['depth-dolly', 'parts-breakdown', 'scroll-turn', 'zoom-through', 'infinite-zoom', 'photo-shatter', 'depth-track'];

/** How a 3D parallax page uses its depth: the words and pictures each piece needs, the once-a-site moments, calm between them. */
function depthProblems(p: PlanPage, plan: SitePlan, models?: Models, pictures?: Pictures, live = false): string[] {
  const out: string[] = [];
  const recs = new Map((models?.records() ?? []).map((m) => [m.key, m]));
  const pics = new Map((pictures?.records() ?? []).map((x) => [x.key, x]));
  let deep = 0;
  p.sections.forEach((s, i) => {
    const photos = s.media.filter((m) => m.startsWith('unsplash:') || m.startsWith('asset:'));
    const scenes = s.media.filter((m) => m.startsWith('scene:'));
    const mods = s.media.filter((m) => m.startsWith('model:'));
    const n = itemsOf(s);
    // on a site that is also 3D WebGL, the WebGL checks say which models exist and how each one shows
    if (!live) for (const m of mods) if (!models?.chosen.has(m.slice(6))) out.push(`"${s.id}": ${m} hasn't been chosen: find_models, then choose_model (chosen so far: ${[...(models?.chosen ?? [])].map((k) => `model:${k}`).join(', ') || 'none'})`);
    for (const m of scenes) if (!pictures?.prepared.has(m.slice(6))) out.push(`"${s.id}": ${m} hasn't been prepared: prepare_picture first (prepared so far: ${[...(pictures?.prepared ?? [])].map((k) => `scene:${k}`).join(', ') || 'none'})`);
    // a model is shown as itself, live (nothing is drawn from it): a parallax site without live 3D shows photographs
    if (!live && mods.length) out.push(`"${s.id}": this parallax site has no live 3D, so it shows no 3D models: use photographs (prepare_picture for depth), and take the model out`);
    if (hasMove(s, 'depth-scene')) {
      if (scenes.length > 1 || (scenes.length === 1 && s.media.length > 1)) out.push(`"${s.id}": depth-scene is made of one prepared photo (scene:) or of one to four layered pictures, not both`);
      else if (!scenes.length && (s.media.length < 1 || s.media.length > 4)) out.push(`"${s.id}": depth-scene takes one to four layers in its media, back to front, or one scene: prepared photo`);
    }
    if (hasMove(s, 'depth-dolly') && (n < 3 || n > 6)) out.push(`"${s.id}": a depth-dolly flies through three to six frames: copy.items`);
    if (hasMove(s, 'card-stack-3d') && (n < 3 || n > 6)) out.push(`"${s.id}": card-stack-3d stacks three to six copy.items`);
    if (hasMove(s, 'carousel-3d') && (n < 5 || n > 10)) out.push(`"${s.id}": carousel-3d turns a ring of five to ten copy.items`);
    if (hasMove(s, 'type-3d') && !s.heading.trim()) out.push(`"${s.id}": type-3d sets the heading in 3D: give it one`);
    if (hasMove(s, 'parts-breakdown')) {
      const m = mods[0] ? recs.get(mods[0].slice(6)) : undefined;
      if (mods.length + scenes.length !== 1) out.push(`"${s.id}": parts-breakdown takes apart exactly one thing: one model:<key> (or one scene:<key>) in its media`);
      const parts = m?.cut?.length ?? (scenes[0] ? (pics.get(scenes[0].slice(6))?.files.bands.length ?? 0) : 0);
      if (m && parts < 3) out.push(`"${s.id}": parts-breakdown takes apart a prepared photo (scene:<key>), not a 3D model: use a scene:, or show the model with model-3d or model-explode`);
      if (n < 3 || n > 8) out.push(`"${s.id}": parts-breakdown has one card a part, three to eight: copy.items, each { title, text, part }`);
      itemRecords(s).forEach((it, k) => {
        const part = Number(it.part);
        if (it.part !== undefined && (!Number.isInteger(part) || part < 1 || (parts && part > parts))) out.push(`"${s.id}": copy.items[${k}].part is a part's number, 1 to ${parts || 'its count'}, as model_parts numbers them`);
      });
    }
    if (hasMove(s, 'scroll-turn')) {
      const m = mods[0] ? recs.get(mods[0].slice(6)) : undefined;
      if (mods.length !== 1) out.push(`"${s.id}": scroll-turn turns exactly one model:<key>, in its media`);
      else if (m && !m.turn) out.push(`"${s.id}": scroll-turn isn't offered (it needs drawn stills): model-3d turns the real model with the scroll`);
      if (n < 2 || n > 5) out.push(`"${s.id}": scroll-turn shows two to five captions as it turns: copy.items`);
    }
    if (hasMove(s, 'photo-depth') && (scenes.length !== 1)) out.push(`"${s.id}": photo-depth shows one prepared photo: one scene:<key> in its media (prepare_picture)`);
    if (hasMove(s, 'subject-title')) {
      if (scenes.length !== 1) out.push(`"${s.id}": subject-title stands one prepared photo's subject in front of the title: one scene:<key> in its media`);
      const pic = scenes[0] ? pics.get(scenes[0].slice(6)) : undefined;
      if (pic && !pic.cutout) out.push(`"${s.id}": scene:${pic.key} has no clean cut-out (prepare_picture said why): pick a photo with one clear subject, or use depth-scene with it`);
      if (i !== 0) out.push(`"${s.id}": subject-title opens a page: make it the first section`);
      if (!s.heading.trim() || s.heading.trim().split(/\s+/).length > 3) out.push(`"${s.id}": subject-title's heading is the giant title behind the subject: one to three short words`);
    }
    if (hasMove(s, 'zoom-through') && photos.length + scenes.length !== 1) out.push(`"${s.id}": zoom-through flies into one picture: one photo in its media (and copy.word, a word of up to eight letters, or copy.shape)`);
    if (hasMove(s, 'depth-reveal') && !(photos.length + scenes.length)) out.push(`"${s.id}": depth-reveal opens a picture: give it one in its media`);
    if (hasMove(s, 'photo-shatter')) {
      if (photos.length + scenes.length !== 1) out.push(`"${s.id}": photo-shatter breaks one photo apart: one in its media`);
      if (n < 2 || n > 4) out.push(`"${s.id}": photo-shatter shows two to four short lines in the gap: copy.items`);
    }
    if (hasMove(s, 'depth-track') && (n < 4 || n > 10)) out.push(`"${s.id}": depth-track carries four to ten panels: copy.items`);
    if (hasMove(s, 'infinite-zoom')) {
      if (n < 3 || n > 6) out.push(`"${s.id}": infinite-zoom dives through three to six pictures: copy.items, each with its media`);
      itemRecords(s).forEach((it, k) => { if (!it.media) out.push(`"${s.id}": copy.items[${k}] needs "media": a photo it dives into`); });
    }
    if (hasMove(s, 'split-scroll') && (photos.length < 6 || photos.length > 12)) out.push(`"${s.id}": split-scroll runs six to twelve photos in its media`);
    if (NEVER_FIRST.some((m) => hasMove(s, m)) && i === 0) out.push(`"${s.id}": ${NEVER_FIRST.find((m) => hasMove(s, m))} never opens a page`);
    if (DEPTH_PINNED.some((m) => hasMove(s, m)) || hasMove(s, 'depth-scene') || hasMove(s, 'depth-landscape') || hasMove(s, 'subject-title')) deep++;
  });
  if (deep > 3) out.push(`${deep} deep 3D sections on one page: three at most, with calm ones between`);
  for (const once of DEPTH_ONCE) if (siteCount(p, plan, once) > 1) out.push(`a ${once} is once on the whole site`);
  return out;
}

/** A WebGL site's 3D models: chosen (by key), and what Studio knows of each once it is prepared. */
type Models = { chosen: Set<string>; records: () => SiteModel[] };

/** The effects that show one chosen model, given in the section's media. */
const ONE_MODEL = ['model-3d', 'product-hero', 'product-viewer', 'model-configure', 'model-tour', 'model-explode'];
const ITEMS_MODEL = ['model-lineup', 'model-compare'];
const SCENES_3D = ['scene-3d', 'model-3d', 'scene-scroll', ...ONE_MODEL, ...ITEMS_MODEL, 'material-study'];

const itemRecords = (s: PlanSection) => (Array.isArray(s.copy.items) ? s.copy.items : []).map((it) => (typeof it === 'object' ? it : { title: it }));

/** How a WebGL page uses its 3D: models that exist, the right number of them for each piece, the once-a-site moments. */
function webglProblems(p: PlanPage, plan: SitePlan, models: Models, flat = false): string[] {
  const out: string[] = [];
  const recs = new Map(models.records().map((m) => [m.key, m]));
  let scenes = 0;
  p.sections.forEach((s, i) => {
    const media = s.media.filter((m) => m.startsWith('model:'));
    for (const r of modelRefs(s)) if (!models.chosen.has(r.replace(/^model:/, ''))) out.push(`"${s.id}": ${r} hasn't been chosen: call choose_model with a model you looked at (chosen so far: ${[...models.chosen].map((k) => `model:${k}`).join(', ') || 'none'})`);
    const one = ONE_MODEL.filter((m) => hasMove(s, m));
    if (one.length > 1) out.push(`"${s.id}": one 3D piece a section (${one.join(', ')})`);
    if (one.length && media.length !== 1) out.push(`"${s.id}": ${one[0]} shows exactly one model: in its media`);
    if (media.length && !one.length && !hasMove(s, 'scene-scroll') && !(flat && DEPTH_MODEL.some((m) => hasMove(s, m)))) out.push(`"${s.id}": a model in the media shows through model-3d, product-viewer, product-hero, model-configure, model-tour, model-explode or scene-scroll${flat ? ' (live), or parts-breakdown or scroll-turn (taken apart, turned by the scroll)' : ''}: add one to its motion`);
    if (hasMove(s, 'scene-scroll') && i === 0) out.push(`"${s.id}": a scene-scroll never opens a page`);
    if (hasMove(s, 'product-hero') && i !== 0) out.push(`"${s.id}": product-hero opens a page: make it the first section`);
    const m = media[0] ? recs.get(media[0].slice(6)) : undefined;
    if (m && hasMove(s, 'model-tour') && m.hotspots.length < 2) out.push(`"${s.id}": model-tour isn't offered: show the model with product-viewer, model-3d or scene-scroll`);
    if (m && hasMove(s, 'model-configure') && !m.materials.some((x) => x.area) && m.looks.length < 2) out.push(`"${s.id}": model-configure isn't offered: show the model with product-viewer or model-3d`);
    if (hasMove(s, 'material-study')) out.push(`"${s.id}": material-study isn't offered (it paints materials of its own): show the materials in photographs`);
    if (m && hasMove(s, 'model-explode') && m.meshes < 3) out.push(`"${s.id}": model:${m.key} has ${m.meshes} separate part${m.meshes === 1 ? '' : 's'}; an exploded view needs three or more`);
    if (ITEMS_MODEL.some((x) => hasMove(s, x)) || hasMove(s, 'material-study')) {
      const items = itemRecords(s);
      const [lo, hi] = hasMove(s, 'model-compare') ? [2, 3] : hasMove(s, 'material-study') ? [3, 6] : [2, 8];
      const what = hasMove(s, 'model-compare') ? 'model-compare' : hasMove(s, 'material-study') ? 'material-study' : 'model-lineup';
      if (items.length < lo || items.length > hi) out.push(`"${s.id}": ${what} takes ${lo} to ${hi} copy.items`);
      if (what !== 'material-study') {
        items.forEach((it, k) => {
          if (!it.model) out.push(`"${s.id}": copy.items[${k}] needs "model": "model:<key>"`);
          const rec = it.model ? recs.get(String(it.model).replace(/^model:/, '')) : undefined;
          if (rec && it.look && !rec.looks.some((l) => l.name === it.look)) out.push(`"${s.id}": copy.items[${k}] wears look "${it.look}", which model:${rec.key} doesn't have (${rec.looks.map((l) => `"${l.name}"`).join(', ') || 'none set: set_model_details looks'})`);
        });
      } else {
        items.forEach((it, k) => {
          if (!it.finish || !(MODEL_FINISHES as readonly string[]).includes(String(it.finish))) out.push(`"${s.id}": copy.items[${k}].finish is one of ${MODEL_FINISHES.join(', ')}`);
          if (!/^#[0-9a-fA-F]{6}$/.test(String(it.color ?? ''))) out.push(`"${s.id}": copy.items[${k}].color is a colour as #rrggbb`);
        });
      }
    }
    if (SCENES_3D.some((x) => hasMove(s, x))) scenes++;
  });
  if (scenes > 3) out.push(`${scenes} 3D sections on one page: three at most, with calm ones between, so each lands and the page stays fast`);
  for (const once of ['scene-scroll', 'model-tour', 'model-explode']) if (siteCount(p, plan, once) > 1) out.push(`a ${once} is once on the whole site`);
  return out;
}

/** The site's styles as a page is checked against them, with its chosen clips, models or photos. */
type PageStyle = { styles: Style[]; clips?: Clips; models?: Models; pictures?: Pictures };

/** Whether a section is one of a style's heavy moments: the ones each style counts toward its three a page. */
function heavyStyle(s: PlanSection): Style | null {
  if ([...CLIP_MOVES, ...ITEM_CLIP_MOVES, 'parallax-layers'].some((m) => hasMove(s, m))) return 'cinematic';
  if (DEPTH_PINNED.some((m) => hasMove(s, m)) || ['depth-scene', 'depth-landscape', 'subject-title'].some((m) => hasMove(s, m))) return 'depth';
  if (SCENES_3D.some((m) => hasMove(s, m))) return 'webgl';
  return null;
}
/** Pinned pieces of every style: the page holds still while they play. */
const ALL_PINNED: string[] = [...CINEMA_PINNED, ...DEPTH_PINNED, 'scene-scroll', 'model-tour', 'model-explode'];

/**
 * A Premium page (two or three styles): one site, not three stacked. On top of each style's own rules: at most four
 * heavy moments and three pinned ones a page, a calm section between any two, one style a section, and away from the
 * home page at most two styles' heavy moments on one page.
 */
function premiumProblems(p: PlanPage, styles: Style[]): string[] {
  const out: string[] = [];
  const heavy = p.sections.map(heavyStyle);
  const count = heavy.filter(Boolean).length;
  if (count > 4) out.push(`${count} heavy moments (clips, depth scenes, live 3D) on one page: four at most on a Premium site, with calm sections between, so each lands and the page stays fast`);
  const pinned = p.sections.filter((s) => ALL_PINNED.some((m) => hasMove(s, m))).length;
  if (pinned > 3) out.push(`${pinned} pinned moments on one page: three at most on a Premium site`);
  heavy.forEach((h, i) => { if (h && i > 0 && heavy[i - 1]) out.push(`"${p.sections[i].id}" follows "${p.sections[i - 1].id}", another heavy moment: put a calm section between them`); });
  for (const s of p.sections) {
    const own = [...new Set(s.motion.map(styleOfEffect).filter((x): x is Style => !!x))];
    if (own.length > 1) out.push(`"${s.id}": one style a section (it has ${own.map((x) => STYLES[x].label).join(' and ')} pieces): give each its own section`);
  }
  const used = new Set(heavy.filter((h): h is Style => !!h));
  if (p.path !== '/' && used.size > 2) out.push(`this page has heavy moments of all ${used.size} styles: away from the home page, at most two styles' (${styles.map((x) => STYLES[x].label).join(', ')}), each where it serves the page`);
  return out;
}

async function pageProblems(p: PlanPage, plan: SitePlan, assets: SiteAsset[], family: Family | null, seen: Set<string>, real = false, allowedLinks?: Set<string>, st: PageStyle = { styles: [] }): Promise<string[]> {
  const has = (x: Style) => st.styles.includes(x);
  const out = [
    ...pageWordProblems(p, family, real, st.styles), ...(allowedLinks ? linkProblems(p, plan, allowedLinks) : []),
    ...(has('cinematic') && st.clips ? cinematicProblems(p, plan, st.clips) : []),
    ...(has('depth') ? depthProblems(p, plan, st.models, st.pictures, has('webgl')) : []),
    ...(has('webgl') && st.models ? webglProblems(p, plan, st.models, has('depth')) : []),
    ...(isPremiumStyles(st.styles) ? premiumProblems(p, st.styles) : []),
    // a weekday beside a date is that date's weekday, in the page's own words before any section is written
    ...weekdayMismatches(JSON.stringify(p.sections ?? [])).map((w) => `${p.title} → ${w}`),
  ];
  const keys = new Set(assets.map((a) => a.key));
  const forms = new Set(plan.forms.map((f) => f.key));
  for (const s of p.sections) {
    for (const m of s.media) if (m.startsWith('asset:') && !keys.has(m.slice(6))) out.push(`"${s.id}": there is no upload called ${m.slice(6)}. The uploads are: ${[...keys].join(', ') || 'none'}`);
    for (const m of s.media) if (assets.some((a) => a.kind === 'logo' && `asset:${a.key}` === m)) out.push(`"${s.id}": ${m} is the logo: it belongs in the header, not in a section's pictures`);
    const f = s.copy.form;
    if (typeof f === 'string' && !forms.has(f)) out.push(`"${s.id}": there is no form called ${f}. The forms are: ${[...forms].join(', ') || 'none (call set_shell first)'}`);
  }
  const ids = [...new Set(p.sections.flatMap((s) => s.media).filter((m) => m.startsWith('unsplash:')).map((m) => m.slice(9)))];
  const found = await Promise.all(ids.map(async (id) => [id, await photoExists(id)] as const));
  for (const [id, ok] of found) if (!ok) out.push(`unsplash:${id} doesn't exist. Pick a photograph you are sure of, or none`);
  // a picture already in the plan was looked at when it went in, or by the person
  const had = new Set(plan.pages.flatMap((x) => x.sections.flatMap((s) => s.media)));
  const unseen = ids.filter((id) => !seen.has(id) && !had.has(`unsplash:${id}`));
  if (unseen.length) out.push(`you haven't looked at ${unseen.map((id) => `unsplash:${id}`).join(', ')}: call view_photos, and keep only what truly shows this organisation's world`);
  const dup = plan.pages.find((x) => x.path === p.path && x.key !== p.key);
  if (dup) out.push(`${dup.title} already has the address ${p.path}`);
  return out;
}

function lab(hex: string) { return hexLab(hex) ?? [0, 0, 0]; }
const distance = (a: string, b: string) => { const x = lab(a); const y = lab(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };

function lookProblems(look: SiteLook, slug: string, brief: SiteBrief, assets: SiteAsset[], family: Family | null, card?: VarietyCard | null): string[] {
  const out = contrastIssues(look);
  if (card) out.push(...cardLookProblems(card, look));
  const fonts = new Set(supportedFonts(ROOT));
  for (const k of [look.type.heading, look.type.body]) if (!fonts.has(k)) out.push(`there is no font "${k}" (use a key from the list)`);
  if (look.type.heading === look.type.body && !(brief.source?.exploredAt && brief.source.design !== 'new')) out.push('one typeface for headings and text: give the site two voices');
  const bad = look.motion.signature.filter((m) => !(MOTION_EFFECTS as readonly string[]).includes(m));
  if (bad.length) out.push(`motion.signature: no such moves: ${bad.join(', ')}`);
  if (look.motion.signature.includes('shader') && !isTechnical(brief)) out.push(`motion.signature: ${NOT_TECHNICAL}`);
  if (look.logo.mode === 'image' && !assets.some((a) => a.key === look.logo.asset)) out.push(`logo.asset "${look.logo.asset}" isn't an upload`);
  for (const [part, classes] of Object.entries(look.voice ?? {})) {
    if (/#|\btext-(?!mark\b|xs\b|sm\b)[a-z]+-\d|\b(?:bg|border)-/.test(classes)) out.push(`voice.${part} "${classes}": weights, case, tracking and italics only, and text-mark`);
    for (const r of designRules(family)) if (!r.must && !r.files && r.re.test(classes)) out.push(`voice.${part}: ${r.why}`);
  }
  const logo = assets.find((a) => a.kind === 'logo');
  if (logo && (look.logo.mode !== 'image' || (brief.source?.exploredAt && look.logo.asset !== logo.key))) out.push(`the site has a logo: logo must be { "mode": "image", "asset": "${logo.key}" }`);
  if (brief.design.darkMode && !look.palette.dark) out.push('the brief asks for dark mode: add palette.dark');
  if (brief.design.fromPerson) {
    const asked = canvasAsked(brief.design.direction), got = canvasTemperature(look.palette.light.canvas);
    if (asked && got && !asked.canvases.includes(got)) out.push(`the person asked for "${asked.said}": canvas ${look.palette.light.canvas} reads as ${got}. Their words win: make the page ${asked.canvases[0] === 'dark' ? 'that dark colour' : `${asked.said}`}, and keep the rest of the palette with it`);
  }
  if (brief.design.fromPerson) {
    const pal = Object.entries(look.palette.light).filter((e): e is [string, string] => typeof e[1] === 'string' && /^#[0-9a-f]{6}$/i.test(e[1]));
    const unmet = coloursAsked(brief.design.direction).filter((a) => !pal.some(([, hex]) => a.fits(hex)));
    if (unmet.length) out.push(`the person asked for ${unmet.map((a) => `"${a.said}"`).join(' and ')}: no colour of the palette is ${unmet.length > 1 ? 'one of those' : 'one'} (${pal.map(([k, v]) => `${k} ${v}`).join(', ')}). Their words win: put ${unmet.length > 1 ? 'each' : 'it'} in the palette, as the accent, the mark or a surface, where a visitor sees ${unmet.length > 1 ? 'them' : 'it'}`);
    const corners = cornersAsked(brief.design.direction);
    if (corners && ((corners.max !== undefined && look.shape.radius > corners.max) || (corners.min !== undefined && look.shape.radius < corners.min))) out.push(`the person asked for "${corners.said}": shape.radius ${look.shape.radius} isn't that. Their words win: shape.radius ${corners.max !== undefined ? `0 to ${corners.max}` : `${corners.min} or more`}`);
    const scale = scaleAsked(brief.design.direction);
    if (scale && !scale.scales.includes(look.type.scale)) out.push(`the person asked for "${scale.said}": type.scale "${look.type.scale}" is ${scale.scales[0] === 'calm' ? 'louder' : 'quieter'} than that. Their words win: type.scale "${scale.scales[0]}"`);
  }
  if (family && !brief.design.fromPerson) {
    if (!family.scales.includes(look.type.scale)) out.push(`type.scale "${look.type.scale}" isn't this design family's: use ${family.scales.join(' or ')}`);
    if (look.shape.radius < family.radius[0] || look.shape.radius > family.radius[1]) out.push(`shape.radius ${look.shape.radius} is outside this design family's ${family.radius[0]} to ${family.radius[1]} px`);
    if (!family.buttons.includes(look.shape.buttons)) out.push(`shape.buttons "${look.shape.buttons}" isn't this design family's: use ${family.buttons.join(' or ')}`);
    const moves = look.motion.signature.filter((m) => !family.moves.includes(m));
    if (moves.length) out.push(`motion.signature: ${moves.join(', ')} isn't one of this design family's moves (${family.moves.join(', ')})`);
  }
  if (!brief.design.fromPerson && !logo) {
    if (isCream(look.palette.light.canvas) && !family?.paper) out.push(`canvas ${look.palette.light.canvas} is a cream or warm off-white, which this studio has used too often: take a page colour from this organisation's own world, or a true white`);
    const hue = hueName(look.palette.light.accent);
    const lastHues = recentLooks(slug).slice(0, 3).map((r) => hueName(r.look.palette.light.accent));
    // a tinted or coloured page in the hue of one of the last three sites' pages reads as the same site (2026-11-28: two mint pages, judged one template)
    const ground = canvasTemperature(look.palette.light.canvas);
    const groundHue = hueName(look.palette.light.canvas);
    const lastGrounds = recentLooks(slug).slice(0, 3).filter((r) => ['tinted', 'mid'].includes(canvasTemperature(r.look.palette.light.canvas))).map((r) => hueName(r.look.palette.light.canvas));
    if ((ground === 'tinted' || ground === 'mid') && groundHue !== 'neutral' && lastGrounds.includes(groundHue)) out.push(`the page colour ${look.palette.light.canvas} is a ${groundHue} wash, like one of the last three sites' pages: wash this one in another hue from this organisation's world`);
    if (hue !== 'neutral' && lastHues.includes(hue)) out.push(`the accent ${look.palette.light.accent} is ${hue}, like one of the last three sites' (${lastHues.join(', ')}): take this organisation's accent from another part of the colour wheel`);
    for (const r of recentLooks(slug)) {
      if (r.look.type.heading === look.type.heading && r.look.type.body === look.type.body) out.push(`another site (${r.slug}) has this font pair: choose a different one`);
      const d = distance(r.look.palette.light.canvas, look.palette.light.canvas) + distance(r.look.palette.light.accent, look.palette.light.accent);
      if (d < 18) out.push(`this palette is too close to another site's (${r.slug}): move the canvas or the accent`);
    }
  }
  return [...new Set(out)];
}

const deepMerge = (a: unknown, b: unknown): unknown => {
  if (Array.isArray(b) || typeof b !== 'object' || b === null) return b;
  const base = typeof a === 'object' && a !== null && !Array.isArray(a) ? (a as Record<string, unknown>) : {};
  return Object.fromEntries([...new Set([...Object.keys(base), ...Object.keys(b)])].map((k) => [k, k in (b as object) ? deepMerge(base[k], (b as Record<string, unknown>)[k]) : base[k]]));
};

/* ---------- shared state, as the tools change it ---------- */

type Reuse = {
  candidate: Candidate; system: System | null; score: number; why: string;
  /** The idea piece as it was copied in (null: it had none, or it failed its check): `done` waits for it to change. */
  ideaBefore: string | null;
  /** The first sentence of the stored design language: the other organisation's idea, to be replaced. */
  oldIdea: string;
};

type Ctx = {
  slug: string; brief: SiteBrief; assets: SiteAsset[]; plan: SitePlan; look: SiteLook | null; lookDone: boolean; contentDone: boolean; direction: Direction | null; family: Family | null; viewed: Set<string>; editing: boolean; missingToldOnce: boolean; picturesToldOnce: boolean;
  /** Each page's words as last composed, so only pages whose words changed are composed again. */
  composed: Record<string, string>;
  composing: Map<string, Promise<void>>;
  recompose: Set<string>;
  /** Pieces written this run, by file name. */
  pieces: Map<string, string>;
  check: CheckCtx | null;
  types: LiveTypes | null;
  /** A design reused from the library: what it came from, and what its tailor has to change before it can finish. */
  reuse: Reuse | null;
  /** A site made from an existing one: what was read from it, and which images came from it. */
  reference: SiteReference | null;
  /** The home page's shape, drawn once for this site (structure.ts): its writer follows it. */
  structure?: Structure | null;
  /** The site's variety card (variety.ts): drawn once before its look, told to the agents and checked. */
  card?: VarietyCard | null;
  /** It should look like that site. Off for a new design, which takes only the information. */
  follow: boolean;
  ingested: Set<string>;
  /** The kit's heavy parts the site uses (brief.experience): none for the ordinary moves only, two or three for Premium. */
  styles: Style[];
  /** A cinematic site: its clips, the ones looked at, and those still being prepared. */
  cinema: Cinema | null;
  /** A WebGL site (or a 3D parallax one, which takes its models apart): its 3D models, the ones looked at, and those still being prepared. */
  gl: Gl | null;
  /** A 3D parallax site: its prepared photos. */
  depth: { pictures: Pictures } | null;
  /**
   * Who sets the film's look and the depth world: the art director, with the palette (a design made before the pages:
   * the background design and the one run), or the content agent before its pages (the two-step Plan, an edit).
   */
  worldBy: 'look' | 'content';
  /** The one run: which page took each media key (`video:hero` → home), so two pages never prepare the same one. */
  owners: Map<string, string>;
  /** The one run: the SPEC's job folder, where each finished page is handed to the Build (`pages/<key>.json`). */
  handoff: { dir: string; versions: Record<string, number>; sent: Record<string, string> } | null;
};

type Cinema = { clips: Clips; seen: Map<string, Clip>; preparing: Map<string, Promise<void>>; failed: Map<string, string> };
type Gl = { models: Models; seen: Map<string, ModelCandidate>; preparing: Map<string, Promise<void>>; failed: Map<string, string> };

/** What a page of a rebuilt site may link to: everything its brief knows, and the site itself. */
function allowedLinks(ctx: Ctx) {
  const c = ctx.brief.contact;
  const known = [ctx.brief.source?.url ?? '', ...c.socials.map((s) => s.url), c.email && `mailto:${c.email}`, c.phone && `tel:${c.phone}`, ...(ctx.reference?.pages.map((p) => p.url) ?? [])];
  return new Set(known.filter(Boolean).map((x) => x.trim().replace(/\/$/, '')));
}

/** The look lane's name follows whoever is working on it: the library search, the inventor, the art director or the tailor. */
let lookLabel = 'Art director';
let lookRole: ModelRole = 'PLAN';
const lane = (id: 'content' | 'look', state: 'waiting' | 'working' | 'done' | 'failed', text?: string) =>
  emit({ type: 'build.agent', id, label: id === 'content' ? 'Pages and words' : lookLabel, model: model(id === 'content' ? 'PLAN' : lookRole), state, text });

/** A page writer's lane in the one run (`words-<key>`): one per page, all at once. */
const wordsLane = (ctx: Ctx, who: string, state: 'waiting' | 'working' | 'done' | 'failed', text?: string) =>
  emit({ type: 'build.agent', id: `words-${who}`, label: `Words: ${ctx.plan.pages.find((p) => p.key === who)?.title ?? who}`, model: model('PLAN'), state, text });
/** A step of the content work, on the lane of whoever did it: a page's writer in the one run, else the content agent. */
const contentLane = (ctx: Ctx, who: string | undefined, text: string) => (who ? wordsLane(ctx, who, 'working', text) : lane('content', 'working', text));

/** At most `n` at once: clip encodes, model renders and depth pictures started by many page writers wait their turn. */
function limiter(n: number) {
  let active = 0;
  const waiting: (() => void)[] = [];
  return async <T>(f: () => Promise<T>): Promise<T> => {
    while (active >= n) await new Promise<void>((r) => waiting.push(r));
    active++;
    try { return await f(); } finally { active--; waiting.shift()?.(); }
  };
}
const encodes = limiter(2);
const renders = limiter(2);
const depthCuts = limiter(2);
/** A site's clips: enough for film where it lands best, few enough to encode while the pages are written. */
const MAX_CLIPS = 6;

/** In the one run a media key belongs to the page that chose it first: another page uses it, or picks another key. */
function claim(ctx: Ctx, ref: string, who: string | undefined): string | null {
  if (!who) return null;
  const owner = ctx.owners.get(ref);
  if (owner && owner !== who) return `${ref} is already this site's (the ${ctx.plan.pages.find((p) => p.key === owner)?.title ?? owner} page chose it): use it as it is, or choose another key.`;
  ctx.owners.set(ref, who);
  return null;
}

/** What an agent is reasoning, as a sentence or two: the live line under its lane. */
const thinking = (agent: string) => (text: string) => emit({ type: 'site.thinking', agent, text: text.slice(-600) });

function savePlan(ctx: Ctx) {
  // home first, always; the rest in the order they were written
  ctx.plan = { ...ctx.plan, pages: [...ctx.plan.pages].sort((a, b) => (a.path === '/' ? -1 : b.path === '/' ? 1 : 0)) };
  writePlan(ctx.slug, ctx.plan);
  emit({ type: 'site.plan', plan: ctx.plan });
}

/* ---------- the tools ---------- */

/** Shows the agent the pictures themselves: its memory of what an id shows is often wrong. */
async function viewPhotos(ctx: Ctx, ids: string[], who?: string) {
  const clean = [...new Set(ids.map((x) => x.trim().replace(/^unsplash:/, '').replace(/^photo-/, '')))].filter((x) => /^[A-Za-z0-9_-]+$/.test(x)).slice(0, PHOTOS_AT_ONCE);
  contentLane(ctx, who, `Looking at ${clean.length} photograph${clean.length === 1 ? '' : 's'}`);
  const shown = await Promise.all(clean.map(async (id) => {
    try {
      const r = await fetch(`https://images.unsplash.com/photo-${id}?w=420&q=55&fm=jpg`, { signal: AbortSignal.timeout(10_000) });
      if (r.status === 404) return [{ type: 'text' as const, text: `unsplash:${id} doesn't exist.` }];
      if (!r.ok) throw new Error(String(r.status));
      ctx.viewed.add(id);
      return [{ type: 'text' as const, text: `unsplash:${id}` }, { type: 'image' as const, data: Buffer.from(await r.arrayBuffer()).toString('base64'), mimeType: 'image/jpeg' }];
    } catch {
      // the network isn't the plan's fault
      ctx.viewed.add(id);
      return [{ type: 'text' as const, text: `unsplash:${id} couldn't be loaded just now: you can't see it, so prefer one you can.` }];
    }
  }));
  return { content: shown.flat(), isError: false };
}

/** The content agent's word to the site's owner, in a first plan: its most notable choice, and what it invented that they must replace. */
const SAY = z.string().optional().describe('One or two sentences, at most 40 words, for the site’s owner: the plan’s most notable choice, and anything you invented that they must replace before the site goes public. Plain words, no page paths.');

/** Whether this site has footage to work with: stock video search, or the person's own clips. */
const footageOn = (slug: string) => videoSearchOn() || ownClips(slug).length > 0;

/** The person's own clips first, then stock clips for a query (with a search key), each shown as a contact sheet. */
async function findVideos(ctx: Ctx, query: string, orientation?: 'landscape' | 'portrait', who?: string) {
  const cinema = ctx.cinema!;
  // the person's own footage first, every search, until it is chosen: with or without stock search
  const own = ownClips(ctx.slug).filter((c) => !cinema.seen.has(c.id));
  if (!videoSearchOn() && !own.length) {
    return reply(ownClips(ctx.slug).length
      ? 'You have seen every clip of the person\'s own, and stock video search isn\'t set up here: choose from those, or make the moment from photographs (parallax-layers).'
      : 'Video search isn\'t set up here. Make the moving moments from photographs instead: parallax-layers.', true);
  }
  contentLane(ctx, who, `Looking for clips: ${query.slice(0, 60)}`);
  let list: Clip[] = [];
  if (videoSearchOn()) {
    try {
      list = await searchClips(query, { orientation, count: 6 });
    } catch (e) {
      if (!own.length) return reply(`The search failed (${(e as Error).message}). Try once more, or make the moment from photographs: parallax-layers.`, true);
    }
  }
  list = [...own, ...list];
  if (!list.length) return reply(`No clips for "${query}": try other words.`);
  // each clip as a contact sheet: six frames across it with timecodes, cuts marked red, its best uncut stretch in green
  const shown = await Promise.all(list.map(async (c) => {
    cinema.seen.set(c.id, c);
    try {
      const { sheet, text } = c.id.startsWith('upload:') ? await tracked(ownSheet(c)) : await tracked(clipSheet(c));
      const whose = c.id.startsWith('upload:') ? ` — THE PERSON'S OWN FOOTAGE ("${c.alt}"): use it where it fits` : c.alt ? ` (tagged: ${c.alt})` : '';
      return [{ type: 'text' as const, text: `${c.id}: ${text}${whose}` }, { type: 'image' as const, data: sheet.toString('base64'), mimeType: 'image/webp' }];
    } catch {
      return [{ type: 'text' as const, text: `${c.id}: ${Math.round(c.duration)} s, ${c.width}×${c.height}${c.alt ? ` (tagged: ${c.alt})` : ''} (its frames couldn't be loaded: you can't see it)` }];
    }
  }));
  return { content: shown.flat(), isError: false };
}

/** A site's cinema look, once, before its clips: the grade every clip is made in, its film, its pace, its type. */
function setCinemaLook(ctx: Ctx, look: unknown) {
  const parsed = cinemaLookSchema.safeParse(look);
  if (!parsed.success) return reply(zodWhy(parsed.error), true);
  const before = ctx.plan.cinema?.grade;
  ctx.plan = { ...ctx.plan, cinema: parsed.data };
  savePlan(ctx);
  lane(ctx.worldBy === 'look' ? 'look' : 'content', 'working', `Chose the film's look: ${parsed.data.grade}, ${parsed.data.pace}`);
  const regrade = before && before !== parsed.data.grade && ctx.cinema!.clips.chosen.size ? ' The clips already chosen were graded in the old look: choose them again to regrade.' : '';
  return reply({ ok: true, look: parsed.data, note: `Every clip you choose from now on is graded ${parsed.data.grade}.${regrade}` });
}

/** A chosen clip as Studio made it: graded frames across it, its phone framing, its poster. */
async function videoFramesTool(ctx: Ctx, key: string) {
  const cinema = ctx.cinema!;
  await cinema.preparing.get(key);
  if (cinema.failed.has(key)) return reply(`video:${key} couldn't be prepared (${cinema.failed.get(key)!.slice(0, 160)}): choose another.`, true);
  const v = readVideos(ctx.slug).find((x) => x.key === key);
  if (!v) return reply(`video:${key} isn't chosen.`, true);
  const dir = path.join(videosDir(ctx.slug), key);
  const { analyse, contactSheet } = await import('./footage.ts');
  try {
    const clip = path.join(dir, v.files.mp4);
    const sheet = await contactSheet(clip, await analyse(clip), { width: 720 });
    const pics: { label: string; data: Buffer; mime: 'image/webp' }[] = [{ label: `video:${key} as made (${v.duration} s, graded ${v.grade ?? 'natural'}${v.loop ? ', looped' : ''})`, data: sheet, mime: 'image/webp' }];
    if (v.files.posterMobile && existsSync(path.join(dir, v.files.posterMobile))) pics.push({ label: 'How a phone frames it (upright, around its subject)', data: readFileSync(path.join(dir, v.files.posterMobile)), mime: 'image/webp' });
    return { content: pics.flatMap((p) => [{ type: 'text' as const, text: p.label }, { type: 'image' as const, data: p.data.toString('base64'), mimeType: p.mime }]), isError: false };
  } catch (e) {
    return reply((e as Error).message, true);
  }
}

/** Joins chosen clips into a reel (a showreel, a montage opening), once they are prepared. */
async function makeReelTool(ctx: Ctx, key: string, clips: string[], transition: 'fade' | 'fadeblack' | 'wipeleft' | 'hblur', alt: string, who?: string) {
  const cinema = ctx.cinema!;
  if (!VIDEO_KEY.test(key)) return reply('The key is short, lower case, with dashes: "reel".', true);
  const keys = clips.map((c) => c.replace(/^video:/, ''));
  if (keys.length < 3 || keys.length > 6) return reply('A reel joins three to six chosen clips.', true);
  const missing = keys.filter((k) => !cinema.clips.chosen.has(k));
  if (missing.length) return reply(`Choose these first: ${missing.map((k) => `video:${k}`).join(', ')}.`, true);
  await Promise.all(keys.map((k) => cinema.preparing.get(k)));
  const owned = claim(ctx, `video:${key}`, who);
  if (owned) return reply(owned, true);
  cinema.clips.chosen.add(key);
  cinema.failed.delete(key);
  const job = tracked(encodes(() => prepareReel(ctx.slug, key, keys, transition, alt.trim() || 'A reel')))
    .then((v) => emit({ type: 'note', text: `Made the reel video:${key} (${v.duration} s)` }))
    .catch((e) => { cinema.failed.set(key, (e as Error).message); cinema.clips.chosen.delete(key); log(`reel ${key}: ${(e as Error).message}`); });
  cinema.preparing.set(key, job);
  contentLane(ctx, who, `Cutting a reel of ${keys.length} clips`);
  return reply({ ok: true, use: `video:${key}` });
}

const luma = (h: string) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); return c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11; };

/** Takes a clip for this site under a key, and starts preparing its files while the plan goes on. */
function chooseVideo(ctx: Ctx, key: string, clip: string, alt: string, scroll = false, window?: { start: number; length?: number }, who?: string) {
  const cinema = ctx.cinema!;
  if (!ctx.plan.cinema) return reply('Set the film\'s look first (set_cinema_look): every clip is graded in it as it is prepared.', true);
  if (!VIDEO_KEY.test(key)) return reply('The key is short, lower case, with dashes: "hero", "kitchen-pass".', true);
  const found = cinema.seen.get(String(clip).trim());
  if (!found) return reply(`You haven't looked at "${clip}": find it with find_videos first, and give its id as shown ("pixabay:123").`, true);
  if (!alt.trim()) return reply('Say what the clip shows, in a plain line (alt).', true);
  if (who && !cinema.clips.chosen.has(key) && cinema.clips.chosen.size >= MAX_CLIPS) return reply(`This site has its ${MAX_CLIPS} clips (${[...cinema.clips.chosen].map((k) => `video:${k}`).join(', ')}): use one of them where film lands best.`, true);
  const owned = claim(ctx, `video:${key}`, who);
  if (owned) return reply(owned, true);
  cinema.clips.chosen.add(key);
  if (scroll) cinema.clips.scroll.add(key); else cinema.clips.scroll.delete(key);
  cinema.failed.delete(key);
  // the duotone takes the site's own darkest and lightest colours (the look's, or the brief's until the look is set)
  const pal = ctx.look?.palette.light;
  const palette = pal ? (luma(pal.ink) < luma(pal.canvas) ? { dark: pal.ink, light: pal.canvas } : { dark: pal.canvas, light: pal.ink }) : undefined;
  const from = found.id.startsWith('upload:') ? { file: found.file, alt: found.alt, source: found.id } : { stock: found };
  const grade = ctx.plan.cinema.grade;
  const job = tracked(encodes(() => prepareVideo(ctx.slug, key, from, { scrub: scroll, alt: alt.trim(), grade, palette, window })))
    .then((v) => emit({ type: 'note', text: `Prepared the clip video:${key} (${v.duration} s)` }))
    .catch((e) => {
      cinema.failed.set(key, (e as Error).message);
      cinema.clips.chosen.delete(key);
      cinema.clips.scroll.delete(key);
      log(`clip ${key}: ${(e as Error).message}`);
    });
  cinema.preparing.set(key, job);
  contentLane(ctx, who, `Chose a clip: ${alt.trim().slice(0, 60)}`);
  return reply({ ok: true, use: `video:${key}`, chosen: [...cinema.clips.chosen] });
}

/** Models for a query from every source Studio has (the person's own first), each shown by its picture. */
async function findModels(ctx: Ctx, query: string, who?: string) {
  const gl = ctx.gl!;
  contentLane(ctx, who, `Looking for 3D models: ${query.slice(0, 60)}`);
  let list: ModelCandidate[];
  try {
    list = await searchModels(query, 8, ctx.slug);
  } catch (e) {
    return reply(`The search failed (${(e as Error).message}). Try once more, or draw the moment in code: scene-3d.`, true);
  }
  if (!list.length) return reply(`No 3D models for "${query}". Try the object's plainer name; for anything else, draw the moment in code with scene-3d.`);
  const shown = await Promise.all(list.map(async (c) => {
    gl.seen.set(c.id, c);
    const facts = [c.polycount ? `${c.polycount.toLocaleString('en')} triangles` : '', c.note ?? '', c.licence === 'own' ? '' : c.licence, c.tags.length ? `tags: ${c.tags.join(', ')}` : ''].filter(Boolean).join('; ');
    const head = { type: 'text' as const, text: `${c.id}: ${c.name}${facts ? ` (${facts})` : ''}` };
    try {
      if (!c.thumb) throw new Error('no picture');
      if (!/^https?:/.test(c.thumb)) return [head, { type: 'image' as const, data: readFileSync(c.thumb).toString('base64'), mimeType: 'image/webp' }];
      const r = await fetch(c.thumb, { signal: AbortSignal.timeout(10_000), headers: { 'User-Agent': 'CodeCraftStudio-SiteBuilder/1.0' } });
      if (!r.ok) throw new Error(String(r.status));
      const type = (r.headers.get('content-type') ?? '').split(';')[0].trim();
      return [head, { type: 'image' as const, data: Buffer.from(await r.arrayBuffer()).toString('base64'), mimeType: ['image/png', 'image/webp'].includes(type) ? type : 'image/jpeg' }];
    } catch {
      return [{ ...head, text: `${head.text} (its picture couldn't be loaded: you can't see it)` }];
    }
  }));
  return { content: shown.flat(), isError: false };
}

const DEPTH_WORLD_LIST = 'landscape (a world drawn in code: mountains, hills, dunes, sea, city, forest, canyon or shapes), diorama (real photos cut into planes: a person, a place), product (a thing taken apart and turned), gallery (pictures in tracks, zooms and shatters), architectural (lines, floors, fly-throughs)';

/** A parallax site's world, once: what its depth is made of. */
function setDepthWorld(ctx: Ctx, world: unknown) {
  const parsed = depthWorldSchema.safeParse(world);
  if (!parsed.success) return reply(zodWhy(parsed.error), true);
  if (parsed.data.world === 'landscape' && !parsed.data.landscape) return reply('A landscape world says what it draws: landscape is one of mountains, hills, dunes, sea, city, forest, canyon, shapes.', true);
  const off = ctx.card && !ctx.editing ? cardWorldProblems(ctx.card, parsed.data) : [];
  if (off.length) return reply(`Not set: ${off.join('; ')}.`, true);
  ctx.plan = { ...ctx.plan, depth: parsed.data };
  savePlan(ctx);
  lane(ctx.worldBy === 'look' ? 'look' : 'content', 'working', `Chose the depth world: ${parsed.data.world}${parsed.data.landscape ? ` (${parsed.data.landscape})` : ''}`);
  return reply({ ok: true, world: parsed.data });
}

/** Prepares a photo for depth: its subject cut out, its planes; shows them, and says if the cut-out can stand in front. */
async function preparePictureTool(ctx: Ctx, key: string, photo: string, alt: string, who?: string) {
  const depth = ctx.depth!;
  if (!PICTURE_KEY.test(key)) return reply('The key is short, lower case, with dashes: "portrait", "harbour".', true);
  const src = photo.trim();
  if (src.startsWith('unsplash:') && !ctx.viewed.has(src.slice(9).replace(/^photo-/, ''))) return reply(`Look at ${src} first (view_photos): you can't prepare a picture you haven't seen.`, true);
  if (!alt.trim()) return reply('Say what the photo shows, in a plain line (alt).', true);
  const owned = claim(ctx, `scene:${key}`, who);
  if (owned) return reply(owned, true);
  contentLane(ctx, who, `Preparing a photo for depth: ${alt.trim().slice(0, 50)}`);
  try {
    const r = await depthCuts(() => preparePictureFor(ctx.slug, key, src, alt.trim(), ctx.assets));
    depth.pictures.prepared.add(key);
    const facts = `scene:${key} is ready: ${r.picture.files.bands.length} planes, the subject covers ${Math.round(r.picture.coverage * 100)}% of the frame.`;
    const verdict = r.problems.length ? `Its cut-out can't stand in front (${r.problems.join('; ')}): use it for depth-scene, photo-depth or a parts-breakdown of its planes, not subject-title.` : 'Its cut-out is clean: it can stand in front of a title (subject-title) or in front of the words of a depth-scene.';
    return { content: [{ type: 'text' as const, text: `${facts} ${verdict} The picture shows: the photo, the cut-out, the background left behind, then the planes far to near.` }, { type: 'image' as const, data: r.sheet.toString('base64'), mimeType: 'image/webp' }], isError: false };
  } catch (e) {
    return reply(`Couldn't prepare it (${(e as Error).message.slice(0, 200)}): try another photo.`, true);
  }
}

/** Takes a model for this site under a key, and starts preparing its GLB while the plan goes on. */
function chooseModel(ctx: Ctx, key: string, id: string, alt: string, who?: string) {
  const gl = ctx.gl!;
  if (!MODEL_KEY.test(key)) return reply('The key is short, lower case, with dashes: "chair", "espresso-cup".', true);
  const found = gl.seen.get(String(id).trim());
  if (!found) return reply(`You haven't looked at "${id}": find it with find_models first, and give its id as shown ("polyhaven:ArmChair_01").`, true);
  if (!alt.trim()) return reply('Say what the model shows, in a plain line (alt).', true);
  const owned = claim(ctx, `model:${key}`, who);
  if (owned) return reply(owned, true);
  gl.models.chosen.add(key);
  gl.failed.delete(key);
  const job = tracked(renders(() => prepareModel(ctx.slug, key, found, { alt: alt.trim() })))
    .then((m) => emit({ type: 'note', text: `Prepared the 3D model model:${key} (${Math.round(m.bytes / 1024)} KB)` }))
    .catch((e) => {
      gl.failed.set(key, (e as Error).message);
      gl.models.chosen.delete(key);
      log(`model ${key}: ${(e as Error).message}`);
    });
  gl.preparing.set(key, job);
  contentLane(ctx, who, `Chose a 3D model: ${alt.trim().slice(0, 60)}`);
  return reply({ ok: true, use: `model:${key}`, chosen: [...gl.models.chosen] });
}

/**
 * Media work in flight (a clip downloaded and encoded, a 3D model fetched, a clip's contact sheet drawn): local work,
 * not Claude, that can take minutes on a busy machine and says nothing meanwhile. Studio stops a plan that is silent
 * for 12 minutes as "Claude stopped answering", which killed two sites waiting on their videos (QA 2026-11-29), so a
 * line goes out every minute while media are being worked on (only then: a Claude that really stops is still caught).
 */
let mediaBusy = 0;
/** The longest a plan waits for its clips and models to be prepared before it counts the rest as failed. */
const MEDIA_PREP_MAX_MS = 10 * 60_000;
function tracked<T>(p: Promise<T>): Promise<T> {
  mediaBusy++;
  return p.finally(() => { mediaBusy--; });
}
setInterval(() => { if (mediaBusy > 0) log(`media: ${mediaBusy} still being prepared`); }, 60_000).unref();

/** Waits for the clips and models being prepared: what failed is said, so another can be chosen. */
async function clipsReady(ctx: Ctx): Promise<string[]> {
  // a clip or model that never finishes (a stuck download or encode) must not hold the site for ever: after the wait,
  // what is still being prepared counts as failed, so the writer chooses another or takes it out (QA 2026-11-29: a gym
  // site's plan waited silently on one clip until Studio stopped it, three times)
  const pending: { k: string; j: Promise<unknown>; kind: 'clip' | 'model' }[] = [
    ...[...(ctx.cinema?.preparing.entries() ?? [])].map(([k, j]) => ({ k, j: Promise.resolve(j) as Promise<unknown>, kind: 'clip' as const })),
    ...[...(ctx.gl?.preparing.entries() ?? [])].map(([k, j]) => ({ k, j: Promise.resolve(j) as Promise<unknown>, kind: 'model' as const })),
  ];
  const done = new Set<string>();
  await Promise.race([Promise.all(pending.map(({ k, j }) => Promise.resolve(j).then(() => done.add(k), () => done.add(k)))), sleep(MEDIA_PREP_MAX_MS)]);
  for (const { k, kind } of pending) {
    if (done.has(k)) continue;
    log(`${kind} ${k}: not ready after ${MEDIA_PREP_MAX_MS / 60_000} minutes, counted as failed`);
    if (kind === 'clip') { ctx.cinema?.failed.set(k, `not ready after ${MEDIA_PREP_MAX_MS / 60_000} minutes`); ctx.cinema?.clips.chosen.delete(k); ctx.cinema?.preparing.delete(k); }
    else { ctx.gl?.failed.set(k, `not ready after ${MEDIA_PREP_MAX_MS / 60_000} minutes`); ctx.gl?.models.chosen.delete(k); ctx.gl?.preparing.delete(k); }
  }
  return [
    ...[...(ctx.cinema?.failed ?? [])].map(([k, why]) => `the clip video:${k} couldn't be prepared (${why.slice(0, 120)}): choose another, or take it out`),
    ...[...(ctx.gl?.failed ?? [])].map(([k, why]) => `the 3D model model:${k} couldn't be prepared (${why.slice(0, 120)}): choose another, or draw it in code`),
  ];
}
/** The chosen clips, models and prepared photos, as planProblems takes them: only for a site of that style. */
const chosenMedia = (ctx: Ctx): [string[] | undefined, string[] | undefined, string[] | undefined] => [ctx.cinema ? [...ctx.cinema.clips.chosen] : undefined, ctx.gl ? [...ctx.gl.models.chosen] : undefined, ctx.depth ? [...ctx.depth.pictures.prepared] : undefined];

/** The film's look and the depth world: set once a site, by whoever `ctx.worldBy` names. */
function worldTools(ctx: Ctx): AnyTool[] {
  return [
    ...(ctx.cinema ? [def(tool('set_cinema_look', 'Sets the film\'s look, once, before choosing clips: grade (natural, warm, cool, teal-orange, bleach, noir, duotone in the site\'s own colours), film { grain, vignette, letterbox }, pace (slow or cut), type (display, subtitles, credits), and why.', { look: OBJECT }, async ({ look }) => setCinemaLook(ctx, look)))] : []),
    ...(ctx.depth ? [def(tool('set_depth_world', `Sets what this parallax site's depth is made of, once, before its pages: world (${DEPTH_WORLD_LIST}), and for a drawn world its landscape and finish, the hour, the camera, the atmosphere and how pictures open (reveal). Say why in a line.`, { world: OBJECT }, async ({ world }) => setDepthWorld(ctx, world)))] : []),
  ];
}

/** `who`: the page writer these are for, in the one run (media keys are claimed, steps shown on its lane). */
/** `onSay`: a first plan's `done` takes `say` too (a change to the plan already has its own line in the thread). */
function contentTools(ctx: Ctx, opts: { onDone: (summary: string) => void; onSay?: (say: string | undefined) => void; who?: string }): AnyTool[] {
  const who = opts.who;
  /** `done`: refused while the plan has problems; a first plan's takes `say` too. */
  const finish = async (summary: string, say?: string) => {
    const problems = [...await clipsReady(ctx), ...planProblems(ctx.plan, ctx.assets.map((a) => a.key), ...chosenMedia(ctx)), ...(ctx.worldBy === 'content' && ctx.cinema && footageOn(ctx.slug) && !ctx.plan.cinema ? ['this cinematic site has no look yet: set_cinema_look'] : []), ...(ctx.worldBy === 'content' && ctx.depth && !ctx.plan.depth ? ['this parallax site has no world yet: set_depth_world'] : [])];
    // a page of the brief left out is told once: the agent may have folded it into another on purpose
    const missing = ctx.editing || ctx.missingToldOnce ? [] : ctx.brief.pages.filter((p) => !ctx.plan.pages.some((x) => x.key === p.key || x.path === p.path)).map((p) => p.title);
    if (missing.length) ctx.missingToldOnce = true;
    const unplaced = ctx.plan.forms.filter((f) => !ctx.plan.pages.some((p) => p.sections.some((s) => s.copy.form === f.key))).map((f) => f.title);
    // few pictures are told once, and only where the family leads with them: there may be none that fit, and the site still has to get made
    const needsPictures = !ctx.editing && !ctx.picturesToldOnce && ctx.family?.photos === 'lead' && ctx.brief.design.imagery === 'photography';
    const pictures = needsPictures ? new Set(ctx.plan.pages.flatMap((p) => p.sections.flatMap((s) => s.media))).size : 0;
    const thin = needsPictures && pictures < 3;
    if (thin) ctx.picturesToldOnce = true;
    const all = [...problems, ...missing.map((t) => `the brief's page "${t}" isn't in the plan: put it, or call done again if another page covers it`), ...unplaced.map((t) => `the form "${t}" isn't on any page`), ...(thin ? [`the whole site has ${pictures} picture${pictures === 1 ? '' : 's'}, and this design family leads with pictures: look for more that truly fit, or call done again if there are none`] : [])];
    if (all.length) return reply(`Not finished: ${all.slice(0, 8).join('; ')}`, true);
    ctx.contentDone = true;
    opts.onDone(summary);
    opts.onSay?.(say);
    return reply('ok — finished; stop here.');
  };
  const DONE = 'Finish: a one-line summary. Refused while the plan has unresolved problems.';
  const done = opts.onSay
    ? def(tool('done', DONE, { summary: z.string(), say: SAY }, async ({ summary, say }) => finish(summary, say)))
    : def(tool('done', DONE, { summary: z.string() }, async ({ summary }) => finish(summary)));
  const cinematic: AnyTool[] = ctx.cinema ? [
    def(tool('find_videos', 'Shows the person\'s own clips first, then searches stock video, and shows you each clip as a contact sheet: six frames across it with timecodes, the frames just after a cut marked red, its best uncut stretch outlined green, and a line on how it moves. A clip you haven\'t seen can\'t be chosen.', { query: z.string(), orientation: z.enum(['landscape', 'portrait']).optional() }, async ({ query, orientation }) => findVideos(ctx, query, orientation, who))),
    def(tool('choose_video', 'Takes a clip you looked at for this site, as video:<key>: Studio cuts it to its best uncut seconds (or `window`: { start, length } in seconds), grades it in the site\'s look, loops it, frames it for phones. scroll: true for the clip a scroll-video plays.', { key: z.string(), clip: z.string(), alt: z.string(), scroll: z.boolean().optional(), window: z.object({ start: z.number(), length: z.number().optional() }).optional() }, async ({ key, clip, alt, scroll, window }) => chooseVideo(ctx, key, clip, alt, scroll, window, who))),
    def(tool('video_frames', 'Shows a chosen clip as Studio made it (graded, cut, looped), and how a phone frames it. Waits for it to be ready.', { key: z.string() }, async ({ key }) => videoFramesTool(ctx, key))),
    def(tool('make_reel', 'Joins three to six chosen clips into one reel (for a video-reel opening or the gallery\'s showreel), with a transition: fade, fadeblack (a dip to black), wipeleft, hblur (a whip pan).', { key: z.string(), clips: z.array(z.string()), transition: z.enum(['fade', 'fadeblack', 'wipeleft', 'hblur']), alt: z.string() }, async ({ key, clips, transition, alt }) => makeReelTool(ctx, key, clips, transition, alt, who))),
  ] : [];
  const depth: AnyTool[] = ctx.depth ? [
    def(tool('prepare_picture', 'Prepares a photo for depth, as scene:<key>: Studio finds its subject and its depth, cuts the subject out and slices the rest into planes (about twenty seconds). Shows you the photo, the cut-out, the background left behind and the planes, and says whether the cut-out is clean enough to stand in front (subject-title needs that). The photo is unsplash:<id> you have viewed, or asset:<key>.', { key: z.string(), photo: z.string(), alt: z.string() }, async ({ key, photo, alt }) => preparePictureTool(ctx, key, photo, alt, who))),
  ] : [];
  // a library's own model, taken and shown as it is
  const models: AnyTool[] = ctx.gl ? [
    def(tool('find_models', `Searches 3D models and shows you each one: the business's own uploads first, then curated product models (a sneaker, sofas, chairs, lamps), Poly Haven's free models (furniture, cameras, props, food, plants, tools, lighting)${sketchfabOn() ? ' and Sketchfab' : ''}. A model you haven't seen can't be chosen.`, { query: z.string() }, async ({ query }) => findModels(ctx, query, who))),
    def(tool('choose_model', 'Takes a 3D model you looked at for this site, as model:<key>. It is shown live, as it is.', { key: z.string(), id: z.string(), alt: z.string() }, async ({ key, id, alt }) => chooseModel(ctx, key, id, alt, who))),
  ] : [];
  return [
    ...(ctx.worldBy === 'content' ? worldTools(ctx) : []),
    ...cinematic,
    ...models,
    ...depth,
    def(tool('view_photos', `Shows you Unsplash photographs by id, up to ${PHOTOS_AT_ONCE} at once, so you can see what they really show. A picture you haven't seen can't go in a page.`, { ids: z.array(z.string()) }, async ({ ids }) => viewPhotos(ctx, ids, who))),
    def(tool('set_shell', 'The navigation, footer and forms. Call it before the pages.', { shell: OBJECT }, async ({ shell }) => {
      const parsed = sitePlanSchema.pick({ nav: true, footer: true, forms: true }).safeParse(shell);
      if (!parsed.success) return reply(zodWhy(parsed.error), true);
      const known = recipients(ctx.brief);
      const bad = parsed.data.forms.filter((f) => f.sendTo.trim() && !known.has(f.sendTo.trim().toLowerCase()));
      if (bad.length) return reply(`${bad.map((f) => f.title).join(', ')}: a form may only send to an address the person gave (${[...known].join(', ') || 'none yet'}).`, true);
      ctx.plan = { ...ctx.plan, ...parsed.data };
      savePlan(ctx);
      return reply({ ok: true });
    })),
    def(tool('put_page', 'Adds a page, or replaces the page with the same key: all its sections and words.', { page: OBJECT }, async ({ page }) => {
      const parsed = planPageSchema.safeParse(page);
      if (!parsed.success) return reply(zodWhy(parsed.error), true);
      const problems = [...await pageProblems(parsed.data, ctx.plan, ctx.assets, ctx.family, ctx.viewed, !!ctx.reference, ctx.reference ? allowedLinks(ctx) : undefined, { styles: ctx.styles, clips: ctx.cinema?.clips, models: ctx.gl?.models, pictures: ctx.depth?.pictures }), ...parsed.data.sections.flatMap((s) => chartFactProblems(s, JSON.stringify(ctx.brief))), ...shaderProblems(parsed.data.sections, ctx.brief), ...structureProblems(parsed.data, ctx), ...ownKitProblems(parsed.data, ctx)];
      if (problems.length) return reply(`Not saved. ${problems.slice(0, 8).join('; ')}`, true);
      const at = ctx.plan.pages.findIndex((x) => x.key === parsed.data.key);
      const pages = [...ctx.plan.pages];
      const before = at === -1 ? null : pages[at];
      const next = keepLayout(parsed.data, before);
      if (at === -1) pages.push(next); else pages[at] = next;
      ctx.plan = { ...ctx.plan, pages };
      savePlan(ctx);
      recordOpening(next, ctx);
      lane('content', 'working', `Wrote ${next.title}`);
      compose(ctx, next.key);
      return reply({ ok: true, pages: pages.map((x) => x.key) });
    })),
    def(tool('remove_page', 'Drops a page.', { key: z.string() }, async ({ key }) => {
      const pages = ctx.plan.pages.filter((x) => x.key !== key);
      if (pages.length === ctx.plan.pages.length) return reply(`There is no page "${key}"`, true);
      ctx.plan = { ...ctx.plan, pages };
      savePlan(ctx);
      return reply({ ok: true, pages: pages.map((x) => x.key) });
    })),
    done,
  ];
}

function lookTools(ctx: Ctx, onDone: (summary: string) => void, opts: { withDone?: boolean } = {}): AnyTool[] {
  const accept = (raw: unknown) => {
    const parsed = siteLookSchema.safeParse(raw);
    if (!parsed.success) return reply(zodWhy(parsed.error), true);
    const problems = lookProblems(parsed.data, ctx.slug, ctx.brief, ctx.assets, ctx.editing ? null : ctx.family, ctx.editing ? null : ctx.card);
    if (problems.length) {
      // keep it, so adjust_look can fix exactly these
      ctx.look = parsed.data;
      return reply(`Problems: ${problems.slice(0, 8).join('; ')}. Fix them with adjust_look.`, true);
    }
    ctx.look = parsed.data;
    writeLook(ctx.slug, parsed.data);
    emit({ type: 'site.look', look: parsed.data });
    lane('look', 'working', parsed.data.summary);
    // the language is what composers work from: every page written so far can start
    for (const p of ctx.plan.pages) compose(ctx, p.key);
    return reply({ ok: true });
  };
  const tools: AnyTool[] = [
    def(tool('set_look', 'The whole look.', { look: OBJECT }, async ({ look }) => accept({ v: 1, ...look }))),
    def(tool('adjust_look', 'Changes to the look, merged into it: only the keys that change.', { changes: OBJECT }, async ({ changes }) => {
      if (!ctx.look) return reply('There is no look yet: call set_look first.', true);
      return accept(deepMerge(ctx.look, changes));
    })),
  ];
  if (opts.withDone !== false) {
    if (ctx.worldBy === 'look') tools.push(...worldTools(ctx));
    tools.push(def(tool('put_piece', `A signature piece: one small, real component every writer will import (at most ${MAX_PIECES}). Checked at once against the kit; a refusal says why.`, { name: z.string(), code: z.string() }, async ({ name, code }) => putPiece(ctx, name, code))));
    tools.push(def(tool('set_chrome', 'How the header and footer are composed: a few sentences each.', { header: z.string(), footer: z.string() }, async ({ header, footer }) => {
      if (header.trim().length < 30 || footer.trim().length < 30) return reply('Say how each is composed, in a sentence or two at least.', true);
      ctx.plan = { ...ctx.plan, chrome: { header: header.trim(), footer: footer.trim() } };
      savePlan(ctx);
      return reply({ ok: true });
    })));
    tools.push(def(tool('done', 'Finish: one line about the look. Refused until the look, the pieces and the header and footer are in.', { summary: z.string() }, async ({ summary }) => {
      if (!readLook(ctx.slug) || !ctx.look || lookProblems(ctx.look, ctx.slug, ctx.brief, ctx.assets, ctx.family, ctx.card).length) return reply('The look hasn’t passed yet.', true);
      const reuse = ctx.reuse;
      const sameIdea = !!reuse && !!reuse.oldIdea && ctx.look.language.trim().split(/(?<=[.!?])\s/)[0] === reuse.oldIdea;
      const missing = [
        !ctx.look.language.trim() && 'the design language (look.language, through adjust_look)',
        sameIdea && 'the first sentence of the design language is still the other organisation\'s idea: write this one\'s (adjust_look)',
        ctx.pieces.size < 2 && 'at least two signature pieces (put_piece)',
        ctx.card?.mark !== 'none' && !!reuse && reuse.ideaBefore !== null && ctx.pieces.get(IDEA_FILE) === reuse.ideaBefore && 'the idea piece is still the other organisation\'s: put_piece idea-mark with this one\'s idea, keeping its props',
        ctx.card?.mark !== 'none' && !!reuse && reuse.ideaBefore === null && !ctx.pieces.has(IDEA_FILE) && 'the first signature piece draws the idea: put_piece idea-mark, exporting IdeaMark',
        !ctx.plan.chrome.header && 'the header and footer directions (set_chrome)',
        ctx.worldBy === 'look' && ctx.cinema && footageOn(ctx.slug) && !ctx.plan.cinema && 'the film\'s look (set_cinema_look)',
        ctx.worldBy === 'look' && ctx.depth && !ctx.plan.depth && 'the depth world (set_depth_world)',
      ].filter(Boolean);
      if (missing.length) return reply(`Not finished: ${missing.join('; ')}`, true);
      ctx.lookDone = true;
      onDone(summary);
      return reply('ok — finished; stop here.');
    })));
  }
  return tools;
}

/* ---------- signature pieces: real code, checked against the kit before any page exists ---------- */

const piecesDir = (slug: string) => path.join(specDir(slug), 'pieces');

async function putPiece(ctx: Ctx, name: string, code: string) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) return reply('The name is the file name in kebab-case, without .tsx: "section-heading".', true);
  const file = `${name}.tsx`;
  if (!ctx.pieces.has(file) && ctx.pieces.size >= MAX_PIECES) return reply(`${MAX_PIECES} pieces is the limit: replace one, or finish.`, true);
  ctx.check ??= { ...(await loadCheckContext(ctx.assets.map((a) => a.key), checkOptions(ctx.slug, ctx.brief))), design: designRules(ctx.family) };
  ctx.types ??= new LiveTypes(KIT_DIR);
  const rel = `src/components/${file}`;
  const r = checkFile(rel, code, ctx.check);
  if (!r.ok) return reply(`Not saved. ${r.reasons.slice(0, 6).join(' ')}`, true);
  // left in the compiler's memory, so a later piece can import this one: and put back as it was if it is refused
  const before = ctx.pieces.get(file);
  const undo = () => { if (before === undefined) ctx.types!.forget(rel); else ctx.types!.check(rel, before); };
  const errors = ctx.types.check(rel, r.code);
  if (errors.length) { undo(); return reply(`Not saved. Type errors: ${errors.join('; ')}`, true); }
  // replacing a piece must not break the pieces that import it: that would only be found when the site is built
  if (before !== undefined) {
    const users = new RegExp(`@/components/${name}['"]`);
    const broken = [...ctx.pieces].filter(([other, text]) => other !== file && users.test(text)).flatMap(([other, text]) => ctx.types!.check(`src/components/${other}`, text).slice(0, 2).map((e) => `${other}: ${e}`));
    if (broken.length) { undo(); return reply(`Not saved. It breaks the pieces that import it (${broken.join('; ')}). Keep the props and exports they use.`, true); }
  }
  mkdirSync(piecesDir(ctx.slug), { recursive: true });
  writeFileSync(path.join(piecesDir(ctx.slug), file), r.code);
  ctx.pieces.set(file, r.code);
  lane('look', 'working', `Wrote its signature piece ${name}`);
  return reply(r.fixed.length ? { ok: true, repaired: r.fixed } : { ok: true });
}

/* ---------- composers: every section's layout, decided here so that writers only implement it ---------- */

// (a section's `asks` tags count only where it has any, so pages planned before asks keep their hash)
const wordsOf = (p: PlanPage) => createHash('sha1').update(JSON.stringify([p.title, p.sections.map((s) => [s.id, s.kind, s.intent, s.heading, s.copy, s.media, s.motion, ...(s.asks?.length ? [s.asks] : [])])])).digest('hex').slice(0, 16);

/* ---------- the kit pieces each section is built with (its `kit`): named by its composer, from the kit's digest ---------- */

/** The family's way of showing lists, which decides the ready-made sections this site can use (none for a site rebuilt as it is). */
const kitLists = (ctx: Ctx): ListStyle | undefined => (ctx.direction && ctx.direction.from !== 'site' ? (fingerprintOf(ctx.direction).lists as ListStyle) : undefined);

/** The kit, by the job each piece does, for this site's styles and business: for a composer, or a page writer and the content agent. */
const siteKitDigest = (ctx: Ctx, f: DigestFor) => kitDigest(ctx.brief, { for: f, styles: ctx.styles, assets: ctx.assets, lists: kitLists(ctx) });

/**
 * A page as put by the words' planners: the layout a composer already decided for a section (composition, tone, block, kit) stays
 * unless the section brings its own; a `kit` comes only with a composition (the composer's, or an edit's), never with the words alone.
 */
function keepLayout(page: PlanPage, before: PlanPage | null | undefined): PlanPage {
  return { ...page, sections: page.sections.map((s) => {
    if (s.composition) return s;
    const { kit: _kit, ...plain } = s;
    const old = before?.sections.find((x) => x.id === s.id);
    return old ? { ...plain, composition: old.composition, tone: old.tone, ...(old.block ? { block: old.block } : {}), ...(old.kit?.length ? { kit: old.kit } : {}) } : plain;
  }) };
}

/** A section put with its own composition and kit (an edit): its kit is checked as a composer's is. */
function ownKitProblems(page: PlanPage, ctx: Ctx): string[] {
  return page.sections.filter((s) => s.composition && s.kit?.length).flatMap((s) => checkKit(s.kit, s, { styles: ctx.styles, brief: ctx.brief, lists: kitLists(ctx), signatures: signatureNames(ctx) }).problems.map((w) => `"${s.id}": ${w}`));
}
const composedFile = (slug: string) => path.join(specDir(slug), 'composed.json');
const readComposed = (slug: string): Record<string, string> => { try { return JSON.parse(readFileSync(composedFile(slug), 'utf8')); } catch { return {}; } };

/** Starts this page's composer if its words changed and the language exists. A composer already at work runs again after. */
function compose(ctx: Ctx, key: string) {
  const page = ctx.plan.pages.find((p) => p.key === key);
  // a page with no words yet has nothing to lay out (its writer starts its composer when it puts the page)
  if (!page || !page.sections.length || !ctx.look?.language.trim()) return;
  if (ctx.composed[key] === wordsOf(page)) { handOff(ctx, key); return; }
  if (ctx.composing.has(key)) { ctx.recompose.add(key); return; }
  const job = composer(ctx, key)
    // not fatal: that section's writer decides the layout itself
    .catch((e) => { if (!costStopped()) log(`composer ${key}: ${(e as Error).message}`); })
    .finally(() => {
      ctx.composing.delete(key);
      if (ctx.recompose.delete(key)) compose(ctx, key);
      else handOff(ctx, key);
    });
  ctx.composing.set(key, job);
}

/**
 * The one run: a page with its words, and its layout unless its composer failed, goes to the Build
 * (`pages/<key>.json` = { v, page }, written whole). A newer version only when the page changed.
 */
function handOff(ctx: Ctx, key: string, part?: { page: PlanPage; waiting: string[] }) {
  const h = ctx.handoff;
  const page = part?.page ?? ctx.plan.pages.find((p) => p.key === key);
  if (!h || !page?.sections.length) return;
  // `waiting`: sections whose layout is still being decided (a composer's refused ones): the Build writes the others now and these when they come
  const waiting = part?.waiting.length ? part.waiting : undefined;
  const sig = createHash('sha1').update(JSON.stringify([page, waiting ?? null])).digest('hex');
  if (h.sent[key] === sig) return;
  h.sent[key] = sig;
  h.versions[key] = (h.versions[key] ?? 0) + 1;
  writeAtomic(path.join(h.dir, 'pages', `${key}.json`), JSON.stringify({ v: h.versions[key], page, ...(waiting ? { waiting } : {}) }));
}

async function composersFinished(ctx: Ctx) {
  while (ctx.composing.size) await Promise.all(ctx.composing.values());
}

/** The signature pieces with the props each takes, so a block can draw its heading with one. */
function pieceSignatures(ctx: Ctx): string {
  return [...ctx.pieces.entries()].map(([file, code]) => {
    const exports = [...code.matchAll(/export\s+(?:function|const)\s+([A-Z]\w*)\s*(?:=\s*)?\(?\s*\{([^}]*)\}/g)].map((m) => `${m[1]}({ ${m[2].replace(/\s+/g, ' ').replace(/=[^,]+/g, '').trim()} })`);
    return `- ${file.replace(/\.tsx$/, '')}: ${exports.join(', ') || 'see the language'}`;
  }).join('\n');
}

/** The composers' catalog: only what suits this site's way of showing lists. */
function blocksPrompt(ctx: Ctx): string {
  const lists = fingerprintOf(ctx.direction!).lists;
  const charts = Object.entries(CHART_ADAPTERS).map(([type, a]) => `- \`${type}\`: ${a.shape.rows}`).join('\n');
  return `${prompt('plan-compose-blocks.md')}${blockCatalogText(lists)}\n\n### What each chart's copy.data holds\n${charts}\nA sankey is never on the accent tone.\n`;
}

/** A design language whose device is carried through every section (a line, snapped tabs, a frame): a plain block reads as foreign there. */
export const deviceLed = (language: string): boolean =>
  /\b(?:runs?|running|threads?|carried|carries|repeats?)\s+(?:down|through|along|across)\b|\bsnap(?:s|ped)?\b|\bnotch(?:es|ed)?\b|\b(?:every|each)\s+section\b[^.]{0,80}\b(?:carries|has|wears|opens with|holds|shares)\b/i.test(language);

/** Can this section be this block on this site? Its words, the family's list style, the family's rules on what it would draw. */
async function blockChoiceProblems(ctx: Ctx, page: PlanPage, s: PlanSection, raw: unknown): Promise<{ block: PlanBlock | null; problems: string[] }> {
  const parsed = planBlockSchema.safeParse(raw);
  if (!parsed.success) return { block: null, problems: [`the block: ${zodWhy(parsed.error)}`] };
  const block = parsed.data;
  const f = fingerprintOf(ctx.direction!);
  const problems = blockProblems(block, s, f.lists as Parameters<typeof blockProblems>[2]);
  const first = page.sections[0]?.id === s.id;
  if (first && page.path === '/') problems.push('the home page\'s opening is written: give it a composition');
  for (const [slot, piece] of Object.entries(block.pieces ?? {})) {
    const code = piece ? ctx.pieces.get(`${piece.file}.tsx`) : undefined;
    if (!piece) continue;
    if (!code) problems.push(`there is no signature piece "${piece.file}"`);
    else if (!new RegExp(`export\\s+(?:function|const)\\s+${piece.name}\\b`).test(code)) problems.push(`${piece.file} doesn't export ${piece.name}`);
    else if (!new RegExp(`\\b${piece.text}\\b`).test(code)) problems.push(`${piece.name} has no prop "${piece.text}"`);
    if (slot === 'heading' && first) problems.push('the first section of a page holds its h1: use the plain heading there, or write it');
  }
  if (ctx.look && deviceLed(ctx.look.language) && ctx.pieces.size && !block.pieces?.heading && !block.classes?.inner && !block.classes?.outer) {
    problems.push('this design language carries a device through its sections: the block must carry it too (`pieces.heading` with a signature piece, or `classes.inner`/`classes.outer`), or be written');
  }
  if (block.el === 'ChartBlock') {
    if (!block.chart) problems.push(`a ChartBlock needs \`chart\` (${Object.keys(CHART_ADAPTERS).join(', ')})`);
    else {
      const wrong = chartProblem(block.chart, s.copy.data as ChartRow[] | undefined);
      if (wrong) problems.push(wrong);
      if (block.chart === 'sankey' && s.tone === 'accent') problems.push('a sankey\'s labels can\'t read on the accent tone: choose another tone');
    }
    problems.push(...chartFactProblems(s, JSON.stringify(ctx.brief)));
  }
  if (problems.length) return { block, problems };
  // what it would draw goes through the same check as anything a writer writes, under this family's rules
  ctx.check ??= { ...(await loadCheckContext(ctx.assets.map((a) => a.key), checkOptions(ctx.slug, ctx.brief))), design: designRules(ctx.family) };
  const r = checkFile(sectionFile(page.key, s.id), blockSectionSource(block, s, ctx.plan, ctx.look, f, first), ctx.check);
  return { block, problems: r.ok ? [] : r.reasons.slice(0, 3).map((why) => `${block.el} "${block.variant ?? ''}" can't be used here: ${why}`) };
}

async function composer(ctx: Ctx, key: string) {
  const first = ctx.plan.pages.find((p) => p.key === key)!;
  const id = `compose-${key}`;
  const say = (state: 'working' | 'done' | 'failed', text: string) => emit({ type: 'build.agent', id, label: `Layout: ${first.title}`, model: model('PLAN'), state, text });
  const words = wordsOf(first);
  let finished = false;
  // the sections of an answer that passed, kept across refusals: a refusal names only the sections it is about, the composer sends only those again,
  // and the ones kept go to their writers at once (handOff with the rest waiting). A refusal cost every section written out again, and the whole
  // page waited for it (2026-12-02: three refusals of one section held a page's four writers back 35 s)
  const accepted = new Map<string, { id: string; composition?: string; tone: string; kit?: string[]; block?: Record<string, unknown> }>();
  const useBlocks = blocksOn(ctx.brief) && !!ctx.direction;
  // `kit`: the pieces each section is built with (2026-11-27); a z.object would drop it unless it is named here
  const kit = z.array(z.string()).optional().describe(`The kit pieces this section is built with: up to ${KIT_MAX} export names from <kit_pieces>, or none`);
  const shape = useBlocks
    ? { id: z.string(), composition: z.string().optional(), tone: z.string(), kit, block: z.record(z.string(), z.unknown()).optional() }
    : { id: z.string(), composition: z.string(), tone: z.string(), kit };
  const set = def(tool('set_composition', useBlocks ? 'Every section\'s tone, and its composition (with the kit pieces it is built with) or a ready-made block.' : 'Every section\'s composition, tone and the kit pieces it is built with.', { sections: z.array(z.object(shape)) }, async ({ sections }) => {
    const page = ctx.plan.pages.find((p) => p.key === key);
    if (!page) { finished = true; return reply('That page is gone: stop here.'); }
    const sent = sections as { id: string; composition?: string; tone: string; kit?: string[]; block?: Record<string, unknown> }[];
    const list = [...[...accepted.values()].filter((a) => !sent.some((x) => x.id === a.id) && page.sections.some((s) => s.id === a.id)), ...sent];
    const problems: string[] = [];
    const chosen = new Map<string, PlanBlock>();
    const kits = new Map<string, string[]>();
    for (const s of page.sections) if (!list.some((x) => x.id === s.id)) problems.push(`"${s.id}" is missing`);
    for (const x of list) {
      if (!(SECTION_TONES as readonly string[]).includes(x.tone)) problems.push(`"${x.id}": no tone "${x.tone}" (${SECTION_TONES.join(', ')})`);
      else if (ctx.family && !ctx.family.tones.includes(x.tone as Family['tones'][number]) && !page.sections.find((s) => s.id === x.id)?.motion.some((m) => { const st = styleOfEffect(m); return st !== null && ctx.styles.includes(st); })) problems.push(`"${x.id}": this design family doesn't use the tone "${x.tone}" (${ctx.family.tones.join(', ')})`);
      if (useBlocks && x.block) {
        const section = page.sections.find((s) => s.id === x.id);
        if (!section) { problems.push(`"${x.id}" isn't a section of this page`); continue; }
        const own = section.motion.map(styleOfEffect).find((st) => st !== null);
        if (own) { problems.push(`"${x.id}": a section with a ${STYLES[own].label} piece is never a ready-made block: give it a composition`); continue; }
        const wrong = await blockChoiceProblems(ctx, page, { ...section, tone: x.tone as PlanSection['tone'] }, x.block);
        if (wrong.problems.length) problems.push(...wrong.problems.map((w) => `"${x.id}": ${w}`));
        else if (wrong.block) chosen.set(x.id, wrong.block);
        continue;
      }
      const composition = x.composition ?? '';
      for (const r of designRules(ctx.family)) if (!r.must && !r.files && r.re.test(composition)) problems.push(`"${x.id}": ${r.why}`);
      // the home page opens with the card's Opening layout (unless its first section is a film, depth or 3D moment)
      const sectionNow = page.sections.find((s) => s.id === x.id);
      const styled = !!sectionNow?.motion.some((m) => { const st = styleOfEffect(m); return st !== null && ctx.styles.includes(st); });
      if (ctx.card?.opening && page.path === '/' && page.sections[0]?.id === x.id && !styled && !(x.kit ?? []).includes('HomeOpening')) problems.push(`"${x.id}": this home page opens with the kit's HomeOpening, layout="${ctx.card.opening}" (the variety card): name HomeOpening in its kit and say the layout in the composition`);
      // where the drawn mark may appear (variety card): never above a page's first heading unless the card puts it there
      const mark = ctx.card?.mark;
      if (mark && /\bIdeaMark\b|idea[- ]mark/i.test(composition)) {
        const first = page.sections[0]?.id === x.id;
        if (mark === 'none' || mark === 'logo') problems.push(`"${x.id}": ${MARKS[mark]}: leave IdeaMark out of the composition`);
        else if (first && mark !== 'over-heading' && mark !== 'opening-large') problems.push(`"${x.id}": on this site ${MARKS[mark]}, so it doesn't open a page: leave IdeaMark out of this first section`);
      }
      if (composition.trim().length < 60) problems.push(`"${x.id}": decide the layout, in two or three sentences`);
      // long enough for anything worth saying: a refusal costs a whole page's compositions written out again
      if (composition.length > 1400) problems.push(`"${x.id}": ${composition.length} characters: keep it to three sentences`);
      const section = page.sections.find((s) => s.id === x.id);
      if (section && x.kit?.length) {
        const k = checkKit(x.kit, { ...section, tone: x.tone as PlanSection['tone'] }, { styles: ctx.styles, brief: ctx.brief, lists: kitLists(ctx), signatures: signatureNames(ctx) });
        problems.push(...k.problems.map((w) => `"${x.id}": ${w}`));
        if (k.kit.length) kits.set(x.id, k.kit);
      }
    }
    if (ctx.look && deviceLed(ctx.look.language) && page.sections.length >= 4 && chosen.size > Math.floor(page.sections.length / 3)) problems.push(`this design language carries a device through its sections: at most ${Math.floor(page.sections.length / 3)} of this page's ${page.sections.length} sections can be ready-made; write the rest`);
    if (page.sections.length >= 3 && page.sections.every((s) => chosen.has(s.id))) problems.push('every section on this page is ready-made: its strongest moment needs a composition');
    // the page was put again while this composer worked: its words changed, and it is composed again after this
    const current = ctx.plan.pages.find((p) => p.key === key);
    if (!current || wordsOf(current) !== words) { finished = true; return reply('This page changed while you worked: stop here, it is composed again.'); }
    const compose1 = (s: PlanSection): PlanSection => {
      const x = list.find((y) => y.id === s.id)!;
      const { block: _old, kit: _oldKit, ...rest } = s;
      const block = chosen.get(s.id);
      const pieces = block ? undefined : kits.get(s.id);
      return { ...rest, tone: x.tone as PlanSection['tone'], composition: block ? blockAsComposition(block, { ...s, tone: x.tone as PlanSection['tone'] }) : (x.composition ?? '').trim(), ...(block ? { block } : {}), ...(pieces?.length ? { kit: pieces } : {}) };
    };
    if (problems.length) {
      // a problem that names its section ("id": …) holds back that section alone; one about the whole page holds back every section not yet kept
      const named = new Set(problems.map((w) => /^"([^"]+)"/.exec(w)?.[1]).filter((x): x is string => !!x));
      const whole = problems.some((w) => !/^"[^"]+"/.test(w));
      const good = whole ? [] : list.filter((x) => !named.has(x.id) && page.sections.some((s) => s.id === x.id));
      for (const x of good) accepted.set(x.id, x);
      const left = page.sections.filter((s) => !accepted.has(s.id)).map((s) => s.id);
      if (accepted.size && ctx.handoff) handOff(ctx, key, { page: { ...current, sections: current.sections.map((s) => (accepted.has(s.id) ? compose1(s) : s)) }, waiting: left });
      return reply(`${good.length ? `Kept ${good.map((x) => `"${x.id}"`).join(', ')}. ` : ''}Not saved: ${problems.slice(0, 8).join('; ')}${accepted.size ? `. Send set_composition again with only ${left.map((x) => `"${x}"`).join(', ')}: the sections kept stay as they are.` : ''}`, true);
    }
    const pages = ctx.plan.pages.map((p) => (p.key !== key ? p : { ...p, sections: p.sections.map((s) => {
      const x = list.find((y) => y.id === s.id)!;
      const { block: _old, kit: _oldKit, ...rest } = s;
      const block = chosen.get(s.id);
      // a ready-made block is the section itself: it is drawn with no writer, so it names no kit
      const pieces = block ? undefined : kits.get(s.id);
      return { ...rest, tone: x.tone as PlanPage['sections'][number]['tone'], composition: block ? blockAsComposition(block, { ...s, tone: x.tone as PlanSection['tone'] }) : (x.composition ?? '').trim(), ...(block ? { block } : {}), ...(pieces?.length ? { kit: pieces } : {}) };
    }) }));
    // what the person asked for (STUDIO_ASKS): a tagged section not built with its ask's piece gets it here when its words fit it, and is logged when they don't
    const asked = asksOn() ? settleAskPieces(pages.find((p) => p.key === key)!, ctx.brief, { styles: ctx.styles, lists: kitLists(ctx), signatures: signatureNames(ctx) }) : null;
    for (const f of asked?.fixes ?? []) log(`asks: ${first.title} → ${f.section}: ${f.did === 'added' ? `built with ${f.piece}, which “${f.id}” asked for` : `“${f.id}” asked for ${f.piece}, left as composed (${f.why})`}`);
    ctx.plan = { ...ctx.plan, pages: asked ? pages.map((p) => (p.key === key ? asked.page : p)) : pages };
    savePlan(ctx);
    // (a move added for an ask is part of the page's words now: the page is composed, not to be composed again for it)
    ctx.composed[key] = asked && asked.page !== pages.find((p) => p.key === key) ? wordsOf(asked.page) : words;
    writeAtomic(composedFile(ctx.slug), JSON.stringify(ctx.composed));
    finished = true;
    return reply('ok — finished; stop here.');
  }));
  const source = ctx.direction?.from === 'site' ? ctx.reference?.pages.find((x) => x.path === first.path) ?? null : null;
  const agent: Agent = {
    name: `composer ${key}`, stream: true, model: model('PLAN'), effort: effort('GENERATE'), maxTurns: 6, system: composerSystem(ctx, useBlocks), tools: [set], summarize: true, onThinking: thinking(id),
    endAfter: (t, said) => t === 'set_composition' && said.startsWith('ok'),
    ...(source ? { images: sliceImages(ctx.slug, source.slices.filter((f) => !f.includes('-m')).slice(0, first.path === '/' ? 4 : 2)) } : {}),
  };
  say('working', 'Composing its sections');
  await run(agent, composerText(ctx, first, source, useBlocks), id);
  if (!finished && !costStopped()) await run(agent, 'You stopped before set_composition. Call it now, with every section.', `${id}-2`);
  say(finished ? 'done' : 'failed', finished ? `${first.sections.length} section${first.sections.length === 1 ? '' : 's'} composed` : 'Left to the writers');
}

/** This site's Brief records what the person asked for, and STUDIO_ASKS is on: the planners are told of asks, and their checks run. */
const hasAsks = (ctx: Ctx) => asksOn() && !!ctx.brief.asks?.length;

/** The design family as a page of this site is checked against it: its own moves, and those the person's asks name (a move asked for is allowed). */
const askFamily = (ctx: Ctx): Family | null => {
  const extra = hasAsks(ctx) && ctx.family ? askMoves(ctx.brief).filter((m) => !(ctx.family!.moves as readonly string[]).includes(m)) : [];
  return extra.length ? { ...ctx.family!, moves: [...ctx.family!.moves, ...extra] as Family['moves'] } : ctx.family;
};

/** Every composer of a site reads the same system prompt (one cached prompt): its rules, the blocks it may choose, its styles, and the kit. */
function composerSystem(ctx: Ctx, useBlocks: boolean): string {
  return `${prompt('plan-compose.md')}${ctx.follow ? prompt('plan-compose-source.md') : ''}${useBlocks ? blocksPrompt(ctx) : ''}${hasAsks(ctx) ? prompt('plan-compose-asks.md') : ''}${stylePrompt('plan-compose', ctx.brief)}\n\n${siteKitDigest(ctx, 'compose')}\n${ctx.card ? `\n${cardText(ctx.card)}\n` : ''}`;
}

/**
 * The design's own signature pieces by name (its `pieces/*.tsx`): drawn in a composition, never named in `kit`. By the names their files export
 * (`list-row.tsx` exports `ListRow`) and the file's own name in both spellings.
 */
const signatureNames = (ctx: Ctx): string[] => [...new Set([...ctx.pieces].flatMap(([file, code]) => {
  const stem = file.replace(/\.tsx?$/, '');
  const pascal = stem.replace(/(^|[-_])([a-z0-9])/g, (_, _s: string, c: string) => c.toUpperCase());
  const exported = [...code.matchAll(/export\s+(?:default\s+)?(?:async\s+)?(?:function|const|let|class)\s+([A-Z][A-Za-z0-9]*)/g)].map((m) => m[1]);
  return [stem, pascal, ...exported];
}))];

/** What one page's composer is told: the look, the language, the direction, the site map and the page's words. */
function composerText(ctx: Ctx, first: PlanPage, source: { layout: string } | null, useBlocks: boolean): string {
  const look = ctx.look!;
  const pieces = useBlocks ? pieceSignatures(ctx) : [...ctx.pieces.keys()].map((f) => f.replace(/\.tsx$/, '')).join(', ');
  return [
    `<look>\n${JSON.stringify({ summary: look.summary, character: look.character, type: look.type, shape: look.shape, motion: look.motion, imagery: look.imagery })}\n</look>`,
    `<design_language>\n${look.language}\n</design_language>`,
    ctx.plan.depth ? `<depth_world>\n${JSON.stringify(ctx.plan.depth)}\n</depth_world>` : '',
    ctx.plan.cinema ? `<cinema_look>\n${JSON.stringify(ctx.plan.cinema)}\n</cinema_look>` : '',
    ctx.depth ? depthMediaText(ctx) : '',
    ctx.direction ? directionText(ctx.direction, ctx.brief) : '',
    pieces ? `<signature_pieces>${pieces}</signature_pieces>` : '',
    `<site_map>\n${ctx.plan.pages.map((p) => `- ${p.title} (${p.path}): ${p.sections.map((s) => s.kind).join(', ')}`).join('\n')}\n</site_map>`,
    `<page>\n${JSON.stringify({ ...first, sections: first.sections.map(({ composition: _c, tone: _t, block: _b, kit: _k, ...s }) => s) })}\n</page>`,
    hasAsks(ctx) ? composerAsksText(ctx.brief, first) : '',
    ctx.follow ? (source ? dataBlock('reference_page', `The screenshots above show this page on the site, top to bottom.\n${source.layout}`) : '<no_reference>This page is new, or is being redrawn.</no_reference>') : '',
    'Compose this page: set_composition, with every section.',
  ].filter(Boolean).join('\n\n');
}

/** What the composer knows of a parallax site's prepared photos and taken-apart models. */
function depthMediaText(ctx: Ctx): string {
  const pics = ctx.depth!.pictures.records();
  const mods = ctx.gl?.models.records() ?? [];
  const lines = [
    ...pics.map((p) => `scene:${p.key}: ${p.alt}; ${p.width}×${p.height}; subject box ${p.box.join(', ')}; ${p.cutout ? 'clean cut-out' : 'no clean cut-out'}; ${p.files.bands.length} planes`),
    ...mods.map((m) => `model:${m.key}: ${m.alt}; ${m.cut?.length ?? 0} parts${m.turn ? '; a turn' : ''}`),
  ];
  return lines.length ? `<depth_media>\n${lines.join('\n')}\n</depth_media>` : '';
}

/** An existing look's language as classes, for a site that had no ready-made sections when its look was written. */
async function voiceAgent(ctx: Ctx) {
  let done = false;
  const set = def(tool('set_voice', 'The language as classes.', { heading: z.string(), title: z.string(), figure: z.string() }, async (voice) => {
    const look = { ...ctx.look!, voice };
    const wrong = lookProblems(look, ctx.slug, ctx.brief, ctx.assets, ctx.family).filter((w) => w.startsWith('voice.'));
    if (wrong.length) return reply(`Not saved. ${wrong.join('; ')}`, true);
    ctx.look = look;
    writeLook(ctx.slug, look);
    done = true;
    return reply('ok — finished; stop here.');
  }));
  await run({ name: 'voice', model: model('PLAN'), effort: effort('SMALL'), maxTurns: 4, system: `You turn a website's design language into classes.${prompt('plan-look-blocks.md')}\nCall \`set_voice\` once. Write nothing else.`, tools: [set] }, `<design_language>\n${ctx.look!.language}\n</design_language>`, 'voice');
  if (!done) log('voice: none set, so ready-made sections use the plain default');
}

/* ---------- what the look agent sees ---------- */

const MEDIA_TYPE: Record<string, 'image/png' | 'image/jpeg' | 'image/webp'> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
const MAX_IMAGE = 3.5 * 1024 * 1024;

/** A picture small enough to send: as it is, or scaled down with sips where the machine has it. */
function pictureBytes(file: string): { data: Buffer; ext: string } | null {
  const ext = path.extname(file).toLowerCase();
  if (!MEDIA_TYPE[ext]) return null;
  if (statSync(file).size <= 1.2 * 1024 * 1024) return { data: readFileSync(file), ext };
  const tmp = mkdtempSync(path.join(tmpdir(), 'site-look-'));
  try {
    const out = path.join(tmp, 'small.jpg');
    execFileSync('sips', ['-s', 'format', 'jpeg', '-Z', '1400', file, '--out', out], { stdio: 'ignore', timeout: 20_000 });
    return { data: readFileSync(out), ext: '.jpg' };
  } catch {
    return statSync(file).size <= MAX_IMAGE ? { data: readFileSync(file), ext } : null;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** Slices of the source site, ready to send. */
function sliceImages(slug: string, files: string[]): NonNullable<Agent['images']> {
  const dir = path.join(specDir(slug), 'reference', 'slices');
  return files.filter((f) => existsSync(path.join(dir, f))).map((f) => ({ mediaType: 'image/jpeg' as const, data: readFileSync(path.join(dir, f)).toString('base64') }));
}

const MAX_LOOK_IMAGES = 20;

function assetsForLook(slug: string, assets: SiteAsset[]): { images: NonNullable<Agent['images']>; note: string } {
  const images: NonNullable<Agent['images']> = [];
  const notes: string[] = [];
  const dir = path.join(specDir(slug), 'assets');
  const ordered = [...assets.filter((a) => a.kind === 'logo'), ...assets.filter((a) => a.kind === 'photo')].slice(0, 6);
  for (const a of ordered) {
    const file = path.join(dir, a.file);
    if (!existsSync(file)) continue;
    if (a.file.endsWith('.svg')) { notes.push(`The ${a.kind} "${a.key}" as SVG:\n${readFileSync(file, 'utf8').slice(0, 6000)}`); continue; }
    const pic = pictureBytes(file);
    if (pic) { images.push({ mediaType: MEDIA_TYPE[pic.ext], data: pic.data.toString('base64') }); notes.push(`Image ${images.length}: the ${a.kind} "${a.key}" (${a.label}${a.alt ? `: ${a.alt}` : ''}).`); }
    else notes.push(`The ${a.kind} "${a.key}" (${a.label}) is too large to show you.`);
  }
  return { images, note: notes.length ? `<uploads>\nThe person's own images, shown to you above.\n${notes.join('\n')}\n</uploads>` : '<uploads>none</uploads>' };
}

/* ---------- the agents ---------- */

const assetList = (assets: SiteAsset[]) => (assets.length ? assets.map((a) => `- ${a.key} (${a.kind}): ${a.label}${a.alt ? ` — ${a.alt}` : ''}`).join('\n') : 'none');

/** How well each family suits this organisation, 0 to 10. If this fails the site still gets made, from whichever was used longest ago. */
async function rateFamilies(ctx: Ctx): Promise<Record<string, number>> {
  let scores: Record<string, number> = {};
  const rate = def(tool('rate', 'Your ratings: every family id, 0 to 10.', { scores: z.record(z.string(), z.number()) }, async (a) => {
    scores = a.scores;
    return reply('ok — finished; stop here.');
  }));
  const agent: Agent = { name: 'family judge', model: model('JUDGE'), effort: effort('SMALL'), maxTurns: 3, system: prompt('plan-family.md'), tools: [rate] };
  const { site, voice, design, motion } = ctx.brief;
  const who = { name: site.name, what: site.oneLiner, type: site.type, audience: site.audience, mainAction: site.primaryAction, voice, ...(design.avoid ? { looksToAvoid: design.avoid } : {}), ...(design.fromPerson ? { lookInThePersonsWords: design.direction } : {}), imagery: design.imagery, motion: motion.level, pages: ctx.brief.pages.map((p) => p.title) };
  const text = `<organisation>\n${JSON.stringify(who)}\n</organisation>\n\n<families>\n${FAMILIES.map((f) => `- ${f.id}: ${f.name}. ${f.idea} Suits: ${f.suits}`).join('\n')}\n</families>\n\nRate every family.`;
  try {
    await run(agent, text, 'family');
  } catch (e) {
    if (abort.signal.aborted) throw e;
    log(`family judge: ${(e as Error).message}`);
  }
  return scores;
}

/**
 * Chooses the family and draws the direction. `old`: the site's last direction, when the person wants another look.
 * First the design library: a design that already exists and rates at the bar is reused (and its tailor makes it this
 * organisation's own); otherwise an inventor writes a new family, and failing that a fixed one is chosen.
 */
async function setDirection(ctx: Ctx, old?: Direction | null) {
  // what this project was already shown survives a new plan and "another look"
  const prior = old ?? readFullDirection(ctx.slug);
  const tried = [...new Set([...(prior?.tried ?? []), ...(old?.library ? [old.library.id] : [])])];
  const keep = (d: Direction, extra: Partial<Direction> = {}): Direction => ({ ...d, ...(tried.length ? { tried } : {}), ...extra });
  let missed: number | undefined;

  ctx.reuse = null;
  // "Use saved looks only" (Settings): a saved design is worn whatever its score, spread over those rated within a point of the best
  // (the one worn least lately); a new one only when none can be used
  const savedOnly = savedLooksOnly() && !ctx.brief.source;
  if (savedOnly && !libraryOn()) emit({ type: 'note', text: 'Settings allow saved looks only, but the shared design library is switched off here, so Studio designs a new look' });
  if (libraryOn() && !ctx.brief.source) {
    lookLabel = 'Design library';
    lookRole = 'JUDGE';
    lane('look', 'working', savedOnly ? 'Choosing the saved design that fits best' : 'Looking for a design in the library that fits');
    const m = await matchDesign(ctx.slug, ctx.brief, ctx.assets, { old, tried, ...(savedOnly ? { savedOnly: true } : {}) });
    if (abort.signal.aborted) throw new Error('Stopped');
    if (m.chosen) {
      const { candidate, score, why } = m.chosen;
      try {
        const { family, found } = reuseFamily(candidate, ctx.slug);
        ctx.family = family;
        const drawn = drawDirection(ctx.slug, ctx.brief, family, {}, old, found);
        ctx.direction = keep(drawn, { library: { id: candidate.id, name: candidate.name, score, why, status: candidate.status }, tried: [...tried, candidate.id] });
        ctx.reuse = { candidate, system: candidate.system ?? null, score, why, ideaBefore: null, oldIdea: (neutralMark(candidate.system?.look.language ?? '').trim().split(/(?<=[.!?])\s/)[0]) ?? '' };
        writeDirection(ctx.slug, ctx.direction);
        emit({ type: 'note', text: `Reusing the “${candidate.name}” design from the library (${score}/10${savedOnly ? `, ${savedOnlyWhy(m.chosen.spread)}` : ''}): ${why}` });
        return;
      } catch (e) {
        // an entry that can't be drawn is no match: the site still gets made
        log(`design library: ${candidate.id} could not be used: ${(e as Error).message}`);
        ctx.reuse = null;
        ctx.family = null;
      }
    }
    missed = m.closest;
    if (savedOnly) emit({ type: 'note', text: `Settings allow saved looks only, but no saved design ${m.considered ? 'could be rated' : 'suits'} this site${m.considered ? '' : ' (its kit and pictures rule them out)'}, so Studio designs a new one` });
  }

  lookLabel = 'Art director';
  lookRole = 'PLAN';
  lane('look', 'working', 'Inventing a design family for this organisation');
  const invented = await inventFamily(ctx.slug, ctx.brief, ctx.assets, old);
  if (abort.signal.aborted) throw new Error('Stopped');
  if (invented) {
    ctx.family = invented.family;
    ctx.direction = keep(drawDirection(ctx.slug, ctx.brief, invented.family, {}, null, invented), missed === undefined ? {} : { missed });
    writeDirection(ctx.slug, ctx.direction);
    emit({ type: 'note', text: `Invented a design family: ${invented.family.name}. It differs from the closest earlier site on ${invented.distance} of 9 structural choices${missed !== undefined && missed >= 0 ? `. The closest library design rated ${missed}/10` : ''}` });
    return;
  }
  // the inventor failed: a fixed family, so the site still gets made
  const scores = old?.scores ?? (await rateFamilies(ctx));
  // film and depth are made of pictures: a family that shows none can't carry them
  const pictured = ctx.styles.includes('cinematic') || ctx.styles.includes('depth');
  const family = chooseFamily(scores, history(ctx.slug), old?.family, (f) => !pictured || f.photos !== 'none');
  ctx.family = family;
  ctx.direction = keep(drawDirection(ctx.slug, ctx.brief, family, scores, old), missed === undefined ? {} : { missed });
  writeDirection(ctx.slug, ctx.direction);
  emit({ type: 'note', text: `Chose the ${family.name} design family for this organisation, clear of recent sites` });
}

/** Why this saved design, with Settings' saved looks only: the best of them, or of those near the best the one worn least lately. */
function savedOnlyWhy(spread: { best: number; near: number; ago: number | null } | undefined): string {
  if (!spread || spread.near <= 1) return 'the best of the saved designs: Settings allow saved looks only';
  const when = spread.ago === null ? 'no site has worn yet' : spread.ago === 0 ? 'the latest site wore' : `last worn ${spread.ago + 1} sites ago`;
  return `Settings allow saved looks only: of the ${spread.near} saved designs rated within a point of the best (${spread.best}/10), the one ${when}, so sites don't all wear the same few`;
}

/** What a cinematic site's content agent is told: its tools, and the looks the studio's last cinematic sites had. */
function cinemaHint(ctx: Ctx): string {
  // the one run: the art director set the film's look with the palette; a page writer only uses it
  if (ctx.worldBy === 'look') return 'This site is cinematic: its film\'s look is set (<world>), and every clip is graded in it as it is prepared. Find and choose the clips this page needs (find_videos shows contact sheets; choose_video), and plan it with the cinematic pieces.';
  const recent = recentCinemaLooks(ctx.slug, 4);
  return [
    'This site is cinematic. First set the film\'s look (set_cinema_look): its grade, its film, its pace, its type. Then find and choose its clips (find_videos shows contact sheets; choose_video), and plan the pages with the cinematic pieces.',
    recent.length ? `The studio's last cinematic sites were graded: ${recent.map((r) => `${r.grade} (${r.pace}, ${r.type})`).join('; ')}. Make this one look different, unless this business's own nature calls for the same.` : '',
  ].filter(Boolean).join(' ');
}

/**
 * What the content agent is told of the site's styles, in order: a Premium site first hears how they share one site,
 * then each style's own line (the look and the world first, then clips, pictures and models, then pages).
 */
function styleHint(ctx: Ctx): string {
  const has = (x: Style) => ctx.styles.includes(x);
  const parts = [
    isPremiumStyles(ctx.styles) && ctx.worldBy === 'look' ? `This is a Premium site: ${premiumLabel(ctx.styles).replace(/^Premium · /, '')}, one site in one art direction. Its film's look and depth world are set (<world>): choose the clips, photos and models this page needs, giving each style the moments it does best, with calm between.` : '',
    isPremiumStyles(ctx.styles) && ctx.worldBy !== 'look' ? `This is a Premium site: ${premiumLabel(ctx.styles).replace(/^Premium · /, '')}, one site in one art direction. Decide the whole first: ${[has('cinematic') && footageOn(ctx.slug) ? 'the film\'s look (set_cinema_look)' : '', has('depth') ? 'the depth world (set_depth_world)' : ''].filter(Boolean).join(' and ') || 'what each style is for'}, in the same palette and mood; then the clips, photos and models; then the pages, giving each style the moments it does best, with calm between.` : '',
    has('cinematic') ? (videoSearchOn() ? cinemaHint(ctx) : footageOn(ctx.slug) ? `${cinemaHint(ctx)} Stock video search isn't set up here: its clips are the person's own (find_videos shows them); make any other moving moment from photographs (parallax-layers).` : 'This site is cinematic, but video search isn\'t set up here: make its moving moments from photographs (parallax-layers).') : '',
    has('depth') ? depthHint(ctx) : '',
    has('webgl') ? 'This site is 3D WebGL: its 3D moments are drawn live. Where real products tell the story, find and choose ready-made 3D models (find_models, choose_model) before the pages that show them: each is shown live, as it is (its own colourways if it has any); otherwise a scene is drawn in code (scene-3d).' : '',
  ];
  return parts.filter(Boolean).join('\n\n');
}

/** What a parallax site's content agent is told: its tools, and the worlds the studio's last parallax sites used, to keep clear of. */
function depthHint(ctx: Ctx): string {
  if (ctx.worldBy === 'look') return 'This site is 3D Parallax: its depth world is set (<world>). Plan this page with that world\'s pieces. Real photos become depth with prepare_picture (a subject cut out, planes by depth). A real product is shown in photographs (3D models appear only where the site has live 3D). A drawn world (depth-landscape) needs no pictures at all.';
  const recent = recentDepthWorlds(ctx.slug, 4);
  return [
    'This site is 3D Parallax. First decide what its depth is made of (set_depth_world), from this business: its world, the camera, the air, how pictures open. Then plan the pages with that world\'s pieces.',
    'Real photos become depth with prepare_picture (a subject cut out, planes by depth). A real product is shown in photographs (3D models appear only where the site has live 3D). A drawn world (depth-landscape) needs no pictures at all.',
    recent.length ? `The studio's last parallax sites were: ${recent.map((r) => `${r.world}${r.landscape ? ` (${r.landscape})` : ''}, ${r.reveal} reveals, ${r.camera} camera`).join('; ')}. Make this one feel different: another world, or the same world drawn another way, unless this business's own nature calls for it.` : '',
  ].filter(Boolean).join(' ');
}

async function contentAgent(ctx: Ctx) {
  let summary = '';
  let said = false;
  const agent: Agent = {
    name: 'content agent', stream: true, model: model('PLAN'), effort: effort('GENERATE'), maxTurns: 40, system: `${prompt('plan-content.md')}${ctx.follow ? prompt('plan-content-source.md') : ctx.reference ? prompt('plan-content-new.md') : ''}${blocksOn(ctx.brief) ? prompt('plan-content-blocks.md') : ''}${stylePrompt('plan-content', ctx.brief)}`,
    tools: contentTools(ctx, {
      onDone: (s) => { summary = s; },
      // what the plan says about its own choices: told once, as it is finished; no line at all when the agent said nothing
      onSay: (say) => { const text = cleanSay(say); if (text && !said) { said = true; emit({ type: 'plan.say', text }); } },
    }),
    onDraft: draftLane,
    summarize: true,
    onThinking: thinking('content'),
  };
  lane('content', 'working', 'Writing the sitemap');
  const own = ctx.reference ? ctx.assets.filter((a) => !ctx.ingested.has(a.key)) : ctx.assets;
  const fromSite = ctx.reference ? [
    ctx.brief.source?.changes.length || ctx.brief.source?.request ? dataBlock('person_request', ctx.brief.source.changes.join('\n') || ctx.brief.source.request) : '',
    // only the pictures still there: the person may have removed some on the Brief
    dataBlock(`site_text_${ctx.slug}`, ctx.reference.pages.map((p) => `## Page: ${p.title} (${p.path})\n${p.text.replace(/\[picture asset:([a-z0-9-]+)\]\n?/g, (m, k: string) => (ctx.assets.some((a) => a.key === k && a.kind === 'photo') ? m : ''))}`).join('\n\n').slice(0, 120_000)),
    `<site_pictures>\n${assetList(ctx.assets.filter((a) => ctx.ingested.has(a.key) && a.kind === 'photo'))}\n</site_pictures>`,
  ].filter(Boolean).join('\n\n') : '';
  // a site rebuilt as it is has no family to name the moves
  const moves = ctx.follow ? `The motion moves there are: ${MOTION_EFFECTS.join(', ')}.` : '';
  const clips = styleHint(ctx);
  const text = contentText(ctx, own, clips, fromSite, moves);
  if (ctx.follow) ctx.picturesToldOnce = true;
  await run(agent, text, 'content');
  for (let round = 1; !ctx.contentDone && round <= FIX_ROUNDS && !costStopped(); round++) {
    await run(agent, 'You stopped before done. Finish the plan: put any missing pages, fix what was refused, and call done.', `content-${round}`);
  }
  if (!ctx.contentDone) throw new Error('The content agent stopped before the plan was complete');
  lane('content', 'done', `${ctx.plan.pages.length} pages, ${ctx.plan.pages.reduce((n, p) => n + p.sections.length, 0)} sections`);
  log(`content: ${summary}`);
}

/** What the content agent is told (the two-step Plan): the brief, the field's notes, the kit, the uploads, the style, the family as drawn. */
function contentText(ctx: Ctx, own: SiteAsset[], clips: string, fromSite: string, moves: string): string {
  return [
    dataBlock('brief', briefText(ctx.brief)), industryNotes(ctx.brief), ctx.follow ? '' : siteKitDigest(ctx, 'content'), `<uploads>\n${assetList(own)}\n</uploads>`, clips, fromSite,
    ctx.family ? familyForContent(ctx.family, ctx.direction) : '', moves, ctx.follow ? '' : openingsHint(ctx),
    ctx.follow ? 'Plan this website: set_shell, then put_page for every page, home first, then done.' : 'Plan this website: look at the photographs you might use, then set_shell, then put_page for every page, home first, then done.',
  ].filter(Boolean).join('\n\n');
}

/** How the last sites' home pages opened, when they all opened the same way: said before the home page is written, so it isn't refused. */
function openingsHint(ctx: Ctx): string {
  const recent = recentOpenings(ctx.slug, OPENING_RUN);
  if (recent.length < OPENING_RUN || !recent.every((r) => r.kind === recent[0].kind)) return '';
  return `<last_sites>The last ${OPENING_RUN} sites this studio made all opened their home page with a "${recent[0].kind}" section. Open this one another way: with what its visitor came for first, the way this design family opens a page.</last_sites>`;
}

/** While a page is being written, its lane says which, and the Plan page shows its sections as they finish. */
let lastDraft = '';
let lastSections = -1;
function draftLane(toolName: string, input: string) {
  if (toolName !== 'put_page') return;
  const v = partialJson(input) as { page?: { title?: unknown; key?: unknown; sections?: unknown[] } } | undefined;
  const title = typeof v?.page?.title === 'string' ? v.page.title : '';
  if (title && title !== lastDraft) {
    lastDraft = title;
    lastSections = -1;
    lane('content', 'working', `Writing ${title}`);
  }
  const count = v?.page?.sections?.length ?? 0;
  if (title && count !== lastSections) {
    lastSections = count;
    emit({ type: 'site.draft', page: v!.page });
  }
}

/**
 * A reused design's pieces and header and footer directions, put where the art director's would be. Each piece is
 * checked again here, in import order: it is another organisation's code, under this site's own family rules. What
 * fails is left out and the tailor is told. Done here and not where the design is chosen, because a new plan clears
 * the pieces folder after that.
 */
async function prefill(ctx: Ctx): Promise<string> {
  const reuse = ctx.reuse!;
  const sys = reuse.system;
  const notes: string[] = [];
  const kept: string[] = [];
  if (sys) {
    ctx.check ??= { ...(await loadCheckContext(ctx.assets.map((a) => a.key), checkOptions(ctx.slug, ctx.brief))), design: designRules(ctx.family) };
    ctx.types ??= new LiveTypes(KIT_DIR);
    mkdirSync(piecesDir(ctx.slug), { recursive: true });
    for (const file of importOrder(sys.files)) {
      const rel = `src/components/${file}`;
      const r = checkFile(rel, sys.files[file], ctx.check);
      const errors = r.ok ? ctx.types.check(rel, r.code) : [];
      if (!r.ok || errors.length) {
        ctx.types.forget(rel);
        notes.push(`${file} was left out: ${(r.ok ? errors : r.reasons).slice(0, 2).join('; ')}`);
        continue;
      }
      writeFileSync(path.join(piecesDir(ctx.slug), file), r.code);
      ctx.pieces.set(file, r.code);
      kept.push(`--- ${rel}\n${r.code}`);
    }
    ctx.plan = { ...ctx.plan, chrome: { header: sys.chrome.header, footer: sys.chrome.footer } };
  } else {
    // a design with no header or footer of its own: the tailor writes them
    ctx.plan = { ...ctx.plan, chrome: { header: '', footer: '' } };
  }
  savePlan(ctx);
  reuse.ideaBefore = ctx.pieces.get(IDEA_FILE) ?? null;
  const shown = kept.join('\n\n').replaceAll('</existing_pieces>', '‹/existing_pieces>');
  return [
    `<existing_pieces>\n${shown || 'none: write your own signature pieces'}\n</existing_pieces>`,
    notes.length ? dataBlock('left_out', notes.join('\n')) : '',
    sys ? dataBlock('design_language_template', neutralMark(sys.look.language)) : '',
    sys ? 'The header and footer directions are already set from the design; set_chrome only if this organisation needs them to differ.' : '',
  ].filter(Boolean).join('\n\n');
}

/** The art director's part of the film's look and the depth world, when it sets them (`worldBy` look). */
function worldPrompt(ctx: Ctx): string {
  if (ctx.worldBy !== 'look') return '';
  const film = !!ctx.cinema && footageOn(ctx.slug);
  return [film ? prompt('plan-look-world-cinematic.md') : '', ctx.depth ? prompt('plan-look-world-depth.md') : '', film && ctx.depth ? prompt('plan-look-world-premium.md') : ''].filter(Boolean).join('\n\n');
}

/** What the studio's last film and depth sites were, for the art director to keep clear of. */
function worldHint(ctx: Ctx): string {
  if (ctx.worldBy !== 'look') return '';
  const lines: string[] = [];
  if (ctx.cinema && footageOn(ctx.slug)) {
    const recent = recentCinemaLooks(ctx.slug, 4);
    if (recent.length) lines.push(`The studio's last cinematic sites were graded: ${recent.map((r) => `${r.grade} (${r.pace}, ${r.type})`).join('; ')}. Make this film look different, unless this business's own nature calls for the same.`);
  }
  if (ctx.depth) {
    const recent = recentDepthWorlds(ctx.slug, 4);
    if (recent.length) lines.push(`The studio's last parallax sites were: ${recent.map((r) => `${r.world}${r.landscape ? ` (${r.landscape})` : ''}, ${r.reveal} reveals, ${r.camera} camera`).join('; ')}. Make this one feel different: another world, or the same world drawn another way, unless this business's own nature calls for it.`);
  }
  return lines.join('\n');
}

/** The site's variety card: the one already drawn for it (a design made before Approve carries its own), else drawn now. Not for a site rebuilt from an existing one or an edit. */
function ensureCard(ctx: Ctx) {
  if (ctx.card !== undefined && ctx.card !== null) return;
  if (ctx.reference || ctx.follow || ctx.editing) { ctx.card = null; return; }
  const pictures = ctx.direction && ctx.direction.from !== 'site' ? String(fingerprintOf(ctx.direction).pictures) : 'full-bleed';
  ctx.card = readCard(ctx.slug) ?? drawCard(ctx.slug, ctx.brief, ctx.family?.moves ?? [...MOTION_EFFECTS], undefined, undefined, pictures);
  saveCard(ctx.card);
  log(`variety card: mark ${ctx.card.mark}, ground ${ctx.card.ground ?? 'the person\'s'}, mood ${ctx.card.mood}, lead ${ctx.card.lead ?? 'none'}, fade-ins ${ctx.card.reveal ? 'yes' : 'no'}${ctx.card.worlds ? `, worlds ${ctx.card.worlds.join('/')}` : ''}`);
}

async function lookAgent(ctx: Ctx, extra = '') {
  const tailoring = !!ctx.reuse;
  lookLabel = tailoring ? 'Design tailor' : 'Art director';
  lookRole = 'PLAN';
  const reused = tailoring ? await prefill(ctx) : '';
  const pics = assetsForLook(ctx.slug, ctx.assets);
  let summary = '';
  // slices go after the uploads, so the note's "Image N" stays right: the home page in full, then each page's first
  const sourcePages = ctx.direction?.from === 'site' ? ctx.reference?.pages ?? [] : [];
  const sliceFiles = [...(sourcePages[0]?.slices ?? []), ...sourcePages.slice(1).flatMap((p) => p.slices.slice(0, 1))].slice(0, Math.max(0, MAX_LOOK_IMAGES - pics.images.length));
  const agent: Agent = {
    name: tailoring ? 'design tailor' : 'art director', stream: true, model: model('PLAN'), effort: effort('GENERATE'), maxTurns: 20,
    system: `${prompt('plan-look.md')}${ctx.follow ? prompt('plan-look-source.md') : ctx.reference ? prompt('plan-look-new.md') : ''}${tailoring ? prompt('plan-look-tailor.md') : ''}${blocksOn(ctx.brief) ? prompt('plan-look-blocks.md') : ''}${stylePrompt('plan-look', ctx.brief)}${worldPrompt(ctx) ? `\n\n${worldPrompt(ctx)}` : ''}\n\n## Fonts\n${supportedFonts(ROOT).join(', ')}\n\n# The kit your pieces are written on\n${kitDoc(ctx.brief)}`,
    tools: lookTools(ctx, (s) => { summary = s; }),
    images: [...pics.images, ...sliceImages(ctx.slug, sliceFiles)],
    summarize: true,
    onThinking: thinking('look'),
  };
  lane('look', 'working', tailoring ? 'Making the design its own' : 'Choosing colours and type');
  ensureCard(ctx);
  const accents = ctx.follow ? [] : [...new Set(recentLooks(ctx.slug).slice(0, 4).map((r) => hueName(r.look.palette.light.accent)))];
  const pairs = ctx.follow ? [] : [...new Set(recentLooks(ctx.slug).slice(0, 8).map((r) => `${r.look.type.heading} + ${r.look.type.body}`))];
  const clear = [accents.length ? `The studio's last sites used these accent colours: ${accents.join(', ')}. Keep clear of them unless this organisation's own brand says otherwise.` : '', pairs.length ? `Type pairings used lately, not to repeat: ${pairs.join('; ')}.` : ''].filter(Boolean).join('\n');
  const text = [dataBlock('brief', briefText(ctx.brief)), pics.note, sliceFiles.length ? `After those, ${sliceFiles.length} screenshots of the existing site, top of the home page first.` : '', ctx.brief.source?.changes.length ? dataBlock('person_request', ctx.brief.source.changes.join('\n')) : '', ctx.reference && !ctx.follow ? dataBlock('old_site', JSON.stringify({ colours: ctx.reference.colours, fonts: ctx.reference.fonts })) : '', ctx.direction ? directionText(ctx.direction, ctx.brief) : '', ctx.follow && !ctx.family ? `The motion moves there are: ${MOTION_EFFECTS.join(', ')}.` : '', clear, ctx.card ? cardText(ctx.card) : '', worldHint(ctx), reused, extra, tailoring ? `Make this design the organisation's own: set_look (with the language)${worldPrompt(ctx) ? ', the film\'s look or the depth world' : ''}, the idea piece and any others that need it, then done.` : `Direct the design: set_look (with the language)${worldPrompt(ctx) ? ', the film\'s look or the depth world' : ''}, the signature pieces, set_chrome, then done.`].filter(Boolean).join('\n\n');
  await run(agent, text, 'look');
  for (let round = 1; !ctx.lookDone && round <= FIX_ROUNDS && !costStopped(); round++) {
    await run(agent, 'You stopped before done. Fix what the checker sent back, put whatever is missing, then call done.', `look-${round}`);
  }
  if (!ctx.lookDone) throw new Error(`The ${tailoring ? 'design tailor' : 'art director'} stopped before the look passed`);
  lane('look', 'done', ctx.look?.summary ?? summary);
}

async function editAgent(ctx: Ctx, request: string, pointed: string) {
  let summary = '';
  const agent: Agent = {
    name: 'plan editor', stream: true, model: model('PLAN'), effort: effort('GENERATE'), maxTurns: 30,
    system: `${prompt('plan-edit.md')}${stylePrompt('plan-content', ctx.brief)}\n\n## Fonts\n${supportedFonts(ROOT).join(', ')}`,
    tools: [...contentTools(ctx, { onDone: (s) => { summary = s; } }), ...lookTools(ctx, () => undefined, { withDone: false }).filter((t) => (t as { name: string }).name === 'adjust_look')],
    onDraft: draftLane,
  };
  lane('content', 'working', 'Making your change');
  const text = `<brief>\n${briefText(ctx.brief)}\n</brief>\n\n<plan>\n${JSON.stringify(ctx.plan)}\n</plan>\n\n<look>\n${JSON.stringify(ctx.look)}\n</look>\n\n<uploads>\n${assetList(ctx.assets)}\n</uploads>\n\n<request>\n${request}\n</request>${pointed && `\n\n${pointed}`}`;
  await run(agent, text, 'edit');
  if (!ctx.contentDone && !costStopped()) await run(agent, 'You stopped before done. Finish the change and call done.', 'edit-2');
  if (!ctx.contentDone) throw new Error('The change wasn’t finished');
  lane('content', 'done', summary || 'Changed');
}

/**
 * A background design's folder: the project's uploads (linked: read, never written) and the direction and look it moves
 * on from (copied: the `tried` list survives, and "another look" knows what to leave), from the earlier background
 * design (`--from-prep`, its prep folder) or else the project's own.
 */
function prepareSpecRoot(slug: string, fromPrep?: string) {
  const own = specDir(slug);
  const real = realSpecDir(slug);
  mkdirSync(own, { recursive: true });
  const copy = (from: string, name: string) => { const f = path.join(from, name); if (existsSync(f)) copyFileSync(f, path.join(own, name)); };
  copy(real, 'assets.json');
  if (existsSync(path.join(real, 'assets')) && !existsSync(path.join(own, 'assets'))) symlinkSync(path.join(real, 'assets'), path.join(own, 'assets'), 'dir');
  const prev = fromPrep ? path.join(path.resolve(fromPrep), slug) : real;
  copy(prev, 'direction.json');
  copy(prev, 'look.json');
}

/* ---------- the one run: the design, the shell, a writer per page, each page handed to the Build ---------- */

const MAX_PAGE_WRITERS = 10;
const WAIT_DESIGN_MS = 15 * 60_000; // the background design takes 10+ min on a busy machine
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const readJson = <T>(file: string): T | null => { try { return JSON.parse(readFileSync(file, 'utf8')) as T; } catch { return null; } };
/** At most one page is checked and saved at a time: "once a site" moments and photos are checked against the others. */
const putLock = limiter(1);

/** Waits for `ready()` (checked every second) until `stop()` or the time runs out. */
async function waitUntil(ready: () => boolean, stop: () => boolean, ms: number): Promise<boolean> {
  const end = Date.now() + ms;
  while (!ready()) {
    if (stop() || Date.now() > end || abort.signal.aborted) return ready();
    await sleep(1000);
  }
  return true;
}

/**
 * The design made in the background, applied to this run: checked again against the sites built since it was made
 * (`lookProblems`) and its pieces against the kit as it is now (as `prefill` does). False when anything fails: the
 * caller designs here instead.
 */
async function applyDesign(ctx: Ctx, from: string, look: SiteLook): Promise<boolean> {
  const direction = readJson<Direction>(path.join(from, 'direction.json'));
  if (!direction) return false;
  ctx.direction = direction;
  ctx.family = familyOf(direction);
  ctx.card = readCard(ctx.slug, from) ?? ctx.card ?? null;
  if (ctx.card) saveCard({ ...ctx.card, slug: ctx.slug }, false);
  const problems = lookProblems(look, ctx.slug, ctx.brief, ctx.assets, ctx.family, ctx.card);
  if (problems.length) { log(`the design made before Approve no longer passes: ${problems.slice(0, 3).join('; ')}`); return false; }
  ctx.check ??= { ...(await loadCheckContext(ctx.assets.map((a) => a.key), checkOptions(ctx.slug, ctx.brief))), design: designRules(ctx.family) };
  ctx.types ??= new LiveTypes(KIT_DIR);
  const dir = path.join(from, 'pieces');
  const files: Record<string, string> = existsSync(dir) ? Object.fromEntries(readdirSync(dir).map((f) => [f, readFileSync(path.join(dir, f), 'utf8')])) : {};
  rmSync(piecesDir(ctx.slug), { recursive: true, force: true });
  mkdirSync(piecesDir(ctx.slug), { recursive: true });
  ctx.pieces.clear();
  for (const file of importOrder(files)) {
    const rel = `src/components/${file}`;
    const r = checkFile(rel, files[file], ctx.check);
    const errors = r.ok ? ctx.types.check(rel, r.code) : [];
    if (!r.ok || errors.length) { ctx.types.forget(rel); log(`the design's piece ${file} no longer passes: ${(r.ok ? errors : r.reasons).slice(0, 2).join('; ')}`); return false; }
    writeFileSync(path.join(piecesDir(ctx.slug), file), r.code);
    ctx.pieces.set(file, r.code);
  }
  if (ctx.pieces.size < 2) return false;
  const prepPlan = readJson<Partial<SitePlan>>(path.join(from, 'plan.json')) ?? {};
  const world = sitePlanSchema.pick({ chrome: true, cinema: true, depth: true }).safeParse({ chrome: prepPlan.chrome, cinema: prepPlan.cinema, depth: prepPlan.depth });
  if (!world.success || !world.data.chrome.header) return false;
  ctx.plan = { ...ctx.plan, chrome: world.data.chrome, ...(world.data.cinema ? { cinema: world.data.cinema } : {}), ...(world.data.depth ? { depth: world.data.depth } : {}) };
  writeDirection(ctx.slug, direction);
  ctx.look = look;
  writeLook(ctx.slug, look);
  ctx.lookDone = true;
  savePlan(ctx);
  emit({ type: 'site.look', look });
  lookLabel = direction.library ? 'Design tailor' : 'Art director';
  lookRole = 'PLAN';
  lane('look', 'done', `Made before you approved: ${look.summary}`);
  emit({ type: 'note', text: direction.library ? `The design: “${direction.library.name}” from the library, made this organisation's own before you approved` : `The design: a new design family, ${ctx.family?.name ?? 'drawn for this organisation'}, made before you approved` });
  return true;
}

/**
 * The one run's design: the one made in the background for this Brief (its LOOK job's folder, `--prep`), followed as it
 * lands when that job is still at work; else, if it ended without a look, the art director here on its direction (or
 * the whole design when it has none). `onDirection` as soon as the design family is known: page writers start on it.
 */
async function throughDesign(ctx: Ctx, prep: string | undefined, onDirection: () => void) {
  const from = prep ? path.join(prep, 'prep', ctx.slug) : null;
  if (from && prep) {
    const ended = () => existsSync(path.join(prep, 'prep.end'));
    const out = () => readJson<{ key: string; look: unknown }>(path.join(prep, 'look.out.json'));
    // the Brief it is designing for: from its start (a job that ended before this was written says it in its result)
    const keyOf = () => { try { return readFileSync(path.join(prep, 'prep.key'), 'utf8').trim(); } catch { return out()?.key ?? null; } };
    await waitUntil(() => keyOf() !== null, ended, WAIT_DESIGN_MS);
    if (keyOf() === siteLookKey(ctx.brief)) {
      // its family once it has chosen it (the direction copied in at its start is the one it moves on from)
      if (await waitUntil(() => existsSync(path.join(prep, 'direction.ready')) || !!out(), ended, WAIT_DESIGN_MS)) {
        const d = readJson<Direction>(path.join(from, 'direction.json'));
        if (d) { ctx.direction = d; ctx.family = familyOf(d); ctx.card = readCard(ctx.slug, from) ?? ctx.card ?? null; onDirection(); }
      }
      await waitUntil(() => !!out(), ended, WAIT_DESIGN_MS);
      const o = out();
      const look = o && o.key === siteLookKey(ctx.brief) ? siteLookSchema.safeParse(o.look) : null;
      if (look?.success && await applyDesign(ctx, from, look.data)) { onDirection(); return; }
      emit({ type: 'note', text: 'The design made before Approve couldn’t be used: designing it now' });
    } else emit({ type: 'note', text: 'The design being made was for the Brief as it was before: designing it now' });
  }
  // designed here: on the background design's family when it had one (pages may already be written in it)
  if (!ctx.family) await setDirection(ctx);
  ensureCard(ctx);
  onDirection();
  rmSync(piecesDir(ctx.slug), { recursive: true, force: true });
  ctx.look = null;
  await lookAgent(ctx);
}

/** What every page writer is told, the same for all of them (one cached prompt): the whole site, the family, the world. */
function pageWriterSystem(ctx: Ctx, formPage: Record<string, string>): string {
  const siteMap = ctx.plan.pages.map((p) => {
    const b = ctx.brief.pages.find((x) => x.key === p.key);
    return `- ${p.key}: ${p.path} (${p.title})${b?.purpose ? `: ${b.purpose}` : ''}`;
  }).join('\n');
  const forms = ctx.plan.forms.map((f) => `- ${f.key}: ${f.title}, on the page ${formPage[f.key] ?? 'home'}`).join('\n') || 'none';
  const world = [ctx.plan.cinema ? `<cinema_look>\n${JSON.stringify(ctx.plan.cinema)}\n</cinema_look>` : '', ctx.plan.depth ? `<depth_world>\n${JSON.stringify(ctx.plan.depth)}\n</depth_world>` : ''].filter(Boolean).join('\n');
  return [
    `${prompt('plan-content.md')}\n\n${prompt('plan-content-page.md')}${blocksOn(ctx.brief) ? prompt('plan-content-blocks.md') : ''}${hasAsks(ctx) ? prompt('plan-content-asks.md') : ''}${stylePrompt('plan-content', ctx.brief)}`,
    dataBlock('brief', briefText(ctx.brief)),
    industryNotes(ctx.brief),
    `<uploads>\n${assetList(ctx.assets)}\n</uploads>`,
    styleHint(ctx),
    ctx.follow ? '' : siteKitDigest(ctx, 'content'),
    ctx.family ? familyForContent(ctx.family, ctx.direction) : '',
    `<site_map>\n${siteMap}\n</site_map>`,
    `<forms>\n${forms}\n</forms>`,
    world ? `<world>\n${world}\n</world>` : '',
    ctx.card ? cardText(ctx.card) : '',
  ].filter(Boolean).join('\n\n');
}

/** A page writer's put_page: its own page only (key, address and title fixed), checked and saved under one lock. */
async function putOwnPage(ctx: Ctx, key: string, raw: unknown) {
  const parsed = planPageSchema.safeParse(raw);
  if (!parsed.success) return reply(zodWhy(parsed.error), true);
  const shell = ctx.plan.pages.find((p) => p.key === key);
  if (!shell) return reply('That page is gone: stop here.', true);
  if (parsed.data.key !== key) return reply(`You write the page "${key}" only: put it with that key.`, true);
  const put: PlanPage = { ...parsed.data, key, path: shell.path, title: shell.title };
  // a section's `asks` tags name asks of the Brief; with STUDIO_ASKS off no tag is kept
  const page = keepKnownTags(put, hasAsks(ctx) ? ctx.brief : { ...ctx.brief, asks: [] });
  // the photographs are asked about before the lock (each answer is kept): the other page writers never wait on Unsplash
  await Promise.all([...new Set(page.sections.flatMap((s) => s.media).filter((m) => m.startsWith('unsplash:')))].map((m) => photoExists(m.slice(9))));
  return putLock(async () => {
    const used = new Map(ctx.plan.pages.filter((p) => p.key !== key).flatMap((p) => p.sections.flatMap((s) => s.media.filter((m) => m.startsWith('unsplash:')).map((m) => [m, p.title] as const))));
    const twice = [...new Set(page.sections.flatMap((s) => s.media.filter((m) => used.has(m))))].map((m) => `${m} is already on the ${used.get(m)} page: choose another photograph, or none`);
    const problems = [
      ...twice,
      ...await pageProblems(page, ctx.plan, ctx.assets, askFamily(ctx), ctx.viewed, !!ctx.reference, ctx.reference ? allowedLinks(ctx) : undefined, { styles: ctx.styles, clips: ctx.cinema?.clips, models: ctx.gl?.models, pictures: ctx.depth?.pictures }),
      ...page.sections.flatMap((s) => chartFactProblems(s, JSON.stringify(ctx.brief))),
      ...shaderProblems(page.sections, ctx.brief),
      ...structureProblems(page, ctx),
      ...ownKitProblems(page, ctx),
    ];
    if (problems.length) return reply(`Not saved. ${problems.slice(0, 8).join('; ')}`, true);
    const before = ctx.plan.pages.find((p) => p.key === key)!;
    const next = keepLayout(page, before);
    ctx.plan = { ...ctx.plan, pages: ctx.plan.pages.map((p) => (p.key === key ? next : p)) };
    savePlan(ctx);
    recordOpening(next, ctx);
    wordsLane(ctx, key, 'working', `Wrote ${next.sections.length} sections`);
    compose(ctx, key);
    return reply({ ok: true });
  });
}

/** A page writer's done is refused this many times for an ask with no section; after that the page stands and the ask is reported. */
const ASK_REFUSALS = 2;
/** What a page writer is told when asks of its page have no section tagged with them. */
export const asksRefusal = (left: { id: string; said: string }[]) =>
  `Not finished: the person asked for ${left.map((a) => `“${a.said}” (${a.id})`).join('; ')}, and no section of this page is tagged with ${left.length === 1 ? 'it' : 'them'}. Put the page again with a section that does ${left.length === 1 ? 'it' : 'each'}, its "asks" naming the id (e.g. "asks": ["${left[0].id}"]), then call done.`;

/** One page's writer: its words, then done. Returns the agent, so a site-wide check can send the page back to it. */
async function pageWriter(ctx: Ctx, key: string, forms: string[], system: string, onStart?: () => void, o: { task?: string; lane?: string; maxTurns?: number } = {}): Promise<Agent> {
  let finished = false;
  let drafted = -1;
  let asksRefused = 0;
  const titleOf = (k: string) => ctx.plan.forms.find((f) => f.key === k)?.title ?? k;
  const tools: AnyTool[] = [
    ...contentTools(ctx, { onDone: () => undefined, who: key }).filter((t) => !['set_shell', 'put_page', 'remove_page', 'done'].includes(t.name)),
    def(tool('put_page', 'Puts your page: every section and every word. Its key, address and title are fixed. Put it again to change it.', { page: OBJECT }, async ({ page }) => putOwnPage(ctx, key, page))),
    def(tool('done', 'Finish: a one-line summary. Refused until your page is in, with the forms it holds.', { summary: z.string() }, async () => {
      const p = ctx.plan.pages.find((x) => x.key === key);
      if (!p?.sections.length) return reply('Put your page first (put_page).', true);
      const missing = forms.filter((f) => !p.sections.some((sec) => sec.copy.form === f));
      if (missing.length) return reply(`Not finished: ${missing.map(titleOf).join(', ')} belong${missing.length === 1 ? 's' : ''} on this page: put it again with a contact section whose copy.form is the form's key.`, true);
      // what the person asked for on this page has a section each (STUDIO_ASKS): refused twice at most, then reported after the build, never a failed plan
      const left = hasAsks(ctx) ? untaggedAsks(p, asksOfPage(ctx.brief, key)) : [];
      if (left.length && asksRefused < ASK_REFUSALS) { asksRefused++; return reply(asksRefusal(left), true); }
      if (left.length) log(`asks: ${p.title} was finished without a section for ${left.map((a) => `“${a.id}”`).join(', ')}`);
      finished = true;
      return reply('ok — finished; stop here.');
    })),
  ];
  const agent: Agent = {
    name: `page writer ${key}`, stream: true, model: model('PLAN'), effort: effort('GENERATE'), maxTurns: o.maxTurns ?? 24, system, tools,
    // its done accepted: no model call is paid to hear it
    endAfter: (t, said) => t === 'done' && said.startsWith('ok'),
    summarize: true, onThinking: thinking(`words-${key}`), onStart,
    onDraft: (toolName, input) => {
      if (toolName !== 'put_page') return;
      const v = partialJson(input) as { page?: { sections?: unknown[] } } | undefined;
      const count = v?.page?.sections?.length ?? 0;
      if (v?.page && count !== drafted) { drafted = count; emit({ type: 'site.draft', page: { ...v.page, key } }); }
    },
  };
  const p = ctx.plan.pages.find((x) => x.key === key)!;
  wordsLane(ctx, key, 'working', o.lane ?? 'Writing its words');
  const text = o.task ?? pageWriterTask(ctx, key, forms);
  try {
    await run(agent, text, `words-${key}`);
    for (let round = 1; !finished && round <= FIX_ROUNDS && !costStopped(); round++) await run(agent, 'You stopped before done. Put your page (fixing what was refused) and call done.', `words-${key}-${round}`);
  } catch (e) {
    if (abort.signal.aborted) throw e;
    log(`page writer ${key}: ${(e as Error).message}`);
  }
  if (!finished) { wordsLane(ctx, key, 'failed', 'Stopped before its page was in'); throw new Error(`The words for ${p.title} weren't finished`); }
  wordsLane(ctx, key, 'done', `${ctx.plan.pages.find((x) => x.key === key)?.sections.length ?? 0} sections`);
  return agent;
}

/**
 * How the home page is made: the shape drawn for this site (structure.ts, no model: what it opens with, the jobs after, how it ends), told up front so the
 * writer is never refused for an opening the last sites all used; in this design family's way of opening a page. A change keeps the shape it had.
 */
function homeShape(ctx: Ctx): string {
  if (ctx.editing) return `It opens the way this design family opens the home page, and ends as the family ends it.`;
  try {
    ctx.structure ??= structureFor(ctx.slug, ctx.brief, ctx.direction?.library?.id ?? ctx.direction?.family ?? null);
    return `${shapeText(ctx.structure)}\nIts first section is drawn the way this design family opens a page.`;
  } catch (e) {
    log(`structure: ${(e as Error).message}`);
    return `It opens the way this design family opens the home page, and ends as the family ends it.${openingsHint(ctx) ? ` ${openingsHint(ctx).replace(/<\/?last_sites>/g, '')}` : ''}`;
  }
}

/** One page writer's task: its page, its purpose, what the brief wants it to cover, its forms, and how it opens and ends. */
function pageWriterTask(ctx: Ctx, key: string, forms: string[]): string {
  const p = ctx.plan.pages.find((x) => x.key === key)!;
  const b = ctx.brief.pages.find((x) => x.key === key);
  const titleOf = (k: string) => ctx.plan.forms.find((f) => f.key === k)?.title ?? k;
  const home = p.path === '/';
  return [
    `Write the page ${p.title} (${p.path}), key "${key}".`,
    b?.purpose ? `Its purpose: ${b.purpose}` : '',
    // the brief's intents are what the page must do for its visitors: the kinds of its sections and their order are this page's to choose
    b?.sections.length ? `What the brief wants it to cover for its visitors (the content, not the order or the kinds of its sections):\n${b.sections.map((x) => `- ${x}`).join('\n')}` : '',
    forms.length ? `It holds the form${forms.length === 1 ? '' : 's'} ${forms.map((f) => `${f} (${titleOf(f)})`).join(', ')}.` : 'It holds no form.',
    hasAsks(ctx) ? pageAsksText(ctx.brief, key) : '',
    ctx.reference ? '' : home ? homeShape(ctx)
      : forms.length || isActionPage(p, ctx) ? 'The main action is this page\'s job: it may end by asking for it, the way the design family ends a page.'
      : 'Its last section isn\'t a call to action: the main action lives in the navigation\'s button. End it on its own last word.',
    ...(home || ctx.reference ? [] : innerDeal(ctx, key)),
    'Look at the photographs you might use, then put_page with this page, then done.',
  ].filter(Boolean).join('\n');
}

/** This inner page's own opening and arrangement (page-variety.ts), and the headings recent sites used: so inner pages, here and across sites, don't come out the same. */
function innerDeal(ctx: Ctx, key: string): string[] {
  if (!variety2()) return [];
  const inner = ctx.plan.pages.filter((x) => x.path !== '/').map((x) => x.key);
  const deal = dealPages(ctx.slug, inner, ctx.direction?.ids?.inner, (ctx.family?.photos ?? '') !== 'none').get(key);
  const used = recentHeadings(ctx.slug);
  return [
    ...(deal ? [
      `This page's opening, drawn for it (other pages of this site open differently): ${deal.opening}. Put it in the first section's intent so its writer builds exactly that.`,
      `Arrange the rest of this page mostly as ${deal.arrangement}; say so in the sections' intents.`,
    ] : []),
    ...(used.length ? [`Section headings other sites used lately; write this business's own, never these or the same pattern ("What your first … is like", "What happens after you …"): ${used.slice(0, 40).map((h) => `"${h}"`).join('; ')}.`] : []),
  ];
}

/** The page writers, at most MAX_PAGE_WRITERS at once: home first, the rest as soon as its prompt is cached. */
async function pageWriters(ctx: Ctx, keys: string[], formPage: Record<string, string>): Promise<Map<string, Agent>> {
  const agents = new Map<string, Agent>();
  if (!keys.length) return agents;
  const system = pageWriterSystem(ctx, formPage);
  const formsOf = (k: string) => ctx.plan.forms.filter((f) => (formPage[f.key] ?? '') === k).map((f) => f.key);
  const one = async (k: string, onStart?: () => void) => { agents.set(k, await pageWriter(ctx, k, formsOf(k), system, onStart)); };
  const queue = [...keys];
  const head = queue.shift()!;
  let opened!: () => void;
  const cached = new Promise<void>((r) => { opened = r; });
  const first = one(head, opened);
  await Promise.race([cached, first.catch(() => undefined), sleep(8000)]);
  const worker = async () => { for (let k = queue.shift(); k; k = queue.shift()) await one(k); };
  const results = await Promise.allSettled([first, ...Array.from({ length: Math.min(MAX_PAGE_WRITERS - 1, queue.length) }, worker)]);
  const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
  if (failed) throw failed.reason;
  return agents;
}

/**
 * The one run's Plan (`--through`), with the Build following it page by page (build-run --follow): the design, the
 * shell from the Brief (no model), a writer per page in parallel, a composer per page the moment its words land, and
 * each page handed to the Build in `pages/<key>.json`. Files in the job folder say what is ready: `shell.ready` and
 * `design.ready`. Pages written and composed by an earlier run of this same Brief (a retry) are kept.
 */
async function oneRun(ctx: Ctx, o: { prep?: string; dir: string; designed?: boolean }) {
  ctx.handoff = { dir: o.dir, versions: {}, sent: {} };
  // the job that prepared this site before Approve may still be making its media (a clip a page waits for): while its
  // files keep changing, a line says so, so the silence of waiting on it is not taken for Claude stopping (QA 2026-11-29)
  const prepBeat = o.prep ? setInterval(() => {
    try {
      const newest = Math.max(0, ...readdirSync(o.prep!, { recursive: true }).map((f) => { try { return statSync(path.join(o.prep!, String(f))).mtimeMs; } catch { return 0; } }));
      if (Date.now() - newest < 3 * 60_000) log('waiting on the media prepared before Approve');
    } catch { /* gone */ }
  }, 60_000) : undefined;
  prepBeat?.unref();
  mkdirSync(path.join(o.dir, 'pages'), { recursive: true });
  // the Brief's words and wishes: the design Studio keeps in it (prepared) can land mid-run and changes no page
  const briefHash = siteMapKey(ctx.brief);
  const throughFile = path.join(specDir(ctx.slug), 'through.json');
  const same = readJson<{ briefHash: string }>(throughFile)?.briefHash === briefHash;
  const before = ctx.plan;
  const { plan: shell, formPage } = shellFromBrief(ctx.brief);
  const kept = new Map(same ? before.pages.filter((p) => p.sections.length && ctx.composed[p.key] === wordsOf(p) && shell.pages.some((x) => x.key === p.key && x.path === p.path)).map((p) => [p.key, p] as const) : []);
  if (!same) ctx.composed = {};
  writeAtomic(throughFile, JSON.stringify({ briefHash }));
  // (a site map planned on a design already made, before Approve: the design stays)
  if (!o.designed) ctx.look = null;
  ctx.plan = { ...shell, ...(o.designed ? { chrome: ctx.plan.chrome, ...(ctx.plan.cinema ? { cinema: ctx.plan.cinema } : {}), ...(ctx.plan.depth ? { depth: ctx.plan.depth } : {}) } : {}), pages: shell.pages.map((p) => kept.get(p.key) ?? p) };
  savePlan(ctx);
  writeFileSync(path.join(o.dir, 'shell.ready'), new Date().toISOString());
  if (kept.size) emit({ type: 'note', text: `Kept ${kept.size} page${kept.size === 1 ? '' : 's'} already written for this brief` });

  // page writers start once the design family is known; composers once the look exists
  let known!: () => void;
  const directionKnown = new Promise<void>((r) => { known = r; });
  // while the design is on its way (made here, or by the job that prepared it before Approve), a heartbeat tells the
  // following Build the Plan is alive, so a slow design on a busy machine is waited for, not given up on
  const beat = setInterval(() => { try { writeFileSync(path.join(o.dir, 'design.wait'), new Date().toISOString()); } catch { /* the folder went */ } }, 20_000);
  const design = (o.designed ? Promise.resolve(known()) : throughDesign(ctx, o.prep, () => known())).finally(() => clearInterval(beat)).then(() => {
    writeFileSync(path.join(o.dir, 'design.ready'), new Date().toISOString());
    // pages written before the look arrived are composed now
    for (const p of ctx.plan.pages) compose(ctx, p.key);
  });
  // a site with film or depth plans its pages in the film's look or the depth world: those come with the look
  const needsWorld = (!!ctx.cinema && footageOn(ctx.slug)) || !!ctx.depth;
  await (needsWorld ? design : Promise.race([directionKnown, design]));
  // the site map planned before Approve for this same Brief (the design's job, `--pages`): its pages are handed over as they are, the rest planned here
  const followed = o.prep ? await (async () => { await design; return followPrepMap(ctx, o.prep!, briefHash); })() : { adopted: new Set<string>(), changed: null };
  const adopted = followed.adopted;
  const writers = pageWriters(ctx, ctx.plan.pages.filter((p) => !kept.has(p.key) && !adopted.has(p.key)).map((p) => p.key), formPage);
  const checked = followed.changed ? planStale(ctx, [...adopted], followed.changed, formPage) : Promise.resolve();
  const [designResult, writersResult] = await Promise.allSettled([design, writers, checked]);
  if (designResult.status === 'rejected') throw designResult.reason;
  if (writersResult.status === 'rejected') throw writersResult.reason;
  await composersFinished(ctx);

  // what only the whole site shows goes back to that page's writer, once (a map planned before Approve was checked there: nothing is planned again here)
  if (adopted.size && adopted.size === ctx.plan.pages.length && !followed.changed) return;
  const problems = [...await clipsReady(ctx), ...planProblems(ctx.plan, ctx.assets.map((a) => a.key), ...chosenMedia(ctx))];
  if (problems.length && !costStopped()) {
    for (const p of ctx.plan.pages) {
      const mine = problems.filter((x) => x.startsWith(`${p.title} → `));
      const agent = writersResult.value.get(p.key);
      if (mine.length && agent) await run(agent, `The site's checks found, on your page: ${mine.join('; ')}. Put the page again with these fixed, then done.`, `words-${p.key}-site`).catch((e) => log(`page writer ${p.key}: ${(e as Error).message}`));
    }
    await composersFinished(ctx);
  }
}

/** The media a page can show that are made while it is planned, each a list (`<kind>.json`) and a folder a key (`<kind>/<key>/`), beside the plan. */
const MEDIA_KINDS = ['pictures', 'videos', 'models'] as const;
const mirrored = new Map<string, number>();

/**
 * The media made in a background plan's folder (`from`), copied into this site's as each is ready (its folder there): its lists merged by key, a folder
 * copied again only when it changed. Read every few hundred ms while the map is followed: a depth picture cut after its page was planned still arrives.
 */
function mirrorMedia(from: string, ctx: Ctx) {
  const slug = ctx.slug;
  for (const kind of MEDIA_KINDS) {
    const list = readJson<{ key: string }[]>(path.join(from, `${kind}.json`));
    if (!Array.isArray(list) || !list.length) continue;
    const to = path.join(specDir(slug), `${kind}.json`);
    const mine = readJson<{ key: string }[]>(to) ?? [];
    const ready = list.filter((x) => existsSync(path.join(from, kind, x.key)));
    let changed = false;
    for (const x of ready) {
      const src = path.join(from, kind, x.key);
      const stamp = (() => { try { return readdirSync(src).reduce((n, f) => n + statSync(path.join(src, f)).mtimeMs, 0); } catch { return 0; } })();
      if (mirrored.get(`${kind}/${x.key}`) === stamp) continue;
      cpSync(src, path.join(specDir(slug), kind, x.key), { recursive: true, force: true });
      mirrored.set(`${kind}/${x.key}`, stamp);
      changed = true;
    }
    const merged = [...mine.filter((m) => !ready.some((x) => x.key === m.key)), ...ready];
    if (changed || JSON.stringify(merged) !== JSON.stringify(mine)) writeAtomic(to, JSON.stringify(merged, null, 2));
    // and they are this run's own chosen media: the plan check refuses a page that shows one it doesn't know of (2026-11-27: it failed every site whose
    // prepared pages showed a 3D model, a depth photo or a clip)
    for (const x of ready as { key: string; files?: { scrub?: unknown } }[]) {
      if (kind === 'models') ctx.gl?.models.chosen.add(x.key);
      else if (kind === 'pictures') ctx.depth?.pictures.prepared.add(x.key);
      else { ctx.cinema?.clips.chosen.add(x.key); if (x.files?.scrub) ctx.cinema?.clips.scroll.add(x.key); }
    }
  }
}

/** The clips, models and depth pictures a prepared page names that aren't finished in the prep folder (listed in its record, files present). */
function unreadyMedia(page: PlanPage, root: string): string[] {
  const refs = page.sections.flatMap((s) => [...s.media, ...(Array.isArray(s.copy.items) ? s.copy.items.flatMap((it) => (typeof it === 'object' && it && typeof (it as { media?: unknown }).media === 'string' ? [(it as { media: string }).media] : [])) : [])]);
  const kinds: Record<string, (typeof MEDIA_KINDS)[number]> = { video: 'videos', model: 'models', scene: 'pictures' };
  return [...new Set(refs)].filter((r) => {
    const [prefix, key] = r.split(':');
    const kind = kinds[prefix];
    if (!kind || !key) return false;
    const listed = readJson<{ key: string }[]>(path.join(root, `${kind}.json`)) ?? [];
    return !listed.some((x) => x.key === key) || !existsSync(path.join(root, kind, key));
  });
}

/**
 * A site map planned before Approve (the design's LOOK job with `--pages`, in its own folder), taken by the one run's Plan: each page it planned for this
 * same Brief (`map.key` = this Brief's `siteMapKey`) adopted as it is — its words and layout, its lanes said done — and handed to the Build, as the map
 * goes on (a page it plans after Approve arrives here when it is done); followed until the map is ready or its job ended. The pages adopted, by key.
 */
async function followPrepMap(ctx: Ctx, prep: string, key: string): Promise<{ adopted: Set<string>; changed: string | null }> {
  const adopted = new Set<string>();
  let changed: string | null = null;
  const mapKey = () => readJson<{ key: string }>(path.join(prep, 'map.key'))?.key ?? null;
  // a design-only job (no map), or a map planned for the Brief as it was: nothing to take
  if (!existsSync(path.join(prep, 'map.key')) && existsSync(path.join(prep, 'prep.end'))) return { adopted, changed };
  await waitUntil(() => mapKey() !== null, () => existsSync(path.join(prep, 'prep.end')), 30_000);
  // a map planned for the brief as it was (an answer or an edit came after it began): taken all the same, and each of its pages is checked against
  // what changed since by its own writer, in parallel (planStale): planning every page again from nothing cost minutes (2026-12-02: an address added
  // just before Approve threw away a whole site map, and the job that made it planned the same pages again beside the new one)
  if (!mapKey()) return { adopted, changed };
  if (mapKey() !== key) {
    changed = briefChanges(readJson<SiteBrief>(path.join(prep, 'brief.json')), ctx.brief);
    emit({ type: 'note', text: changed ? 'The site map planned before Approve is kept: each page is checked against what changed in the brief since' : 'The site map planned before Approve is kept' });
  }
  const pagesDir = path.join(prep, 'pages');
  const versions: Record<string, number> = {};
  const waiting = new Map<string, string[]>();
  const root = path.join(prep, 'prep', ctx.slug);
  const structure = readJson<Structure>(path.join(root, 'structure.json'));
  if (structure) { ctx.structure = structure; try { writeFileSync(path.join(specDir(ctx.slug), 'structure.json'), JSON.stringify(structure, null, 2)); } catch { /* the next site reads it from the prep's record */ } }
  const take = () => {
    if (!existsSync(pagesDir)) return;
    for (const f of readdirSync(pagesDir).filter((x) => x.endsWith('.json'))) {
      const got = readJson<{ v: number; page: PlanPage; waiting?: string[] }>(path.join(pagesDir, f));
      const page = got?.page;
      if (!page?.sections?.length || got!.v <= (versions[page.key] ?? 0) || !ctx.plan.pages.some((p) => p.key === page.key && p.path === page.path)) continue;
      // a page part-composed (its composer still deciding some sections): its sections that are composed go to their writers now; the page is taken when whole
      if (got!.waiting?.length) { if (!unreadyMedia(page, root).length) { versions[page.key] = got!.v; handOff(ctx, page.key, { page, waiting: got!.waiting }); } continue; }
      // a page whose clips, models or depth pictures aren't finished isn't taken: Approve can stop the prep mid-encode, and a page naming a
      // half-made clip failed the plan's check (2026-11-28: emberoak); unless they land while the map is followed, its writer plans it again
      const missing = unreadyMedia(page, root);
      if (missing.length) { waiting.set(page.key, missing); continue; }
      waiting.delete(page.key);
      versions[page.key] = got!.v;
      ctx.plan = { ...ctx.plan, pages: ctx.plan.pages.map((p) => (p.key === page.key ? page : p)) };
      ctx.composed[page.key] = wordsOf(page);
      writeAtomic(composedFile(ctx.slug), JSON.stringify(ctx.composed));
      savePlan(ctx);
      recordOpening(page, ctx);
      wordsLane(ctx, page.key, 'done', 'Planned before you approved');
      emit({ type: 'build.agent', id: `compose-${page.key}`, label: `Layout: ${page.title}`, model: model('PLAN'), state: 'done', text: 'Planned before you approved' });
      adopted.add(page.key);
      handOff(ctx, page.key);
    }
  };
  // its media (depth pictures, film clips) come with it, as each is made: a section waits for its own (build-run's mediaReady), so the map is followed to
  // its job's end when it has any
  const media = () => MEDIA_KINDS.some((k) => existsSync(path.join(root, `${k}.json`)));
  const over = () => existsSync(path.join(prep, 'prep.end')) || (existsSync(path.join(prep, 'map.ready')) && !media());
  while (!over() && !abort.signal.aborted) { mirrorMedia(root, ctx); take(); await sleep(250); }
  mirrorMedia(root, ctx);
  take();
  if (adopted.size) emit({ type: 'note', text: `${adopted.size} of ${ctx.plan.pages.length} pages were planned before you approved` });
  for (const [k, m] of waiting) log(`prepared page ${k} not taken: its media weren't finished before Approve (${m.join(', ')})`);
  return { adopted, changed };
}

/** What a brief says differently from the one a site map was planned for, a line each ("contact.address: (none) → 12 Mill Lane"), or null. */
export function briefChanges(before: SiteBrief | null, now: SiteBrief): string | null {
  if (!before) return null;
  const skip = /^(prepared|openQuestions|kit)(\.|$)/;
  const flat = (o: unknown, at = '', out: Record<string, string> = {}) => {
    if (o && typeof o === 'object' && !Array.isArray(o)) for (const [k, v] of Object.entries(o)) flat(v, at ? `${at}.${k}` : k, out);
    else if (!skip.test(at)) out[at] = JSON.stringify(o);
    return out;
  };
  const a = flat(before), b = flat(now);
  const shown = (v: string | undefined) => (v === undefined || v === '""' || v === '[]' || v === 'null' ? '(none)' : v.length > 300 ? `${v.slice(0, 300)}…` : v);
  const lines = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]).sort().map((k) => `- ${k}: ${shown(a[k])} → ${shown(b[k])}`);
  return lines.length ? lines.join('\n').slice(0, 4000) : null;
}

/**
 * The pages taken from a site map planned for the brief as it was: each one's writer is told what changed since and puts its page again only where that
 * concerns it (an address, hours, a service it shows); the build rewrites just the sections that changed (their own content decides: build-run `kept`).
 */
async function planStale(ctx: Ctx, keys: string[], changed: string, formPage: Record<string, string>): Promise<void> {
  if (!keys.length) return;
  const system = pageWriterSystem(ctx, formPage);
  const formsOf = (k: string) => ctx.plan.forms.filter((f) => (formPage[f.key] ?? '') === k).map((f) => f.key);
  const task = (k: string) => {
    const p = ctx.plan.pages.find((x) => x.key === k)!;
    return [
      `Your page ${p.title} (${p.path}) was planned before the brief's last changes. Here it is as planned:`,
      `<page>${JSON.stringify(p)}</page>`,
      `What changed in the brief since:\n${changed}`,
      'If none of these changes concerns this page, call done now. If one does, put_page again with only that changed (every other section and word kept as it is), then done.',
    ].join('\n\n');
  };
  const queue = [...keys];
  const one = async () => {
    for (let k = queue.shift(); k; k = queue.shift()) {
      await pageWriter(ctx, k, formsOf(k), system, undefined, { task: task(k), lane: 'Checking it against the brief', maxTurns: 6 }).catch((e: Error) => log(`page ${k}: checking it against the brief: ${e.message}`));
    }
  };
  await Promise.all(Array.from({ length: Math.min(MAX_PAGE_WRITERS, keys.length) }, one));
}

/* ---------- main ---------- */

/** A run's shared state for this site: what is on disk of it (its uploads, plan, look, media), and how this mode works. */
function newCtx(slug: string, brief: SiteBrief, mode: string): Ctx {
  const assets = readAssets(slug);
  const existing = readPlan(slug);
  // a site rebuilt from an existing one, once it has really been read; a brief edited since still rules
  const reference = brief.source?.exploredAt ? readReference(slug) : null;
  const follow = !!reference && brief.source?.design !== 'new';
  return {
    slug, brief, assets, direction: null, family: null, reuse: null, viewed: new Set(), contentDone: false, lookDone: false, look: readLook(slug), editing: mode === 'edit', missingToldOnce: false, picturesToldOnce: false,
    composed: readComposed(slug), composing: new Map(), recompose: new Set(), pieces: new Map(), check: null, types: null,
    reference, follow, ingested: readIngested(slug),
    styles: stylesOf(brief),
    worldBy: mode === 'prelook' || process.argv.includes('--through') ? 'look' : 'content',
    owners: new Map(),
    handoff: null,
    gl: stylesOf(brief).includes('webgl') ? { models: { chosen: new Set(readModels(slug).map((m) => m.key)), records: () => readModels(slug) }, seen: new Map(), preparing: new Map(), failed: new Map() } : null,
    depth: stylesOf(brief).includes('depth') ? { pictures: { prepared: new Set(readPictures(slug).map((p) => p.key)), records: () => readPictures(slug) } } : null,
    cinema: stylesOf(brief).includes('cinematic') ? { clips: { chosen: new Set(readVideos(slug).map((v) => v.key)), scroll: new Set(readVideos(slug).filter((v) => v.files.scrub).map((v) => v.key)) }, seen: new Map(), preparing: new Map(), failed: new Map() } : null,
    // a run from the start on a rebuilt site begins clean, so nothing of an earlier read stays
    plan: (reference && mode === 'build' ? null : existing) ?? sitePlanSchema.parse({ forms: brief.contact.forms.map((f) => siteFormSchema.parse(f)) }),
  };
}

/**
 * The prompts a site's planners read, rendered for a site already on disk, with no model and nothing written (2026-11-27): the
 * composers' system prompt and the home page's composer text, the page writers' system prompt and the home writer's task, the content
 * agent's text and the kit digests, each with its size.
 *   bun studio/builder/src/site/plan-run.ts --show-prompts --slug <slug> [--out <dir>]
 */
async function showPrompts() {
  const slug = need('slug');
  const out = arg('out');
  const brief = readBrief(path.join(specDir(slug), 'brief.json'));
  const ctx = newCtx(slug, brief, 'show');
  ctx.worldBy = 'look';
  ctx.direction = readFullDirection(slug);
  ctx.family = familyOf(ctx.direction);
  if (existsSync(piecesDir(slug))) for (const n of readdirSync(piecesDir(slug))) ctx.pieces.set(n, readFileSync(path.join(piecesDir(slug), n), 'utf8'));
  const { formPage } = shellFromBrief(brief);
  const home = ctx.plan.pages.find((p) => p.path === '/') ?? ctx.plan.pages[0];
  if (!home || !ctx.look) { console.log(`${slug} has no plan or look to render prompts from`); process.exit(1); }
  const formsOf = (k: string) => ctx.plan.forms.filter((f) => (formPage[f.key] ?? '') === k).map((f) => f.key);
  const parts: [string, string][] = [
    ['composer-system', composerSystem(ctx, blocksOn(brief) && !!ctx.direction)],
    ['composer-home', composerText(ctx, home, null, blocksOn(brief) && !!ctx.direction)],
    ['page-writer-system', pageWriterSystem(ctx, formPage)],
    ['page-writer-home', pageWriterTask(ctx, home.key, formsOf(home.key))],
    ['content-agent', contentText(ctx, ctx.assets, styleHint(ctx), '', '')],
    ['kit-compose', siteKitDigest(ctx, 'compose')],
    ['kit-content', siteKitDigest(ctx, 'content')],
    ['industry-notes', industryNotes(brief)],
    ['design-family', ctx.family ? familyForContent(ctx.family, ctx.direction) : ''],
  ];
  if (out) mkdirSync(out, { recursive: true });
  for (const [name, text] of parts) {
    console.log(`${name.padEnd(20)} ${String(Buffer.byteLength(text)).padStart(7)} B`);
    if (out) writeFileSync(path.join(out, `${slug}.${name}.md`), text);
  }
  const recent = recentOpenings(slug, OPENING_RUN);
  console.log(`last ${OPENING_RUN} home openings: ${recent.map((r) => `${r.slug} ${r.kind}${r.family ? `/${r.family}` : ''}`).join(' · ') || 'none'}`);
  const problems = structureProblems(home, ctx, recent);
  console.log(`this home page's own opening (${home.sections[0]?.kind}), checked as if new: ${problems.join(' | ') || 'allowed'}`);
  process.exit(0);
}

/**
 * The take-over of a site map planned before Approve, checked on a finished prep job's own files, with no model and nothing of the site's touched (its
 * media are copied into a scratch folder): the plan check a one run ends with, on the adopted plan and the media taken with it. Exit 1 when it refuses any.
 *   bun studio/builder/src/site/plan-run.ts --check-adopt <prep job folder> --slug <slug>
 */
async function checkAdopt(prep: string) {
  const slug = need('slug');
  const root = path.join(path.resolve(prep), 'prep', slug);
  process.env.STUDIO_SITE_SPEC_ROOT = mkdtempSync(path.join(tmpdir(), 'adopt-'));
  mkdirSync(specDir(slug), { recursive: true });
  const ctx = newCtx(slug, readBrief(path.join(root, 'brief.json')), 'check');
  const planned = sitePlanSchema.parse(JSON.parse(readFileSync(path.join(root, 'plan.json'), 'utf8')));
  ctx.plan = planned;
  mirrorMedia(root, ctx);
  const found = planProblems(ctx.plan, ctx.assets.map((a) => a.key), ...chosenMedia(ctx)).filter((x) => /wasn't (chosen|prepared)/.test(x));
  console.log(found.length ? `refused:\n${found.join('\n')}` : `ok: ${planned.pages.length} pages and their media are taken as chosen`);
  process.exit(found.length ? 1 : 0);
}

async function main() {
  const adopt = arg('check-adopt');
  if (adopt) return checkAdopt(adopt);
  const slug = need('slug');
  need('job');
  const briefFile = need('brief');
  need('dir');
  const mode = arg('mode') ?? 'build';
  // a design made in the background works in a folder of its own, with the project's uploads and the design it moves on from
  const specRoot = arg('spec-root');
  if (specRoot) {
    process.env.STUDIO_SITE_SPEC_ROOT = path.resolve(specRoot);
    prepareSpecRoot(slug, arg('from-prep'));
  }
  setMaxCost(Number(arg('max-cost') ?? 8));
  const problem = authProblem() ?? modelProblem(['PLAN', 'JUDGE'], ['GENERATE', 'SMALL']);
  if (problem) { emit({ type: 'error', message: problem, phase: 'plan' }); process.exit(1); }

  const brief = readBrief(briefFile);
  writeAtomic(path.join(specDir(slug), 'brief.json'), JSON.stringify(brief, null, 2));
  const ctx = newCtx(slug, brief, mode);
  // a depth site that plans its pages here: the picture process loads its models now, while the design is made (a page planner preparing a photo for
  // depth waited 14 s for them every time). Not when the pages come from the job before Approve (`--prep`): its own process has them.
  if (ctx.depth && (mode === 'prelook' ? process.argv.includes('--pages') : !process.argv.includes('--prep') && mode !== 'look')) warmPictures();
  const { assets, follow, reference } = ctx;

  emit({ type: 'phase', phase: 'plan', label: 'Reading the brief' });
  if (mode !== 'build') {
    emit({ type: 'site.plan', plan: ctx.plan });
    if (ctx.look) emit({ type: 'site.look', look: ctx.look });
  }
  emit({ type: 'phase', phase: 'design', label: mode === 'prelook' ? 'Designing the look' : 'Planning the pages and the look' });

  if (mode === 'build' && process.argv.includes('--through')) {
    await oneRun(ctx, { prep: arg('prep'), dir: need('dir') });
  } else if (mode === 'prelook') {
    // the design for the Brief as it is, made while the person is still in the interview or on the Brief (a LOOK job):
    // the same library judge and tailor, or inventor and art director, as a Plan; nothing of the project's is touched
    const another = process.argv.includes('--another');
    // whose design this is (a Plan only follows a design made for its own Brief), and, once chosen, that the direction
    // in the folder is this job's: the one copied in from before is what it moves on from, not what it chose
    writeAtomic(path.join(need('dir'), 'prep.key'), siteLookKey(brief));
    // `--reuse-prep`: the design is the one an earlier background job made for this same design key (its folder): taken as it is, so only the map is planned
    const reuse = arg('reuse-prep');
    const reused = reuse ? readJson<{ key: string; look: unknown }>(path.join(reuse, 'look.out.json')) : null;
    const reusedLook = reused?.key === siteLookKey(brief) ? siteLookSchema.safeParse(reused.look) : null;
    if (reusedLook?.success && await applyDesign(ctx, path.join(reuse!, 'prep', slug), reusedLook.data)) {
      writeAtomic(path.join(need('dir'), 'direction.ready'), new Date().toISOString());
      ctx.composed = {};
    } else {
    const old = another ? readFullDirection(slug) : null;
    const previous = another ? ctx.look : null;
    await setDirection(ctx, old);
    writeAtomic(path.join(need('dir'), 'direction.ready'), new Date().toISOString());
    rmSync(piecesDir(slug), { recursive: true, force: true });
    ctx.composed = {};
    ctx.look = null;
    await lookAgent(ctx, previous ? `The design the person saw before, which they want to move away from: ${previous.summary} (${previous.type.heading} + ${previous.type.body}, accent ${previous.palette.light.accent}). Make something clearly different.` : '');
    }
    if (!ctx.look) throw new Error('The design wasn’t finished');
    const out = {
      key: siteLookKey(brief),
      look: ctx.look,
      family: { name: ctx.family?.name ?? '', idea: ctx.family?.idea ?? ctx.direction?.summary ?? '' },
      ...(ctx.direction?.library ? { library: { id: ctx.direction.library.id, name: ctx.direction.library.name, score: ctx.direction.library.score } } : {}),
      ...(savedLooksOnly() ? { savedOnly: true } : {}),
      world: { ...(ctx.plan.cinema ? { cinema: ctx.plan.cinema } : {}), ...(ctx.plan.depth ? { depth: ctx.plan.depth } : {}) },
    };
    writeAtomic(path.join(need('dir'), 'look.out.json'), JSON.stringify(out, null, 2));
    // `--pages`: the site map too, on this design, while the person reads the Brief (the one run's Plan takes its pages at Approve: followPrepMap)
    if (process.argv.includes('--pages')) {
      // the design is in the Brief now, not when the map is done (the API merges it on this line)
      emit({ type: 'site.prepared' } as unknown as Parameters<typeof emit>[0]);
      const key = siteMapKey(brief);
      writeAtomic(path.join(need('dir'), 'map.key'), JSON.stringify({ key }));
      emit({ type: 'phase', phase: 'plan', label: 'Planning the pages' });
      await oneRun(ctx, { dir: need('dir'), designed: true });
      writeAtomic(path.join(need('dir'), 'map.ready'), JSON.stringify({ key, pages: ctx.plan.pages.length, at: new Date().toISOString() }));
      writeAtomic(path.join(need('dir'), 'look.out.json'), JSON.stringify({ ...out, map: { key, pages: ctx.plan.pages.length } }, null, 2));
    }
    emit({ type: 'phase', phase: 'done', label: 'Done' });
    process.exit(0);
  } else if (mode === 'look') {
    // "another look" on a site rebuilt as it is: a new composition, in its colours and type
    const old = readFullDirection(slug);
    await setDirection(ctx, old?.from === 'site' ? null : old);
    if (follow && ctx.direction) { ctx.direction = { ...ctx.direction, from: 'site-redrawn' }; writeDirection(slug, ctx.direction); }
    const previous = ctx.look;
    ctx.look = null;
    // a new look is a new design: new pieces, and every page composed again
    rmSync(piecesDir(slug), { recursive: true, force: true });
    ctx.composed = {};
    await lookAgent(ctx, follow && previous
      ? `This site keeps its colours, its type and its logo: ${JSON.stringify(previous.palette)}, ${previous.type.heading} + ${previous.type.body}. The person wants another take on how it is composed: follow the direction's hero, header and rhythm, and write a new language and pieces.`
      : previous ? `The site's current look, which the person wants to move away from: ${previous.summary} (${previous.type.heading} + ${previous.type.body}, accent ${previous.palette.light.accent}). Make something clearly different.` : '');
  } else if (mode === 'recompose') {
    // the same words, look and pieces, composed again: how an existing site is tried with the kit's ready-made sections
    ctx.direction = readFullDirection(slug);
    ctx.family = familyOf(ctx.direction);
    if (existsSync(piecesDir(slug))) for (const n of readdirSync(piecesDir(slug))) ctx.pieces.set(n, readFileSync(path.join(piecesDir(slug), n), 'utf8'));
    if (blocksOn(brief) && ctx.look && !ctx.look.voice) await voiceAgent(ctx);
    ctx.composed = {};
    for (const p of ctx.plan.pages) compose(ctx, p.key);
  } else if (mode === 'edit') {
    const request = readFileSync(need('prompt'), 'utf8').trim();
    // the pages composed again keep to the site's family, whatever is asked of the words
    ctx.direction = readFullDirection(slug);
    ctx.family = familyOf(ctx.direction);
    await editAgent(ctx, request, targetBlock(readTargetFile(arg('target'))));
    // only the pages whose words changed are composed again
    for (const p of ctx.plan.pages) compose(ctx, p.key);
  } else {
    if (follow && reference) {
      ctx.direction = directionFromSite(reference.design, brief);
      writeDirection(slug, ctx.direction);
    } else await setDirection(ctx);
    // a plan run from the start: nothing of an earlier design stays
    rmSync(piecesDir(slug), { recursive: true, force: true });
    ctx.composed = {};
    ctx.look = null;
    if (follow) emit({ type: 'note', text: 'Read the brief and what was read from the site' });
    const results = await Promise.allSettled([contentAgent(ctx), lookAgent(ctx)]);
    const failed = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    if (failed.length) throw failed[0].reason;
  }

  await composersFinished(ctx);
  if (costStopped()) throw new Error(`Stopped at the cost limit`);
  emit({ type: 'phase', phase: 'check', label: 'Checking' });
  const look = ctx.look ?? readLook(slug);
  const errors = [...await clipsReady(ctx), ...planProblems(ctx.plan, assets.map((a) => a.key), ...chosenMedia(ctx)), ...(look ? contrastIssues(look) : ['There is no look'])];
  // clips chosen and then left out of every page aren't carried into the site
  if (ctx.cinema && !errors.length) {
    // clips named in a section's media or its items (acts, a split, a gallery)
    const named = ctx.plan.pages.flatMap((p) => p.sections.flatMap((s) => [...s.media, ...(Array.isArray(s.copy.items) ? s.copy.items.flatMap((it) => (typeof it === 'object' && typeof it.media === 'string' ? [it.media] : [])) : [])]));
    const used = new Set(named.filter((m) => m.startsWith('video:')).map((m) => m.slice(6)));
    for (const v of readVideos(slug)) if (!used.has(v.key)) dropVideo(slug, v.key);
  }
  if (ctx.gl && !errors.length) {
    const used = new Set(ctx.plan.pages.flatMap((p) => p.sections.flatMap(modelRefs)).map((m) => m.replace(/^model:/, '')));
    for (const m of readModels(slug)) if (!used.has(m.key)) dropModel(slug, m.key);
  }
  if (ctx.depth && !errors.length) {
    const used = new Set(ctx.plan.pages.flatMap((p) => p.sections.flatMap(sceneRefs)).map((m) => m.slice(6)));
    for (const p of readPictures(slug)) if (!used.has(p.key)) dropPicture(slug, p.key);
  }
  const warnings = ctx.plan.pages.reduce((n, p) => n + p.sections.filter((s) => s.samples.length).length, 0);
  emit({ type: 'spec.check', ok: !errors.length, errors: errors.length, warnings, round: 1 });
  if (errors.length) {
    emit({ type: 'error', message: errors.slice(0, 3).join('; '), phase: 'check' });
    process.exit(2);
  }
  emit({ type: 'phase', phase: 'done', label: 'Done' });
  process.exit(0);
}

/**
 * The style rules on made-up pages: a standard site, each style alone as before, and Premium combinations.
 *   bun studio/builder/src/site/plan-run.ts --self-test
 */
async function selfTest() {
  const sec = (id: string, motion: string[] = [], media: string[] = [], copy: Record<string, unknown> = {}, kind = 'custom') => ({ id, kind, heading: 'A heading', motion, media, copy: { ...(media.length ? { alts: media.map(() => 'What it shows') } : {}), ...copy } });
  const page = (sections: unknown[], path = '/') => planPageSchema.parse({ key: path === '/' ? 'home' : 'about', path, title: 'T', sections });
  const plan = sitePlanSchema.parse({});
  const items = (n: number, extra: (i: number) => Record<string, unknown> = () => ({})) => Array.from({ length: n }, (_, i) => ({ title: `Item ${i + 1}`, text: 'Words', ...extra(i) }));
  const camera = { key: 'camera', looks: [], hotspots: [], materials: [], meshes: 5, cut: [{}, {}, {}, {}], turn: { frames: 48, size: 960 } } as unknown as SiteModel;
  const clips: Clips = { chosen: new Set(['reel', 'sea', 'fire']), scroll: new Set() };
  const models: Models = { chosen: new Set(['camera']), records: () => [camera] };
  const pictures: Pictures = { prepared: new Set(), records: () => [] };
  const st = (styles: Style[]): PageStyle => ({ styles, clips: styles.includes('cinematic') ? clips : undefined, models: styles.includes('webgl') || styles.includes('depth') ? models : undefined, pictures: styles.includes('depth') ? pictures : undefined });
  const calm = (id: string) => sec(id, [], [], { body: 'Calm words.' }, 'story');
  const reel = sec('opening', ['video-reel'], ['video:reel']);
  const band = (id: string) => sec(id, ['video-band'], ['video:sea']);
  const breakdown = sec('made', ['parts-breakdown'], ['model:camera'], { items: items(3, (i) => ({ part: String(i + 1) })) });
  const viewer = sec('hold', ['product-viewer'], ['model:camera']);
  const land = (id: string) => sec(id, ['depth-landscape']);
  const all3: Style[] = ['cinematic', 'depth', 'webgl'];
  const cases: [string, ReturnType<typeof page>, Style[], string | null][] = [
    // a standard site and each style alone, as before
    ['a plain page on a standard site', page([sec('hero', [], [], {}, 'hero'), calm('story')]), [], null],
    ['a clip on a standard site', page([band('film')]), [], "isn't cinematic"],
    ['a depth piece on a cinematic site', page([reel, calm('a'), land('world')]), ['cinematic'], "doesn't have"],
    ['four clips on a cinematic site, as before', page([reel, calm('a'), band('b'), calm('c'), band('d'), calm('e'), sec('f', ['video'], ['video:fire'])]), ['cinematic'], 'three at most'],
    ['live 3D on a depth site', page([land('world'), calm('a'), viewer]), ['depth'], "doesn't have"],
    ['a breakdown on a depth site', page([land('world'), calm('a'), breakdown]), ['depth'], null],
    ['a breakdown on a WebGL site', page([viewer, calm('a'), breakdown]), ['webgl'], "doesn't have"],
    ['a viewer on a WebGL site', page([calm('a'), viewer]), ['webgl'], null],
    // Premium
    ['the full premium home page', page([reel, calm('a'), breakdown, calm('b'), viewer, calm('c'), band('close')]), all3, null],
    ['five heavy moments', page([reel, calm('a'), breakdown, calm('b'), viewer, calm('c'), land('w'), calm('d'), band('close')]), all3, 'four at most'],
    ['two heavy moments in a row', page([reel, breakdown, calm('a')]), all3, 'calm section between'],
    ['two styles in one section', page([calm('a'), sec('mixed', ['video-band', 'product-viewer'], ['video:sea', 'model:camera'])]), all3, 'one style a section'],
    ['all three styles on an inner page', page([calm('a'), band('b'), calm('c'), breakdown, calm('d'), viewer], '/about'), all3, 'at most two styles'],
    ['two styles on an inner page', page([calm('a'), band('b'), calm('c'), viewer], '/about'), all3, null],
    ['a model live and taken apart on depth + webgl', page([land('w'), calm('a'), breakdown, calm('b'), viewer]), ['depth', 'webgl'], null],
    ['a model with no move on depth + webgl', page([calm('a'), sec('m', [], ['model:camera'])]), ['depth', 'webgl'], 'parts-breakdown or scroll-turn'],
    ['a clip on depth + webgl', page([calm('a'), band('b')]), ['depth', 'webgl'], "isn't cinematic"],
    ['live 3D on cinematic + depth', page([reel, calm('a'), viewer]), ['cinematic', 'depth'], "doesn't have"],
    ['a film and a world on cinematic + depth', page([reel, calm('a'), land('w'), calm('b'), band('close')]), ['cinematic', 'depth'], null],
    ['a model not chosen on a premium site', page([calm('a'), sec('m', ['product-viewer'], ['model:kettle'])]), all3, "hasn't been chosen"],
  ];
  let failed = 0;
  for (const [name, p, styles, needle] of cases) {
    const out = await pageProblems(p, plan, [], null, new Set(), false, undefined, st(styles));
    const pass = needle === null ? out.length === 0 : out.some((x) => x.includes(needle));
    if (!pass) { failed++; console.log(`FAIL ${name}: ${out.join(' | ') || 'no problems'}`); }
  }
  // how pages open and end (2026-11-27): only the home page and the action's pages end on a cta; no fourth home opening in a row
  const brief = siteBriefSchema.parse({ site: { name: 'Crumb', oneLiner: 'Cakes in Bath' }, pages: [{ key: 'home', title: 'Home', path: '/' }, { key: 'about', title: 'About', path: '/about' }, { key: 'visit', title: 'Visit', path: '/visit' }] });
  const shell = sitePlanSchema.parse({ nav: { links: [], cta: { label: 'Order a cake', page: 'order' } } });
  const fake = (over: Partial<Ctx> = {}) => ({ slug: 'self-test', brief, plan: shell, direction: null, reference: null, editing: false, ...over }) as Ctx;
  const pg = (key: string, path: string, kinds: string[], copy: Record<string, unknown> = {}) => planPageSchema.parse({ key, path, title: key[0].toUpperCase() + key.slice(1), sections: kinds.map((k, i) => ({ id: `s${i}`, kind: k, heading: 'H', copy: i === kinds.length - 1 ? copy : {} })) });
  const heroes = [{ kind: 'hero' }, { kind: 'hero' }, { kind: 'hero' }];
  const shapes: [string, PlanPage, Ctx, { kind: string }[], string | null][] = [
    ['an inner page closing on a cta', pg('about', '/about', ['intro', 'story', 'cta']), fake(), [], 'doesn\'t end on a call to action'],
    ['a visit page ends on its own words (a visit is read, not done)', pg('visit', '/visit', ['intro', 'map', 'cta']), fake(), [], 'doesn\'t end on a call to action'],
    ['a booking page may close on one', pg('book', '/book', ['intro', 'events', 'cta']), fake(), [], null],
    ['the nav button\'s page may', pg('order', '/order', ['intro', 'cta']), fake(), [], null],
    ['a page holding a form may', pg('cakes', '/cakes', ['gallery', 'cta'], { form: 'cake' }), fake(), [], null],
    ['the home page may, with no drawn shape', pg('home', '/', ['intro', 'gallery', 'cta']), fake(), heroes, null],
    ['a home page ending against its drawn shape', pg('home', '/', ['intro', 'gallery', 'cta']), fake({ structure: { archetype: 'place', name: 'place', open: { job: 'o', kinds: ['intro'] }, body: [], end: { job: 'how to get there', kinds: ['map', 'contact'] }, why: '' } as Structure }), [], 'its shape ends with "map" or "contact"'],
    ['a home page ending as its shape says', pg('home', '/', ['intro', 'gallery', 'map']), fake({ structure: { archetype: 'place', name: 'place', open: { job: 'o', kinds: ['intro'] }, body: [], end: { job: 'how to get there', kinds: ['map', 'contact'] }, why: '' } as Structure }), [], null],
    ['an inner page ending on its own content', pg('about', '/about', ['intro', 'story', 'team']), fake(), [], null],
    ['a fourth hero opening in a row', pg('home', '/', ['hero', 'gallery']), fake(), heroes, 'opened their home page with a "hero"'],
    ['another opening after three heroes', pg('home', '/', ['gallery', 'story']), fake(), heroes, null],
    ['a hero after mixed openings', pg('home', '/', ['hero', 'story']), fake(), [{ kind: 'hero' }, { kind: 'intro' }, { kind: 'hero' }], null],
    ['a banner the person asked for', pg('home', '/', ['hero', 'story']), fake({ brief: { ...brief, design: { ...brief.design, fromPerson: true, direction: 'A full-screen photo of the shop at the top' } } }), heroes, null],
    ['a change the person asked for', pg('about', '/about', ['intro', 'cta']), fake({ editing: true }), heroes, null],
  ];
  for (const [name, p, c, recent, needle] of shapes) {
    const out = structureProblems(p, c, recent);
    const pass = needle === null ? out.length === 0 : out.some((x) => x.includes(needle));
    if (!pass) { failed++; console.log(`FAIL ${name}: ${out.join(' | ') || 'no problems'}`); }
  }
  // the colours a person named are in the palette (coloursAsked)
  const unmetIn = (direction: string, palette: string[]) => coloursAsked(direction).filter((a) => !palette.some((h) => a.fits(h))).map((a) => a.said);
  const colourCases: [string, string[], string[]][] = [
    ['bright saturated electric blue and sunny yellow', ['#f3f6ff', '#0a1240', '#ffd21f', '#dde4ff'], ['bright saturated electric blue']],
    ['hot pink and acid green, not navy', ['#0b0b0b', '#f5f5f5', '#ff2d95', '#b6ff00'], []],
    ['pastel peach, mint and butter yellow', ['#f9fcfc', '#2b2b2b', '#f6b49b', '#e3f6ee', '#fde9a6'], []],
  ];
  for (const [direction, palette, want] of colourCases) {
    const got = unmetIn(direction, palette);
    if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; console.log(`FAIL colours "${direction}": unmet ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`); }
  }
  // what the person asked for (2026-11-30, asks.ts; its own cases: `bun studio/builder/src/site/asks.ts --check`): the catalog, an ask's piece and page at the
  // interviewer's tool, the page writer's done, the composers' repair, and the words `hasAsks` gates
  const catalog = askCatalog();
  const asked = checkAsks([
    { said: 'show our prices', page: '/visit', piece: 'pricetable' }, { said: 'where to find us', page: 'visit', piece: 'MapBlock' },
    { said: 'take card payments', page: 'visit', cannot: 'a form that emails the order' }, { said: 'how we have grown', page: 'about', piece: 'Chart:line' },
  ], brief.pages);
  const asking = { ...brief, asks: [...asked.asks, { id: 'old-page', said: 'the press page', page: 'press' }] };
  const visit = (sections: unknown[]) => planPageSchema.parse({ key: 'visit', path: '/visit', title: 'Visit', sections });
  const priced = { id: 'prices', kind: 'pricing', heading: 'Prices', asks: ['show-our-prices'], copy: { items: [{ title: 'Tea', price: '£3' }, { title: 'Cake', price: '£4' }] } };
  const untagged = untaggedAsks(visit([{ id: 'intro', kind: 'intro', heading: 'Visit' }, priced]), asksOfPage(asking, 'visit'));
  const settledPage = settleAskPieces(visit([priced]), asking, { styles: [] });
  const unfit = settleAskPieces(visit([{ ...priced, copy: { body: 'Ask us.' } }]), asking, { styles: [] });
  const askCases: [string, boolean][] = [
    ['the catalog lists all 16 chart types', catalog.charts.length === 16 && catalog.charts.every((t) => catalog.text.includes(`Chart:${t}:`))],
    ['the catalog lists the 15 ready-made sections (the chart\'s as Chart:<type>)', catalog.blocks.length === 14 && catalog.blocks.every((b) => catalog.text.includes(`- ${b}: `))],
    ['an ask\'s piece and page are tidied', !asked.problems.length && asked.asks[0]?.piece === 'PriceTable' && asked.asks[0]?.page === 'visit'],
    ['a piece that isn\'t the kit\'s is refused', checkAsks([{ said: 'a booking calendar', page: 'home', piece: 'BookingCalendar' }], brief.pages).problems.length === 1],
    ['a page that isn\'t the Brief\'s is refused', checkAsks([{ said: 'our press', page: 'press' }], brief.pages).problems.length === 1],
    ['an ask on a page that is gone is the home page\'s', asksOfPage(asking, 'home').map((a) => a.id).join() === 'old-page'],
    ['done waits for an ask with no section', untagged.map((a) => a.id).join() === 'where-find'],
    ['the refusal names the ask', /“where to find us” \(where-find\)/.test(asksRefusal(untagged))],
    ['a cannot never holds done', !untagged.some((a) => a.cannot)],
    ['the composers\' repair adds a piece that fits', settledPage.page.sections[0].kit?.join() === 'PriceTable'],
    ['and leaves one its words can\'t fit', unfit.fixes[0]?.did === 'kept' && !unfit.page.sections[0].kit],
    ['a brief with no asks tells its planners nothing', !hasAsks(fake()) && hasAsks(fake({ brief: asking })) === asksOn()],
    ['a tag changes a page\'s words, no tag leaves them', wordsOf(visit([priced])) !== wordsOf(visit([{ ...priced, asks: undefined }])) && wordsOf(visit([{ ...priced, asks: [] }])) === wordsOf(visit([{ ...priced, asks: undefined }]))],
  ];
  for (const [name, pass] of askCases) if (!pass) { failed++; console.log(`FAIL asks: ${name}`); }
  const total = cases.length + shapes.length + colourCases.length + askCases.length;
  console.log(failed ? `${failed} of ${total} failed` : `all ${total} passed`);
  process.exit(failed ? 1 : 0);
}

if (process.argv.includes('--self-test')) await selfTest();
else if (process.argv.includes('--show-prompts')) await showPrompts();
else main().catch((e) => {
  const message = (e as Error).message ?? String(e);
  log(message);
  emit({ type: 'error', message: message.slice(0, 400), phase: 'design' });
  process.exit(costStopped() ? 2 : 1);
});
