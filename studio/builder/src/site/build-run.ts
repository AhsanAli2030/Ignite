import { availableParallelism } from 'node:os';
/**
 * A website's Build (a BUILD job for a SITE project). It decides nothing: the Plan did. The site is set up in a second
 * with its real routes and a skeleton for every section, and the worker starts it at once (site.scaffolded). Then
 * every section, the header and the footer get a writer of their own, up to eight at a time. A writer's tool call
 * answers with what is wrong (the checker, the live compiler, then the running site on desktop and phone), so it
 * fixes its own mistakes immediately. When they finish, the compiler, the production build, every page and every form
 * are checked at the same time; what fails gets a fixer, and only that is checked again.
 *
 *   bun studio/builder/src/site/build-run.ts --job <id> --slug <slug> --dir <jobDir> --web-port <n> [--max-cost 8] [--rounds 3]
 *
 * cwd: the repo root. stdout: NDJSON JobEvents. Writes <dir>/result.json { gaps, fixRounds }.
 * Exit 0: written, compiled, built, visited. 2: still failing, or a cost limit.
 */
import { partialString } from './partial-json.ts';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { cleanReason, modelRefs, sceneRefs, siteBriefSchema, type SiteBrief, type PlanPage, type StopKind, type PlanSection, type SiteLook, type SitePageState, type SitePlan, type SiteSectionState } from 'studio-shared';
import { abort, costStopped, def, reply, run, setMaxCost, type Agent, type AnyTool } from '../agent.ts';
import { authProblem } from '../auth.ts';
import { emit, log } from '../events.ts';
import { effort, model, modelLabel, modelProblem } from '../models.ts';
import { stopIn, writeStop } from '../stop.ts';
import { KIT_DIR, arg, kitDoc, need, pageFile, prompt, readAssets, readDirection, readLook, readPlan, sectionIdsOf, siteDir, specDir, writeAtomic } from './common.ts';
import { readModels } from './model-source.ts';
import { readPictures } from './picture-source.ts';
import { readVideos } from './video-source.ts';
import { BELONGS_AT, judgeBlock } from './block-judge.ts';
import { blockSectionSource } from './block-source.ts';
import { loadCheckContext, missingKit, blockLayoutProblems } from './checker.ts';
import { kitAsk } from './kit-digest.ts';
import { asksOn, sectionAsksText, writeAsksReport } from './asks.ts';
import type { Fingerprint } from './axes.ts';
import { designRules, familyOf, fingerprintOf, readFullDirection } from './seed.ts';
import { FOOTERS, cardFileRules, cardText, familyRulesUnderCard, readCard } from './variety.ts';

/** Adds the site's clips, models and depth pictures on disk to the writers' check (the sets exist only for the styles the site uses). */
function knowMedia(slug: string, check: { videoKeys?: Set<string>; modelKeys?: Set<string>; sceneKeys?: Set<string> }) {
  if (check.videoKeys) for (const v of readVideos(slug)) check.videoKeys.add(v.key);
  if (check.modelKeys) for (const m of readModels(slug)) check.modelKeys.add(m.key);
  if (check.sceneKeys) for (const x of readPictures(slug)) check.sceneKeys.add(x.key);
}

/** The variety card's rules on the sections (variety.ts): where the drawn mark may be, and no fade-ins on a still site. */
function cardRules(slug: string, plan: () => SitePlan) {
  const card = readCard(slug);
  if (!card) return [];
  // the home page's first section, once planned: its file is where the opening's layout is checked
  const homeFirst = () => { const h = plan().pages.find((p) => p.path === '/'); return h?.sections[0] ? `src/sections/${h.key}/${h.sections[0].id}.tsx` : null; };
  // relaxed (a writer's last try, a repairer), a card rule always passes: variety is never worth a section left as a skeleton (2026-11-28: physio's
  // opening, refused for a missing depth photo and then for its layout, stayed a stub)
  return cardFileRules(card, [], homeFirst).map((r) => {
    const re = new RegExp(r.regex);
    return { re: { test: (code: string) => (cardRelax.on ? !!r.must : re.test(code)) } as unknown as RegExp, why: r.why, must: !!r.must, ...(r.at ? { files: { test: (rel: string) => rel === r.at!() } as unknown as RegExp } : r.files ? { files: new RegExp(r.files) } : {}) };
  });
}
/** While on, the variety card's rules pass whatever is written. */
const cardRelax = { on: false };
const relaxed = async <T>(on: boolean, f: () => T | Promise<T>): Promise<T> => { if (!on) return f(); cardRelax.on = true; try { return await f(); } finally { cardRelax.on = false; } };
import { SiteFiles } from './files.ts';
import { STUB_MARK, componentName, footerStubSource, headerStubSource, sectionFile, sectionStubSource } from './generate.ts';
import { shaderRules } from './industry.ts';
import { Inspector, sendForm, type Issue, type Mode } from './inspector.ts';
import { LiveTypesClient } from './live-types.ts';
import { siteChecks } from './quality.ts';
import { commit, prepare, promote, WAIT_MS, type Prepared } from './library-save.ts';
import { addPageRoutes, scaffold, syncModels, syncPictures, syncVideos } from './scaffold.ts';
import { checkOptions } from './style.ts';
import { buildTail, nextBuild, tsc, type TscError } from './typecheck.ts';

/**
 * Section writers at once (`STUDIO_SITE_WRITERS`: fewer on a machine short of memory). A writer is a model call, not local work: 16 on a machine with
 * 8 cores or more, so a four-page site's sections are all written at once, and 10 on a smaller one.
 */
const MAX_WRITERS = Math.max(1, Number(process.env.STUDIO_SITE_WRITERS) || (availableParallelism() >= 8 ? 16 : 10));
/** How the writers share the pages (Pool `next`): the lead page up to this many at once, any other page this many. */
const LEAD_WRITERS = 6, PAGE_WRITERS = 2;
/** The first writer runs alone until its prompt is cached for the rest, or this long. */
const CACHE_GATE_MS = 8000;
/** No checks once the writers are done (quality.ts `siteChecks`): the site is Ready with its last section. */
const FAST = siteChecks() === 'none';
/** A writer's tries: after these, the final pass takes over. */
const MAX_TRIES = 3;

const hash = (v: unknown) => createHash('sha1').update(JSON.stringify(v)).digest('hex').slice(0, 16);

const pageEvent = (p: { path: string; title: string }, state: SitePageState, extra: { by?: string; error?: string; reason?: string } = {}) => emit({ type: 'site.page', path: p.path, title: p.title, state, ...extra });

/** One thing a writer writes: a section of a page, or the header or footer. */
type Part = {
  page: string; id: string; title: string; file: string; component: string; signature: string;
  /** Where to look at it on the running site. */
  at: string; target: string;
  stub: string; ask: string;
  /** The clips, models and depth pictures it shows (`video:hero`): it waits for them in the one run. */
  media?: string[];
  /** The kit pieces the plan builds it with (its section's `kit`): the writer is sent back once if its file doesn't use them. */
  kit?: string[];
};
type Ctx = {
  slug: string; plan: SitePlan; look: SiteLook; brief: SiteBrief; files: SiteFiles; inspector: Inspector; rounds: number; dir: string; judged: { id: string; score: number; why: string }[];
  /** The live compiler in its own thread (the writers' checks, and the final pass's types gate). */
  types?: LiveTypesClient;
  /** The running site's look at each part once it has landed (off the writer's call): its problems go back to a writer once. */
  looks?: Looks;
};

const partEvent = (t: Part, state: SiteSectionState, error?: string) => emit({ type: 'site.section', page: t.page, id: t.id, title: t.title, state, ...(error ? { error: error.slice(0, 200) } : {}) });

/** How much of a file being typed the Build page is sent (its last lines), and how often. */
const CODE_TAIL = 1400;
const CODE_EVERY_MS = 800;


/* ---------- what writers are told ---------- */

function systemPrompt(ctx: Ctx, config: string): string {
  // read with the variety card beside it (seed.ts): its structure line names the footer the card drew
  const direction = readFullDirection(ctx.slug) ?? readDirection(ctx.slug);
  const pieces = ctx.files.list().filter((f) => f.startsWith('src/components/') && !f.endsWith('studio-bridge.tsx') && !f.endsWith('studio-point.ts')).map((f) => `--- ${f}\n${ctx.files.read(f)}`).join('\n\n');
  const { language, ...look } = ctx.look;
  return [
    prompt('build-section.md'),
    `# The kit\n${kitDoc(ctx.brief)}`,
    `<look>\n${JSON.stringify(look, null, 1)}\n</look>`,
    `<design_language>\n${language || 'Not written down: follow the design direction, and keep to one treatment of headings, labels and rules.'}\n</design_language>`,
    direction ? `<design_direction>\n${direction.lines.map((l) => `- ${l}`).join('\n')}\n</design_direction>` : '',
    `<signature_pieces>\n${pieces || 'none'}\n</signature_pieces>`,
    `<site_map>\n${ctx.plan.pages.map((p) => `- ${p.key}: ${p.path} (${p.title})`).join('\n')}\n</site_map>`,
    `<forms>\n${ctx.plan.forms.map((f) => `- ${f.key}: ${f.title}`).join('\n') || 'none'}\n</forms>`,
    `<site>\n${config}\n</site>`,
    readCard(ctx.slug) ? cardText(readCard(ctx.slug)!) : '',
  ].filter(Boolean).join('\n\n');
}

/**
 * The site's structure, read once: its family's fingerprint (how a ready-made section a writer builds with is drawn here) and what its
 * family requires of every section file (a `must` rule), which a ready-made section's own markup can't show the checker.
 */
let familyCache: { slug: string; fp: Fingerprint | null; must: string[] } | null = null;
function siteFamily(slug: string): { fp: Fingerprint | null; must: string[] } {
  if (familyCache?.slug !== slug) {
    const d = readFullDirection(slug);
    const must = designRules(familyOf(d)).filter((r) => r.must && (!r.files || r.files.test('src/sections/page/section.tsx'))).map((r) => r.why);
    familyCache = { slug, fp: d && d.from !== 'site' ? fingerprintOf(d) : null, must };
  }
  return familyCache;
}

/** What the person asked for (the Brief's `asks`, with STUDIO_ASKS on): a section tagged with one is told their words. Set once the Brief is read. */
let personAsks: Parameters<typeof sectionAsksText>[0];

/** After the build: each ask with whether its section is on the site and uses its piece, to site-specs/<slug>/asks.json and the job's log. Never fails a build. */
function reportAsks(ctx: Ctx) {
  writeAsksReport(ctx.slug, ctx.brief, ctx.plan, (pageKey, id) => {
    const code = ctx.files.read(sectionFile(pageKey, id));
    return code && !code.includes(STUB_MARK) ? code : null;
  }, log);
}

function sectionPart(p: PlanPage, s: PlanSection, i: number, header = '', slug = ''): Part {
  const near = (x: PlanSection | undefined) => (x ? `${x.kind} on ${x.tone}: ${x.heading.slice(0, 60)}` : 'none');
  const name = componentName(s.id);
  // a ready-made block is drawn with no writer; a writer who takes one over builds from its composition alone
  const kit = !s.block && s.kit?.length ? s.kit : undefined;
  const ask = [
    `Write the section "${s.id}" of the page ${p.title} (${p.path}). The file exports \`${name}\`.`,
    i === 0 ? `It is first on the page: its heading is the page's one <h1>.${header ? ` The header above it: ${header}` : ''}` : 'It is not first on the page: its heading is an <h2>.',
    `The section before it: ${near(p.sections[i - 1])}. After it: ${near(p.sections[i + 1])}.`,
    kit ? kitAsk(s, { first: i === 0, ...(slug ? { fingerprint: siteFamily(slug).fp, must: siteFamily(slug).must } : { fingerprint: null }) }) : '',
    sectionAsksText(personAsks, s),
    `<section>\n${JSON.stringify((({ block: _block, ...plain }) => plain)(s), null, 1)}\n</section>`,
  ].filter(Boolean).join('\n\n');
  return {
    page: p.path, id: s.id, title: s.heading.slice(0, 70) || s.kind, file: sectionFile(p.key, s.id), component: name, ask,
    signature: hash(s),
    at: p.path, target: s.id, stub: sectionStubSource(s),
    media: [...s.media.filter((m) => /^(video|model|scene):/.test(m)), ...modelRefs(s), ...sceneRefs(s)],
    ...(kit ? { kit } : {}),
  };
}

function chromeParts(ctx: Ctx): Part[] {
  const home = ctx.plan.pages[0]?.path ?? '/';
  const part = (id: 'header' | 'footer', component: string, title: string, direction: string, stub: string, form = ''): Part => ({
    page: 'chrome', id, title, file: `src/site/chrome/${id}.tsx`, component, at: home, target: id, stub,
    signature: hash(form ? [direction, form] : direction),
    ask: `Write the site's ${id}: \`src/site/chrome/${id}.tsx\`, exporting \`${component}\`.${form}\n\n<direction>\n${direction || `Follow the design direction's ${id} line.`}\n</direction>`,
  });
  // a site with a variety card that names its footer's form (variety.ts): the kit's SiteFooter in that form, the direction as its mood
  const foot = readCard(ctx.slug)?.footer;
  const footForm = foot ? `\n\nIts form is fixed by the site's variety card: the kit's \`SiteFooter\` with form="${foot}" (${FOOTERS[foot]}). \`<SiteFooter form="${foot}" … />\` is the whole footer: it draws the links, contact details, hours and small print from \`site\` itself, so write none of them by hand. Your work is its look: \`tone\`, \`className\`, \`headingClassName\`, \`linkClassName\`${foot === 'giant-type' ? ', `nameClassName` and `nameSize`' : foot === 'panels' ? ', `panelClassName`' : ''}. Where the direction below describes another arrangement, take only its mood from it: its tone, its type, what it makes most of.` : '';
  return [part('header', 'Header', 'Header', ctx.plan.chrome.header, headerStubSource()), part('footer', 'Footer', 'Footer', ctx.plan.chrome.footer, footerStubSource(foot), footForm)];
}

/* ---------- writers ---------- */

const hashesFile = (dir: string) => path.join(dir, '.studio', 'sections.json');
function readHashes(dir: string): Record<string, string> {
  try { return JSON.parse(readFileSync(hashesFile(dir), 'utf8')); } catch { return {}; }
}

/** What a part's words and design come to: unchanged, and not a skeleton, means it is kept. */
const partHash = (t: Part, design: string) => hash([t.signature, design]);
const partKey = (t: Part) => `${t.page}#${t.id}`;
const isStub = (files: SiteFiles, t: Part) => (files.read(t.file) ?? STUB_MARK).includes(STUB_MARK);
const exportsIt = (code: string, name: string) => new RegExp(`export\\s+(?:default\\s+)?(?:async\\s+)?(?:function|const)\\s+${name}\\b`).test(code);

async function writePart(ctx: Ctx, t: Part, system: string, saved: () => void, onStart?: () => void): Promise<boolean> {
  let tries = 0;
  let finished = false;
  let sentAt = 0, sentLen = 0;
  // the pieces the plan builds it with are asked for once: a second file without them stands
  let kitAsked = false;
  let layoutAsked = false;
  const putSection = def(tool('put_section', 'Writes your part of the site. Checked at once, on the running site; a problem comes back here.', { code: z.string() }, async ({ code }) => {
    tries++;
    // the file as it was sent, its last lines (the drafts are a few a second at most, and the last of them is often not the end of the file): what the
    // Build page shows written while it is checked, and plays as the section lands
    emit({ type: 'site.section', page: t.page, id: t.id, title: t.title, state: 'checking', code: code.slice(-CODE_TAIL) });
    sentLen = 0;   // (a file written again is typed again from its start)
    const last = tries >= MAX_TRIES;
    const refused = (why: string) => {
      if (last) {
        finished = true;
        partEvent(t, 'failed', why);
        return reply(`Not good yet: ${why} That was your last try: stop here, the final checks will take it from here.`);
      }
      partEvent(t, 'fixing', why);
      return reply(why, true);
    };
    if (!exportsIt(code, t.component)) return refused(`Not written. The file must export \`${t.component}\` by name.`);
    // the clips, models and depth pictures on disk now: media planned before Approve, or still encoding when the build began, land later, and a check
    // that knew only the first ones refused them all as "There is no clip" and the site lost its film (2026-11-28)
    knowMedia(ctx.slug, ctx.files.checkCtx());
    // with the running site's looks, the file's types are read there, after this call (a part that fails them goes back to a writer once)
    const r = await relaxed(last, () => (ctx.looks ? ctx.files.putQuick(t.file, code) : ctx.files.putChecked(t.file, code)));
    if (!r.ok) return refused(`Not written. ${r.reasons.slice(0, 6).join(' ')}`);
    saved();
    // the file as it was written (its imports repaired), not as it was sent
    const lacking = !kitAsked && !last && t.kit?.length ? missingKit(ctx.files.read(t.file) ?? code, t.kit) : [];
    if (lacking.length) {
      kitAsked = true;
      const them = lacking.length === 1 ? 'it' : 'them';
      return refused(`It landed, but the plan builds this section with ${lacking.map((n) => `\`${n}\``).join(' and ')} from @/kit (its \`kit\`), and the file doesn't use ${them}: import ${them} and build the part of the composition ${lacking.length === 1 ? 'it does' : 'they do'} with ${them}, then put the whole file again.`);
    }
    // a ready-made section given grid classes: sent back once (it squeezed headings and quotes to one word a line)
    const squeezed = !layoutAsked && !last ? blockLayoutProblems(ctx.files.read(t.file) ?? code) : [];
    if (squeezed.length) { layoutAsked = true; return refused(`It landed, but ${squeezed.join(' ')} Then put the whole file again.`); }
    // the running site's look at it comes after, off this call (Looks): what it finds there goes back to a writer once
    finished = true;
    partEvent(t, 'ready');
    ctx.looks?.landed(t);
    return reply(r.fixed.length ? `ok — repaired ${r.fixed.join(', ')}; finished, stop here.` : 'ok — finished; stop here.');
  }));
  // the file as it is typed, a few times a second at most: the Build page shows its last lines in the section's place until it is written
  const onDraft = (name: string, input: string) => {
    if (name !== 'put_section' || finished || Date.now() - sentAt < CODE_EVERY_MS) return;
    const code = partialString(input, 'code');
    if (!code || code.length - sentLen < 80) return;
    sentAt = Date.now();
    sentLen = code.length;
    emit({ type: 'site.section', page: t.page, id: t.id, title: t.title, state: 'writing', code: code.slice(-CODE_TAIL) });
  };
  const agent: Agent = {
    name: `writer ${t.page === 'chrome' ? t.id : `${t.page} ${t.id}`}`, model: model('BUILD'), effort: effort('GENERATE'), maxTurns: MAX_TRIES + 3, system, tools: [putSection], onStart, onDraft, eager: true,
    // its section accepted: no model call is paid to hear it
    endAfter: (name, said) => name === 'put_section' && said.startsWith('ok'),
  };
  partEvent(t, 'writing');
  try {
    await run(agent, t.ask, `${t.page}:${t.id}`);
    if (!finished && !costStopped()) await run(agent, 'You stopped before put_section. Put the whole file now.', `${t.page}:${t.id}-2`);
  } catch (e) {
    if (abort.signal.aborted) throw e;
    log(`${agent.name}: ${(e as Error).message}`);
  }
  if (!finished) partEvent(t, 'failed', 'The writer stopped before it finished');
  return finished;
}

/** Every part still to write, at most MAX_WRITERS at once. The first runs alone until its prompt is cached for the rest. */
async function writeAll(ctx: Ctx, todo: Part[], system: string, saved: (t: Part) => void) {
  const pending = new Map<string, Set<string>>();
  for (const t of todo) pending.set(t.page, (pending.get(t.page) ?? new Set()).add(t.id));
  const pageOf = (path_: string) => ctx.plan.pages.find((p) => p.path === path_);
  const landed = (t: Part) => {
    const left = pending.get(t.page);
    left?.delete(t.id);
    const p = pageOf(t.page);
    // (with the running site's looks, a page is checked once they have seen it)
    if (p && left && !left.size && !ctx.looks) pageEvent(p, 'checked');
  };
  const started = new Set<string>();
  const one = async (t: Part, onStart?: () => void) => {
    const p = pageOf(t.page);
    if (p && !started.has(t.page)) { started.add(t.page); pageEvent(p, 'writing'); }
    if (await writePart(ctx, t, system, () => saved(t), onStart)) landed(t);
  };
  const queue = [...todo];
  const worker = async () => { for (let t = queue.shift(); t; t = queue.shift()) await one(t); };
  const head = queue.shift();
  if (!head) return;
  let opened!: () => void;
  const cached = new Promise<void>((r) => { opened = r; });
  const first = one(head, opened);
  await Promise.race([cached, first, new Promise((r) => setTimeout(r, CACHE_GATE_MS))]);
  const results = await Promise.allSettled([first, ...Array.from({ length: Math.min(MAX_WRITERS - 1, queue.length) }, worker)]);
  const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
  if (failed) throw failed.reason;
}

/* ---------- ready-made sections: drawn at once, proved on this site, and any that don't fit go to a writer ---------- */

const blocksOn = () => process.env.STUDIO_KIT_BLOCKS === 'on';
const replacedFile = (dir: string) => path.join(dir, '.studio', 'blocks-replaced.json');
type Replaced = Record<string, { by: 'measure' | 'judge'; why: string }>;
function readReplaced(dir: string): Replaced {
  try { return JSON.parse(readFileSync(replacedFile(dir), 'utf8')); } catch { return {}; }
}

/** What the measurements say of this site's blocks: the ones that fail, and why. */
async function measureBlocks(ctx: Ctx, drawn: Part[]): Promise<{ part: Part; why: string }[]> {
  const out: { part: Part; why: string }[] = [];
  await Promise.all([...new Set(drawn.map((t) => t.page))].map(async (page) => {
    const mine = drawn.filter((t) => t.page === page);
    const found = await ctx.inspector.fit(page, mine.map((t) => t.id));
    for (const t of mine) {
      const misfits = found.get(t.id) ?? [];
      if (misfits.length) out.push({ part: t, why: misfits.slice(0, 3).map((m) => m.what).join('; ') });
    }
  }));
  return out;
}

/** What an eye says, once a block's neighbours exist: the ones that don't read as part of this site. */
async function judgeBlocks(ctx: Ctx, drawn: Part[]): Promise<{ part: Part; why: string; score: number }[]> {
  const out: { part: Part; why: string; score: number }[] = [];
  const scores: { part: Part; shot: Buffer }[] = [];
  for (const page of new Set(drawn.map((t) => t.page))) {
    const mine = drawn.filter((t) => t.page === page);
    const shots = await ctx.inspector.sectionInContext(page, mine.map((t) => t.id));
    for (const t of mine) { const shot = shots.get(t.id); if (shot) scores.push({ part: t, shot }); }
  }
  const queue = [...scores];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const v = await judgeBlock(job.part.id, job.shot, ctx.look);
      if (v) ctx.judged.push({ id: `${job.part.page}#${job.part.id}`, score: v.score, why: v.why });
      if (v && v.score < BELONGS_AT) out.push({ part: job.part, why: v.why, score: v.score });
    }
  }));
  return out;
}

/** Hands blocks that don't fit to writers, like any other section. */
async function replaceBlocks(ctx: Ctx, failed: { part: Part; why: string }[], by: 'measure' | 'judge', system: string, saved: (t: Part) => void) {
  if (!failed.length) return;
  const replaced = readReplaced(ctx.files.dir);
  for (const { part, why } of failed) {
    log(`block ${part.page} ${part.id} replaced (${by}): ${why}`);
    replaced[partKey(part)] = { by, why };
    writeFileSync(path.join(ctx.files.dir, part.file), part.stub);
    partEvent(part, 'queued');
  }
  writeAtomic(replacedFile(ctx.files.dir), JSON.stringify(replaced, null, 1));
  emit({ type: 'note', text: `${failed.length} ready-made section${failed.length === 1 ? '' : 's'} didn't fit this site: ${failed.length === 1 ? 'a writer takes it' : 'writers take them'} instead` });
  await writeAll(ctx, failed.map((f) => f.part), system, saved);
}

/* ---------- the running site's look at each part, off the writer's call ---------- */

/** At most this many pages looked at at once (each takes a desktop and a phone tab of the inspector's four). */
const LOOKS_AT_ONCE = 2;
/** A page's parts that land close together are looked at in one load: this long after the last. */
const LOOK_GATHER_MS = 800;

/**
 * The running site's look at the parts that have landed, page by page (a writer's call answers once its file passes the checker and the compiler; this
 * comes after, so twelve writers never queue for four browser tabs): one load on desktop and one on phone for every part of a page that landed since its
 * last look. A part with a problem goes back to a writer once (`repair`), with what the site showed; a second problem is the final pass's. A page whose
 * parts have all landed and look right is checked, with its picture (`checked`).
 */
class Looks {
  private landedAt = new Map<string, Part[]>();
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private running = new Set<string>();
  private again = new Set<string>();
  private repairing = new Set<Promise<unknown>>();
  private repaired = new Set<string>();
  private slots = LOOKS_AT_ONCE;
  private waiting: (() => void)[] = [];
  constructor(private ctx: Ctx, private o: {
    /** Every part of this page has landed (none left to write). */
    complete: (page: string) => boolean;
    /** A writer again for this part, told what the site showed. */
    repair: (t: Part, issues: string[]) => Promise<unknown>;
    /** The page looked right with every part in: its picture, when one was taken. */
    checked: (page: string, shot: string | null) => void;
  }) {}

  landed(t: Part) {
    const at = t.at;
    this.landedAt.set(at, [...(this.landedAt.get(at) ?? []).filter((x) => partKey(x) !== partKey(t)), t]);
    clearTimeout(this.timers.get(at));
    this.timers.set(at, setTimeout(() => { this.timers.delete(at); void this.look(at); }, LOOK_GATHER_MS));
  }

  idle() { return !this.timers.size && !this.running.size && !this.repairing.size && !this.again.size; }

  /** A part back to a writer, once, with what was found: a second time it is the final pass's. */
  private sendBack(t: Part, issues: string[]) {
    if (this.repaired.has(partKey(t))) { log(`looks ${partKey(t)}: still ${issues[0].slice(0, 160)} (left to the final pass)`); return; }
    this.repaired.add(partKey(t));
    partEvent(t, 'fixing', issues[0]);
    const job = this.o.repair(t, issues).catch((e: Error) => log(`repair ${partKey(t)}: ${e.message}`));
    this.repairing.add(job);
    void job.finally(() => this.repairing.delete(job));
  }

  private async look(at: string) {
    if (this.running.has(at)) { this.again.add(at); return; }
    const parts = this.landedAt.get(at) ?? [];
    this.landedAt.delete(at);
    if (!parts.length) return;
    this.running.add(at);
    if (this.slots > 0) this.slots--; else await new Promise<void>((r) => this.waiting.push(r));
    try {
      const page = this.ctx.plan.pages.find((p) => p.path === at);
      const shot = page && this.o.complete(at) ? path.join(this.ctx.dir, 'shots', `page-${page.key}-live.png`) : undefined;
      if (shot) mkdirSync(path.dirname(shot), { recursive: true });
      // first its types (the compiler's thread): a part whose types fail goes back to a writer, and is not looked at in the browser
      let clean = true;
      const typed: Part[] = [];
      for (const t of parts) {
        const errors = this.ctx.types ? await this.ctx.types.check(t.file, this.ctx.files.read(t.file) ?? '').catch(() => [] as string[]) : [];
        if (!errors.length) { typed.push(t); continue; }
        clean = false;
        this.sendBack(t, [`Type errors: ${errors.join('; ')}`]);
      }
      if (!typed.length) return;
      const r = await this.ctx.inspector.sections(at, typed.map((t) => ({ target: t.target, names: [t.file.replace(/^src\//, ''), t.component] })), { shot: clean ? shot : undefined });
      if (!r) { log(`looks ${at}: the site didn't answer; the final pass will look`); if (shot && page && clean) this.o.checked(at, null); return; }
      for (const t of typed) {
        const issues = r.issues.get(t.target) ?? [];
        if (!issues.length) continue;
        clean = false;
        this.sendBack(t, issues);
      }
      if (clean && shot) this.o.checked(at, r.shot ? shot : null);
    } catch (e) {
      log(`looks ${at}: ${(e as Error).message.split('\n')[0]}`);
    } finally {
      this.running.delete(at);
      const next = this.waiting.shift();
      if (next) next(); else this.slots++;
      if (this.again.delete(at)) void this.look(at);
    }
  }
}

/** A part sent back after the running site's look: its writer is told what the site showed, with the file it wrote, and puts the whole file again. */
function repairPart(ctx: Ctx, t: Part, issues: string[]): Part {
  const now = ctx.files.read(t.file) ?? '';
  return { ...t, ask: `${t.ask}\n\nYou wrote this section already: it passed the checks, but on the running site it shows:\n${issues.map((i) => `- ${i}`).join('\n')}\n\nFix this and put the whole file again.\n\n<the file as written>\n${now}\n</the file as written>` };
}

/* ---------- fixers ---------- */

/** A website fixer's optional word on why it could not finish: what the site's owner reads on the Build page. */
const SITE_STUCK = z.string().optional().describe('If you can’t fix a problem and the cause is outside the files you can change (something the plan lacks, a picture that isn’t there, a form with nowhere to send), say why for the site’s owner in at most 12 plain words: no code, no file names.');

function fixerTools(ctx: Ctx, onDone: (stuck?: string) => void): AnyTool[] {
  return [
    def(tool('read_file', 'Reads a file under src/.', { path: z.string() }, async ({ path: rel }) => {
      const text = ctx.files.read(rel);
      return text === null ? reply(`There is no ${rel}`, true) : reply(text);
    })),
    def(tool('edit_file', 'Replaces one exact piece of a file.', { path: z.string(), find: z.string(), replace: z.string() }, async ({ path: rel, find, replace }) => {
      const r = await relaxed(true, () => ctx.files.editChecked(rel, find, replace));
      return r.ok ? reply(r.fixed.length ? { ok: true, repaired: r.fixed } : { ok: true }) : reply(`Not changed. ${r.reasons.join(' ')}`, true);
    })),
    def(tool('put_file', 'Writes one file of the site. Checked at once; a refusal says why.', { path: z.string(), code: z.string() }, async ({ path: rel, code }) => {
      const r = await relaxed(true, () => ctx.files.putChecked(rel, code));
      return r.ok ? reply(r.fixed.length ? { ok: true, repaired: r.fixed } : { ok: true }) : reply(`Not written. ${r.reasons.slice(0, 6).join(' ')}`, true);
    })),
    def(tool('done', 'Finish: a line on what you fixed.', { summary: z.string(), stuck: SITE_STUCK }, async ({ stuck }) => { onDone(stuck); return reply('ok — finished; stop here.'); })),
  ];
}

/**
 * One fixer session on a set of problems: a file's compiler errors, what a visit found, or a part with no writer left. Returns
 * why it could not finish, for the site's owner, when it said (its `stuck`).
 */
async function fix(ctx: Ctx, id: string, problems: string, focus: string[], where: { page?: string; pages?: string[] } = {}): Promise<string | undefined> {
  let finished = false;
  let why: string | undefined;
  // (`page`: the page it mends, by its address, or 'chrome': the Build's crew stands on that page's card; `pages` when it has several)
  const on = { ...(where.page ? { page: where.page } : {}), ...(where.pages?.length ? { pages: where.pages } : {}) };
  emit({ type: 'build.agent', id: `fix-${id}`, label: 'Fixer', model: modelLabel(model('FIX')), state: 'working', text: problems.split('\n')[0].slice(0, 120), ...on });
  const agent: Agent = {
    name: `fixer ${id}`, model: model('FIX'), effort: effort('GENERATE'), maxTurns: 24,
    system: `${prompt('build-fix.md')}\n\n# The kit\n${kitDoc(ctx.brief)}`,
    tools: fixerTools(ctx, (stuck) => { finished = true; why = cleanReason(stuck); }),
  };
  const sources = focus.map((rel) => { const t = ctx.files.read(rel); return t === null ? '' : `--- ${rel}\n${t}`; }).filter(Boolean).join('\n\n');
  await run(agent, `<problems>\n${problems}\n</problems>\n\n<files>\n${sources}\n</files>\n\nAll the files you can write: ${ctx.files.list().join(', ')}\n\nFix these, then call done.`, id);
  if (!finished && !costStopped()) await run(agent, 'You stopped before done. Fix what remains and call done.', `${id}-2`);
  emit({ type: 'build.agent', id: `fix-${id}`, label: 'Fixer', model: modelLabel(model('FIX')), state: finished ? 'done' : 'failed', text: finished ? 'Fixed' : 'Left to the next round', ...on });
  return why;
}

/** The pages these files belong to, by address (a section's folder is its page's key; a route's file is its own page). */
function pagesOfFiles(ctx: Ctx, files: string[]): string[] {
  const out = new Set<string>();
  for (const f of files) {
    const key = /^src\/sections\/([^/]+)\//.exec(f)?.[1];
    const p = key ? ctx.plan.pages.find((x) => x.key === key) : ctx.plan.pages.find((x) => pageFile(x.path) === f);
    if (p) out.add(p.path);
  }
  return [...out];
}

/**
 * `at`: the page it is stuck on (its path) and why its fixer said, for stop.json and the Build page's ErrorCard; `kind`: how it
 * ended (a check it could not get past, unless it says otherwise).
 */
class Stop extends Error {
  constructor(message: string, readonly at: { page?: string; reason?: string } = {}, readonly kind: StopKind = 'unresolved') {
    super(message);
  }
}

const relOf = (dir: string, file: string) => (path.isAbsolute(file) ? path.relative(dir, file) : file);

/* ---------- the final pass: everything at once, then only what failed ---------- */

/** The compiler's word on the site's own code. Next writes its route types as it builds, so its folder doesn't count. */
async function typesOnce(ctx: Ctx): Promise<{ ok: boolean; errors: TscError[]; raw: string; timedOut: boolean }> {
  // the warm compiler (seconds); a cold tsc only when it can't answer
  const warm = ctx.types ? await ctx.types.checkAll().then((all) => all, (e: Error) => { log(`types: the warm compiler couldn't check the site (${e.message}): tsc instead`); return null; }) : null;
  const r = warm ? { ok: !warm.length, errors: warm.map((e): TscError => ({ file: e.file, line: e.line, message: e.message })), raw: warm.slice(0, 20).map((e) => `${relOf(ctx.files.dir, e.file)}:${e.line} ${e.message}`).join('\n'), timedOut: false } : await tsc(ctx.files.dir);
  // no verdict yet: finalPass reports the gate once it has the production build's answer
  if (r.timedOut) return { ok: false, errors: [], raw: r.raw, timedOut: true };
  const errors = r.errors.filter((e) => !relOf(ctx.files.dir, e.file).startsWith('.next'));
  const ok = r.ok || (r.errors.length > 0 && !errors.length);
  const byFile = new Set(errors.map((e) => relOf(ctx.files.dir, e.file)));
  emit({ type: 'site.gate', gate: 'types', ok, errors: ok ? 0 : errors.length || 1, ...(ok ? {} : { detail: [...byFile].slice(0, 3).map((f) => `${f.replace(/^src\//, '')}: ${errors.find((e) => relOf(ctx.files.dir, e.file) === f)!.message.slice(0, 120)}`).join('; ') || buildTail(r.raw, 4) }) });
  return { ok, errors, raw: r.raw, timedOut: false };
}

async function bundleOnce(ctx: Ctx): Promise<{ ok: boolean; tail: string }> {
  const r = await nextBuild(ctx.files.dir);
  const n = ctx.plan.pages.length;
  const tail = r.ok ? '' : buildTail(r.out);
  emit({ type: 'site.gate', gate: 'bundle', ok: r.ok, errors: r.ok ? 0 : 1, detail: r.ok ? `${n} page${n === 1 ? '' : 's'} built for production` : tail.split('\n').slice(0, 3).join(' · ').slice(0, 300) });
  return { ok: r.ok, tail };
}

/** These pages, in every mode, pictures included. Each page's tile updates as soon as its visits are in. */
async function visitPages(ctx: Ctx, pages: PlanPage[]): Promise<Issue[]> {
  const shots = path.join(ctx.dir, 'shots');
  mkdirSync(shots, { recursive: true });
  const modes: Mode[] = ctx.look.palette.dark ? ['desktop', 'mobile', 'dark'] : ['desktop', 'mobile'];
  const job = need('job');
  const all = await Promise.all(pages.map(async (p) => {
    const found = (await Promise.all(modes.map((m) => ctx.inspector.visit(p, m, m === 'dark' ? null : path.join(shots, `page-${p.key}-${m}.png`))))).flat();
    const wrong = found.find((i) => i.level === 'error');
    emit({ type: 'site.page', path: p.path, title: p.title, state: wrong ? 'failed' : 'visited', ...(wrong ? { error: wrong.what.slice(0, 140) } : {}), shot: `/studio/jobs/${job}/shots/page-${p.key}-desktop.png`, mobileShot: `/studio/jobs/${job}/shots/page-${p.key}-mobile.png` });
    return found;
  }));
  // words against the pixels behind them: photographs of each section, so two pages at a time
  const queue = [...pages];
  const legible = await Promise.all(Array.from({ length: 2 }, async () => {
    const found: Issue[] = [];
    for (let p = queue.shift(); p; p = queue.shift()) found.push(...await ctx.inspector.legibility(p).catch((e: Error) => { log(`legibility ${p!.path}: ${e.message.split('\n')[0]}`); return []; }));
    return found;
  }));
  return [...all.flat(), ...legible.flat()];
}

type Quality = { found: number; left: number; byRule: Record<string, number>; polished: boolean; undone: boolean };

const byRule = (issues: Issue[]) => { const out: Record<string, number> = {}; for (const i of issues) out[i.rule ?? '?'] = (out[i.rule ?? '?'] ?? 0) + 1; return out; };

async function finalPass(ctx: Ctx, parts: Part[]): Promise<{ gaps: string[]; fixRounds: number; quality: Quality }> {
  emit({ type: 'phase', phase: 'check', label: 'Final checks' });
  const { plan, files, inspector } = ctx;
  if (!(await inspector.siteUp(90_000))) throw new Stop('The site didn’t start.', {}, 'start');
  const totalVisits = plan.pages.length * (ctx.look.palette.dark ? 3 : 2);
  let visitPending = plan.pages;
  let formsPending = plan.forms;
  let codeChanged = true;
  let left: Issue[] = [];
  let warnings = new Map<string, Issue>();
  let fixRounds = 0;
  // why a page's fixer said it could not finish it, by the page's path. Fixers run side by side, several on one page: a word is
  // kept until a fixer gives another, and only goes when the page has nothing left failing (below), never because a fixer was silent
  const reasons = new Map<string, string>();
  const about = (path_: string | undefined) => (why?: string) => { if (path_ && why) reasons.set(path_, why); };
  // what a reader would notice: one polish round once everything else passes, undone if it breaks anything
  let polish = new Map<string, Issue>();
  let polished = false;
  let undone = false;
  let foundFirst: Issue[] | null = null;
  let beforePolish: Map<string, string> | null = null;
  // set by an undo: the files are back to the ones that just passed the compiler
  let typesKnownGood = false;
  let bundleDue = process.env.STUDIO_SITE_BUNDLE !== 'off';
  const pageOfForm = (key: string) => plan.pages.find((p) => p.sections.some((s) => s.copy.form === key))?.path ?? '/';

  for (let round = 0; ; round++) {
    const stubs = parts.filter((t) => isStub(files, t));
    const [compiled, bundle, visits, sent] = await Promise.all([
      codeChanged && !typesKnownGood ? typesOnce(ctx) : Promise.resolve({ ok: true, errors: [] as TscError[], raw: '', timedOut: false }),
      codeChanged && bundleDue ? bundleOnce(ctx) : Promise.resolve({ ok: true, tail: '' }),
      visitPages(ctx, visitPending),
      Promise.all(formsPending.map((f) => sendForm(inspector.base, files.dir, f, pageOfForm(f.key)))),
    ]);
    typesKnownGood = false;
    // the production build is asked again only when it failed (the types, which it compiles too, are checked after every round): `STUDIO_SITE_BUNDLE=off` never asks it
    bundleDue = !bundle.ok;
    // the compiler never finished, which says nothing about the code; the production build compiles the same types
    const types = compiled.timedOut && bundle.ok ? { ...compiled, ok: true } : compiled;
    if (compiled.timedOut) {
      log(`types timed out twice; ${bundle.ok ? 'the production build passed, so they stand' : 'the production build failed too'}`);
      emit({ type: 'site.gate', gate: 'types', ok: bundle.ok, errors: bundle.ok ? 0 : 1, detail: bundle.ok ? 'The separate check ran out of time; the production build compiled the types' : 'The separate check ran out of time' });
    }
    // a fresh visit replaces what that page said last time
    const visited = new Set(visitPending.map((p) => p.path));
    warnings = new Map([...warnings].filter(([, i]) => !visited.has(i.page)));
    for (const i of visits) if (i.level === 'warn') warnings.set(`${i.page}:${i.what}`, i);
    polish = new Map([...polish].filter(([, i]) => !visited.has(i.page)));
    for (const i of visits) if (i.level === 'quality') polish.set(`${i.page}:${i.what}`, i);
    foundFirst ??= [...polish.values()];
    const pageErrors = visits.filter((i) => i.level === 'error');
    emit({ type: 'site.gate', gate: 'pages', ok: !pageErrors.length, errors: pageErrors.length, detail: pageErrors.length ? pageErrors.slice(0, 2).map((i) => `${i.page}: ${i.what}`).join('; ').slice(0, 300) : `${totalVisits} visits on ${ctx.look.palette.dark ? 'desktop, phone and dark' : 'desktop and phone'}: no errors, nothing wider than the screen` });
    const formErrors = sent.flat();
    emit({ type: 'site.gate', gate: 'forms', ok: !formErrors.length, errors: formErrors.length, detail: formErrors.length ? formErrors[0].what.slice(0, 300) : plan.forms.length ? `${plan.forms.length} form${plan.forms.length === 1 ? '' : 's'} sent with sample answers and received` : 'This site has no forms' });
    left = [...pageErrors, ...formErrors];
    const failing = new Set([...left.map((i) => i.page), ...stubs.map((t) => t.page)]);
    for (const at of [...reasons.keys()]) if (!failing.has(at)) reasons.delete(at);   // a page that passes has no reason left

    const clean = types.ok && bundle.ok && !left.length && !stubs.length;
    // polish may never cost a site that passed: if it broke anything, the files go back to how they were
    if (beforePolish && !clean) {
      for (const [rel, text] of beforePolish) if (files.read(rel) !== text) writeFileSync(path.join(files.dir, rel), text);
      for (const rel of files.list()) if (!beforePolish.has(rel)) rmSync(path.join(files.dir, rel), { force: true });
      log(`polish undone: ${[...(types.ok ? [] : ['types']), ...(bundle.ok ? [] : ['the production build']), ...left.slice(0, 2).map((i) => i.what)].join('; ').slice(0, 300)}`);
      emit({ type: 'note', text: 'The polish broke something, so it was undone' });
      beforePolish = null;
      undone = true;
      codeChanged = true;
      typesKnownGood = true;
      visitPending = plan.pages;
      continue;
    }
    beforePolish = null;
    if (clean && (polished || !polish.size || costStopped())) break;
    if (clean) {
      polished = true;
      const own = [...polish.values()];
      beforePolish = new Map(files.list().flatMap((rel) => { const text = files.read(rel); return text === null ? [] : [[rel, text] as [string, string]]; }));
      emit({ type: 'note', text: `Polishing what a reader would notice: ${own.length} thing${own.length === 1 ? '' : 's'}` });
      const pages = plan.pages.filter((p) => own.some((i) => i.page === p.path));
      const settled = await Promise.allSettled(pages.map((p) => {
        const mine = own.filter((i) => i.page === p.path);
        const focus = [pageFile(p.path), ...files.list().filter((f) => f.startsWith(`src/sections/${p.key}/`))];
        return fix(ctx, `polish-${p.key}`, mine.map((i) => `${i.page}: ${i.what}`).join('\n'), focus.slice(0, 14), { page: p.path });
      }));
      const crash = settled.find((r): r is PromiseRejectedResult => r.status === 'rejected');
      if (crash && abort.signal.aborted) throw crash.reason;
      if (crash) log(`a polisher stopped: ${(crash.reason as Error).message}`);
      codeChanged = true;
      visitPending = pages;
      formsPending = [];
      continue;
    }
    if (round >= ctx.rounds || costStopped()) {
      if (stubs.length) {
        const message = `${stubs.map((t) => `${t.page === 'chrome' ? '' : `${t.page} → `}${t.id}`).join(', ')} still ${stubs.length === 1 ? 'shows a skeleton' : 'show skeletons'}: ${stubs.length === 1 ? 'its writer' : 'their writers'} didn’t finish.`;
        // the first page that has a part left unwritten is the one it couldn't finish (the header and footer belong to no page)
        const p = plan.pages.find((x) => stubs.some((t) => t.page === x.path));
        const reason = p && reasons.get(p.path);
        if (p) pageEvent(p, 'failed', { error: message.slice(0, 140), ...(reason ? { reason } : {}) });
        throw new Stop(message, p ? { page: p.path, ...(reason ? { reason } : {}) } : {});
      }
      if (!types.ok && !types.timedOut) throw new Stop(`The code still has ${types.errors.length || 1} type error${types.errors.length === 1 ? '' : 's'}: ${types.errors.slice(0, 2).map((e) => `${e.file}: ${e.message}`).join('; ').slice(0, 400)}`);
      if (!bundle.ok) throw new Stop(`The production build fails: ${bundle.tail.slice(0, 500)}`);
      break; // it runs: worth seeing, with what is left to look at listed
    }

    // every failure gets a fixer, at the same time
    fixRounds++;
    emit({ type: 'note', text: `Round ${fixRounds} of ${ctx.rounds}: fixing what the checks found` });
    const jobs: Promise<void>[] = [];
    for (const t of stubs) {
      const p = plan.pages.find((x) => x.path === t.page);
      partEvent(t, 'fixing', 'Still a skeleton');
      if (p) pageEvent(p, 'fixing', { by: 'Fixer', error: `${t.id} isn't written yet` });
      jobs.push(fix(ctx, `stub-${t.id}-${round}`, `${t.file} is still a skeleton: its writer didn't finish. Write it with put_file, exporting \`${t.component}\`, following this exactly, on this design:\n\n${t.ask}\n\n<design>\n${JSON.stringify(ctx.look)}\n</design>`, [t.file], { page: t.page }).then(about(p?.path)));
    }
    if (!types.ok && !types.timedOut) {
      const byFile = new Map<string, TscError[]>();
      for (const e of types.errors) { const f = relOf(files.dir, e.file); byFile.set(f, [...(byFile.get(f) ?? []), e]); }
      const groups = [...byFile.entries()];
      const batches: [string, TscError[]][][] = [];
      for (let i = 0; i < groups.length; i += 3) batches.push(groups.slice(i, i + 3));
      if (!batches.length) batches.push([]);
      batches.slice(0, 4).forEach((b, i) => jobs.push(fix(ctx, `types-${round}-${i}`, b.flatMap(([f, es]) => es.map((e) => `${f}:${e.line} ${e.message}`)).join('\n') || types.raw.slice(0, 3000), b.map(([f]) => f), { pages: pagesOfFiles(ctx, b.map(([f]) => f)) }).then(() => undefined)));
    }
    if (!bundle.ok) jobs.push(fix(ctx, `bundle-${round}`, `The production build (next build) failed. Its output:\n${bundle.tail}`, files.list().filter((f) => bundle.tail.includes(f.replace(/^src\//, ''))).slice(0, 6)).then(() => undefined));
    // one fixer a page; the same problem on several pages (the header, say) goes to one of them
    const assigned = new Set<string>();
    for (const p of plan.pages) {
      const own = left.filter((i) => i.page === p.path);
      const mine = own.filter((i) => !assigned.has(i.what));
      for (const i of mine) assigned.add(i.what);
      if (!own.length) continue;
      pageEvent(p, 'fixing', { by: 'Fixer', error: own[0].what.slice(0, 140) });
      for (const [i, s] of p.sections.entries()) if (own.some((x) => x.what.includes(`in section ${s.id}`))) partEvent(sectionPart(p, s, i), 'fixing');
      if (!mine.length) continue;
      const focus = [pageFile(p.path), ...files.list().filter((f) => f.startsWith(`src/sections/${p.key}/`))];
      jobs.push(fix(ctx, `visit-${p.key}-${round}`, mine.map((i) => `${i.page}: ${i.what}`).join('\n'), focus.slice(0, 14), { page: p.path }).then(about(p.path)));
    }
    const settled = await Promise.allSettled(jobs);
    const crash = settled.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    if (crash && abort.signal.aborted) throw crash.reason;
    if (crash) log(`a fixer stopped: ${(crash.reason as Error).message}`);

    for (const t of stubs) if (!isStub(files, t)) partEvent(t, 'ready');
    codeChanged = true;
    visitPending = plan.pages.filter((p) => left.some((i) => i.page === p.path) || stubs.some((t) => t.page === p.path));
    if (stubs.some((t) => t.page === 'chrome')) visitPending = plan.pages;
    formsPending = plan.forms.filter((f) => formErrors.some((i) => i.what.includes(`"${f.title}"`)));
  }
  // whatever the fixers touched reads as finished now
  for (const t of parts) if (!isStub(files, t)) partEvent(t, 'ready');
  const first = foundFirst ?? [];
  return { gaps: [...left, ...warnings.values()].map((i) => `${i.page}: ${i.what}`.slice(0, 160)).slice(0, 8), fixRounds, quality: { found: first.length, left: polish.size, byRule: byRule(first), polished, undone } };
}

/* ---------- main ---------- */

async function main() {
  const slug = need('slug');
  need('job');
  const dir = need('dir');
  stopIn(dir);   // why it stops (stop.json), for the worker
  const webPort = Number(need('web-port'));
  setMaxCost(Number(arg('max-cost') ?? 8));
  const problem = authProblem() ?? modelProblem(['BUILD', 'FIX'], ['GENERATE']);
  if (problem) { emit({ type: 'error', message: problem, phase: 'scaffold' }); process.exit(1); }
  const followDir = arg('follow');
  if (followDir) return follow(slug, dir, webPort, followDir);
  const plan = readPlan(slug);
  const look = readLook(slug);
  if (!plan || !look) { emit({ type: 'error', message: 'This site has no plan or look to build from.', phase: 'scaffold' }); process.exit(1); }
  // a plan a one run left unfinished has pages with no words: it is planned again, never built half-empty
  const empty = plan.pages.filter((p) => !p.sections.length);
  if (empty.length) { emit({ type: 'error', message: `The plan didn't finish: ${empty.map((p) => p.title).join(', ')} ${empty.length === 1 ? 'has' : 'have'} no words yet. Run the plan again.`, phase: 'scaffold' }); process.exit(1); }
  const assets = readAssets(slug);
  const brief = siteBriefSchema.parse(JSON.parse(readFileSync(path.join(dir, 'brief.json'), 'utf8')));
  personAsks = asksOn() ? brief.asks : undefined;

  emit({ type: 'phase', phase: 'scaffold', label: 'Setting up the site' });
  for (const p of plan.pages) pageEvent(p, 'planned');
  scaffold(slug, webPort, { plan, look, brief, assets });
  writeAtomic(path.join(specDir(slug), 'brief.json'), JSON.stringify(brief, null, 2));

  // what the site's design family refuses is refused here too: writers and fixers alike are told what to do instead
  // a fixer that rewrites a route has to keep every section's wrapper too
  const check = { ...(await loadCheckContext(assets.map((a) => a.key), checkOptions(slug, brief))), design: [...familyRulesUnderCard(readCard(slug), designRules(familyOf(readFullDirection(slug)))), ...shaderRules(brief), ...cardRules(slug, () => plan)], sectionIds: sectionIdsOf(() => plan) };
  const siteRoot = siteDir(slug);
  // the warm compiler runs in every mode (no model): a section that doesn't type-check is refused in the writer's own call,
  // so a site that would fail its production build never reaches Ready
  const types = new LiveTypesClient(siteRoot);
  const inspector = new Inspector(`http://localhost:${webPort}`);
  const ctx: Ctx = { slug, plan, look, brief, dir, rounds: Number(arg('rounds') ?? 3), inspector, files: new SiteFiles(slug, check, undefined, types), judged: [], ...(types ? { types } : {}) };

  // the home hero first (it primes the cache), then the header and footer, then everything else in page order
  const sections = plan.pages.flatMap((p) => p.sections.map((s, i) => sectionPart(p, s, i, plan.chrome.header, slug)));
  const parts = [...sections.slice(0, 1), ...chromeParts(ctx), ...sections.slice(1)];
  const pieces = ctx.files.list().filter((f) => f.startsWith('src/components/')).map((f) => ctx.files.read(f));
  const design = hash([look.language, pieces]);
  const hashes = readHashes(siteRoot);

  // a ready-made section needs no writer: its file is there the moment the site is, drawn from the plan's words
  const direction = readFullDirection(slug);
  const replaced = readReplaced(siteRoot);
  const plainFiles = new SiteFiles(slug, check);
  const drawn: Part[] = [];
  const blockOf = new Map<string, { block: NonNullable<PlanSection['block']>; s: PlanSection; first: boolean }>();
  if (blocksOn() && direction) for (const p of plan.pages) p.sections.forEach((s, i) => { if (s.block && !replaced[`${p.path}#${s.id}`]) blockOf.set(`${p.path}#${s.id}`, { block: s.block, s, first: i === 0 }); });

  const todo: Part[] = [];
  for (const t of parts) {
    const placed = blockOf.get(partKey(t));
    if (placed) {
      const keyed = { ...t, signature: hash([t.signature, look.voice]) };
      if (hashes[partKey(t)] === partHash(keyed, design) && !isStub(ctx.files, t)) { partEvent(t, 'ready'); drawn.push(t); continue; }
      const r = plainFiles.put(t.file, blockSectionSource(placed.block, placed.s, plan, look, fingerprintOf(direction!), placed.first));
      if (r.ok) {
        hashes[partKey(t)] = partHash(keyed, design);
        partEvent(t, 'ready');
        drawn.push(t);
        continue;
      }
      log(`block ${partKey(t)} refused at the last check: ${r.reasons.join(' ')}`);
    }
    if (hashes[partKey(t)] === partHash(t, design) && !isStub(ctx.files, t)) { partEvent(t, 'ready'); continue; }
    writeFileSync(path.join(siteRoot, t.file), t.stub);
    partEvent(t, 'queued');
    todo.push(t);
  }
  writeAtomic(hashesFile(siteRoot), JSON.stringify(hashes));
  if (drawn.length) emit({ type: 'note', text: `${drawn.length} ready-made section${drawn.length === 1 ? '' : 's'} drawn from the plan, with no writer` });
  const kept = parts.length - todo.length - drawn.length;
  if (kept > 0) emit({ type: 'note', text: `Kept ${kept} part${kept === 1 ? '' : 's'} already written for this plan` });
  for (const p of plan.pages) if (!todo.some((t) => t.page === p.path)) pageEvent(p, 'checked');
  emit({ type: 'note', text: 'Set up the kit, the colours, fonts, forms, navigation and every page, with a skeleton for each section' });
  emit({ type: 'site.scaffolded' });

  // the page this build begins with: the first one with a section still to write (a rebuild keeps the parts written for the same
  // plan, so it is not always the plan's first); said before any writer starts
  const begins = todo.find((t) => t.page !== 'chrome');
  if (begins) emit({ type: 'build.lead', page: begins.page });

  // the design goes into the library beside the writers and the last checks, so it is ready when they are: it can't
  // fail the build, and only a build that passes with nothing left over saves it
  const library: Promise<Prepared | null> = FAST ? Promise.resolve(null) : prepare(slug, brief, assets).catch((e) => { log(`design library: ${(e as Error).message}`); return null; });

  emit({ type: 'phase', phase: 'pages', label: 'Writing the site' });
  // (the compiler is warmed whatever the checks: every writer's file waits for it, and the first to ask paid its whole load while the rest queued behind)
  types?.warm();
  if (!FAST) inspector.warm();
  const system = systemPrompt(ctx, readFileSync(path.join(siteRoot, 'src/site/config.ts'), 'utf8'));
  const saved = (t: Part) => {
    hashes[partKey(t)] = partHash(t, design);
    writeAtomic(hashesFile(siteRoot), JSON.stringify(hashes));
  };
  if (FAST) {
    await writeAll(ctx, todo, system, saved);
    return finishFast(ctx, parts, system, saved, drawn.length);
  }
  // blocks are measured on the running site as the writers start, and any that fail join them
  const measured = drawn.length
    ? measureBlocks(ctx, drawn).catch((e) => { log(`measuring the blocks: ${(e as Error).message}`); return []; }).then(async (failed) => { await replaceBlocks(ctx, failed, 'measure', system, saved); return failed; })
    : Promise.resolve([]);
  const job = need('job');
  ctx.looks = new Looks(ctx, {
    complete: (at) => parts.every((t) => t.page === 'chrome' || t.at !== at || !isStub(ctx.files, t)),
    repair: (t, issues) => writePart(ctx, repairPart(ctx, t, issues), system, () => saved(t)),
    checked: (at, shot) => { const p = plan.pages.find((x) => x.path === at); if (p) emit({ type: 'site.page', path: p.path, title: p.title, state: 'checked', ...(shot ? { shot: `/studio/jobs/${job}/shots/${path.basename(shot)}` } : {}) }); },
  });
  const [, failedMeasure] = await Promise.all([writeAll(ctx, todo, system, saved), measured]);
  while (!ctx.looks?.idle() && !costStopped()) await sleep(250);
  if (costStopped()) throw new Stop('The cost limit was reached while writing.');
  // an eye, now that each block has its neighbours
  const standing = drawn.filter((t) => !failedMeasure.some((f) => f.part === t));
  const failedEye = standing.length ? await judgeBlocks(ctx, standing).catch((e) => { log(`judging the blocks: ${(e as Error).message}`); return []; }) : [];
  await replaceBlocks(ctx, failedEye, 'judge', system, saved);
  if (costStopped()) throw new Stop('The cost limit was reached while writing.');

  const result = { ...(await finalPass(ctx, parts)), blocks: { drawn: drawn.length, measureFailed: failedMeasure.length, judgeFailed: failedEye.length, judged: ctx.judged } };
  writeFileSync(path.join(dir, 'result.json'), JSON.stringify(result, null, 2));
  reportAsks(ctx);
  types?.close();
  await inspector.close();
  await saveDesign(slug, brief, library, result.gaps);
  process.exit(0);
}

/**
 * The end of a Build with no checks (`FAST`): the site is Ready with its last section. A part whose writer gave up (its file still the skeleton) gets one
 * more writer; what is still a skeleton then is said as left to look at (its page "needs work"), and the build passes: nothing is type-checked, opened in
 * a browser, photographed, built for production or fixed, and no design is saved to the library (it keeps designs a checked build proved).
 */
async function finishFast(ctx: Ctx, parts: Part[], system: string, saved: (t: Part) => void, drawn: number): Promise<never> {
  if (costStopped()) throw new Stop('The cost limit was reached while writing.');
  const skeletons = () => parts.filter((t) => isStub(ctx.files, t));
  const again = skeletons();
  if (again.length) {
    log(`${again.length} part${again.length === 1 ? '' : 's'} not written: one more writer each`);
    await writeAll(ctx, again, system, saved);
  }
  // the whole site's types once (the warm compiler, seconds): what only shows across files goes back to its writer, once
  const typeWrong = async () => {
    const all = ctx.types ? await ctx.types.checkAll().catch(() => null) : null;
    if (!all) return [] as Part[];
    const files = new Set(all.map((e) => relOf(ctx.files.dir, e.file)));
    return parts.filter((t) => files.has(t.file));
  };
  const t0 = Date.now();
  const wrong = await typeWrong();
  log(`types: the whole site checked in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  if (wrong.length && !costStopped()) {
    log(`types: ${wrong.length} part${wrong.length === 1 ? '' : 's'} don't type-check: one more writer each`);
    await writeAll(ctx, wrong, system, saved);
  }
  // (checked again only when something was written again: a second whole-site check of the same files cost seconds for nothing)
  const stillWrong = wrong.length ? await typeWrong() : [];
  const left = skeletons();
  const where = (t: Part) => (t.page === 'chrome' ? 'The header and footer' : ctx.plan.pages.find((p) => p.path === t.page)?.title ?? t.page);
  for (const p of ctx.plan.pages) {
    const mine = left.filter((t) => t.page === p.path);
    if (mine.length) pageEvent(p, 'failed', { error: `${mine.map((t) => t.title).join(', ')} ${mine.length === 1 ? "wasn't" : "weren't"} written`.slice(0, 140) });
  }
  const gaps = [...left.map((t) => `${where(t)}: "${t.title}" wasn't written`.slice(0, 160)), ...stillWrong.map((t) => `${where(t)}: "${t.title}" doesn't type-check`.slice(0, 160))].slice(0, 8);
  writeFileSync(path.join(ctx.dir, 'result.json'), JSON.stringify({ gaps, fixRounds: 0, checks: 'none', blocks: { drawn } }, null, 2));
  reportAsks(ctx);
  log('no checks after the writers (STUDIO_SITE_CHECKS=none): ready');
  process.exit(0);
}

/* ---------- the one run: the Build follows the Plan, and each page starts the moment it is planned ---------- */

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const readJson = <T>(file: string): T | null => { try { return JSON.parse(readFileSync(file, 'utf8')) as T; } catch { return null; } };
/** Give up on the design when the Plan has written nothing for this long, or when this much time has passed in all. */
const WAIT_DESIGN_MS = 8 * 60_000;
const WAIT_DESIGN_MAX_MS = 30 * 60_000;
/** A section whose clip, model or depth picture is still being prepared waits this long at most, then is written anyway. */
const MEDIA_WAIT_MS = 4 * 60_000;
/** One that waits only for 3D models waits this long: a library's model is ready in seconds, and the kit shows the site's surface until it is in. */
const MODEL_WAIT_MS = 30_000;
const mediaWait = (t: { media?: string[] }) => (t.media?.every((m) => m.startsWith('model:')) ? MODEL_WAIT_MS : MEDIA_WAIT_MS);

/**
 * The writers of a one run: a queue that grows as pages arrive, up to MAX_WRITERS at once (the first alone until its
 * prompt is cached), closed when the Plan has ended and every page is in. Each writer slot is an agent the Build page
 * shows (`w1`…). A section whose media aren't ready yet goes after the others.
 */
class Pool {
  private queue: { t: Part; since: number }[] = [];
  private inFlight = new Map<string, Part>();
  private workers: Promise<void>[] = [];
  private closed = false;
  private failure: unknown = null;
  constructor(private ctx: Ctx, private system: string, private saved: (t: Part) => void, private landed: (t: Part, ok: boolean) => void, private mediaReady: (t: Part) => boolean) {}

  add(parts: Part[]) {
    const keys = new Set(parts.map(partKey));
    this.queue = this.queue.filter((x) => !keys.has(partKey(x.t)));
    for (const t of parts) { this.queue.push({ t, since: Date.now() }); partEvent(t, 'queued'); }
    if (!this.workers.length) this.start();
  }

  /** Parts that go before every other (a part the running site's look sent back): written next. */
  addFront(parts: Part[]) {
    const keys = new Set(parts.map(partKey));
    this.queue = [...parts.map((t) => ({ t, since: 0 })), ...this.queue.filter((x) => !keys.has(partKey(x.t)))];
    if (!this.workers.length) this.start();
  }

  /** Whether any part of this page (a path) is being written right now (queued ones are dropped, not waited for). */
  busyOn(page: string) { return [...this.inFlight.values()].some((t) => t.page === page); }
  /** The parts of a page being written now. */
  flyingOn(page: string) { return [...this.inFlight.values()].filter((t) => t.page === page); }
  /** Drops this page's queued parts: a newer version of the page replaces them (its own parts are added after). */
  drop(page: string) { this.queue = this.queue.filter((x) => x.t.page !== page); }
  idle() { return !this.queue.length && !this.inFlight.size; }
  close() { this.closed = true; }
  async done() { await Promise.all(this.workers); if (this.failure) throw this.failure; }

  /**
   * The next part to write: one sent back first (`addFront`), then in the queue's order (the header and footer, then each page as it was handed over,
   * its sections top to bottom), the lead page (the first that still has a part waiting: home, as a rule) taking up to LEAD_WRITERS writers and every other
   * page up to PAGE_WRITERS, so the first page is live after a wave or two while every page on the board has its writer. A slot that would sit idle takes
   * the waiting page with the fewest at work. A part whose media aren't ready waits (MEDIA_WAIT_MS at most).
   */
  private next(): Part | null {
    if (!this.queue.length) return null;
    const ok = (x: { t: Part; since: number }) => this.mediaReady(x.t) || Date.now() - x.since > mediaWait(x.t) || this.closed;
    const ready = this.queue.filter(ok);
    if (!ready.length) return null;
    const front = ready.find((x) => x.since === 0);
    const busy = (page: string) => [...this.inFlight.values()].filter((t) => t.page === page).length;
    const lead = ready.find((x) => x.t.page !== 'chrome')?.t.page;
    const cap = (page: string) => (page === 'chrome' ? 2 : page === lead ? LEAD_WRITERS : PAGE_WRITERS);
    const pick = front ?? ready.find((x) => busy(x.t.page) < cap(x.t.page))
      ?? [...ready].sort((a, b) => busy(a.t.page) - busy(b.t.page))[0];
    this.queue.splice(this.queue.indexOf(pick), 1);
    return pick.t;
  }

  private start() {
    let opened!: () => void;
    const cached = new Promise<void>((r) => { opened = r; });
    const slot = async (n: number, onStart?: () => void) => {
      let resting = true;
      let worked = false;
      for (;;) {
        if (this.failure || abort.signal.aborted) return;
        const t = this.next();
        if (!t) {
          if (this.closed && !this.queue.length) break;
          if (!resting) { resting = true; emit({ type: 'build.agent', id: `w${n}`, label: `Writer ${n}`, model: modelLabel(model('BUILD')), state: 'waiting', text: 'Waiting for the next page' }); }
          await sleep(400);
          continue;
        }
        resting = false;
        worked = true;
        this.inFlight.set(partKey(t), t);
        const where = t.page === 'chrome' ? t.title : `${this.ctx.plan.pages.find((p) => p.path === t.page)?.title ?? t.page} · ${t.title}`;
        // (`page`: the page's address, or 'chrome' for the header and footer: the Build's crew stands on that page's card)
        emit({ type: 'build.agent', id: `w${n}`, label: `Writer ${n}`, model: modelLabel(model('BUILD')), state: 'working', text: where.slice(0, 120), page: t.page });
        try {
          const ok = await writePart(this.ctx, t, this.system, () => this.saved(t), onStart);
          onStart = undefined;
          this.landed(t, ok);
        } catch (e) {
          this.failure = e;
        } finally {
          this.inFlight.delete(partKey(t));
        }
      }
      if (worked) emit({ type: 'build.agent', id: `w${n}`, label: `Writer ${n}`, model: modelLabel(model('BUILD')), state: 'done', text: 'Finished' });
    };
    const first = slot(1, () => opened());
    this.workers.push(first);
    // the rest once the first writer's prompt is cached (its first streamed event), or after CACHE_GATE_MS
    this.workers.push((async () => {
      await Promise.race([cached, first, sleep(CACHE_GATE_MS)]);
      await Promise.all(Array.from({ length: MAX_WRITERS - 1 }, (_, i) => slot(i + 2)));
    })());
  }
}

/**
 * The Build of a one run (`--follow <the Plan's job folder>`): set up as soon as the design and the shell are ready,
 * the header and footer written at once, and every page joining the writers the moment the Plan hands it over
 * (`pages/<key>.json`, a newer version only once that page's sections in flight have landed). When the Plan has ended
 * and every page is written, the final pass runs on the whole plan, as in a Build of its own.
 */
async function follow(slug: string, dir: string, webPort: number, specJob: string) {
  const has = (f: string) => existsSync(path.join(specJob, f));
  const ended = () => readJson<{ ok: boolean; reason?: string }>(path.join(specJob, 'spec.end'));
  const failedPlan = (e: { ok: boolean; reason?: string }) => new Stop(`The plan stopped${e.reason ? `: ${e.reason}` : ''}, so the build stops too.`);
  emit({ type: 'phase', phase: 'scaffold', label: 'Waiting for the design' });
  const t0 = Date.now();
  // the design is made by the Plan (or the job that prepared it before Approve) and takes longer on a busy machine: wait
  // as long as the Plan is alive and still writing (its log grows, or its heartbeat `design.wait` while the design is on its way), never past WAIT_DESIGN_MAX_MS; give up only when it went quiet
  const grew = () => Math.max(...['plan.log', 'design.wait'].map((f) => { try { return statSync(path.join(specJob, f)).mtimeMs; } catch { return 0; } }));
  let lastGrowth = Date.now();
  let lastSize = grew();
  while (!(has('design.ready') && has('shell.ready'))) {
    const e = ended();
    if (e && !e.ok) throw failedPlan(e);
    if (e?.ok) break;
    const m = grew();
    if (m !== lastSize) { lastSize = m; lastGrowth = Date.now(); }
    const quiet = Date.now() - lastGrowth > WAIT_DESIGN_MS;
    if (quiet || Date.now() - t0 > WAIT_DESIGN_MAX_MS) throw new Stop('The design didn’t arrive in time.');
    await sleep(250);
  }
  const shell = readPlan(slug);
  const look = readLook(slug);
  if (!shell || !look) throw new Stop('This site has no plan or look to build from.');
  const assets = readAssets(slug);
  const brief = siteBriefSchema.parse(JSON.parse(readFileSync(path.join(dir, 'brief.json'), 'utf8')));
  personAsks = asksOn() ? brief.asks : undefined;

  emit({ type: 'phase', phase: 'scaffold', label: 'Setting up the site' });
  for (const p of shell.pages) pageEvent(p, 'planned');
  // the Plan owns site-specs/<slug>/brief.json in a one run: the Build doesn't write it
  scaffold(slug, webPort, { plan: shell, look, brief, assets }, { keepSections: true });
  // a writer or fixer that rewrites a route has to keep every section's wrapper too; the plan grows as pages are handed over
  const check = { ...(await loadCheckContext(assets.map((a) => a.key), checkOptions(slug, brief))), design: [...familyRulesUnderCard(readCard(slug), designRules(familyOf(readFullDirection(slug)))), ...shaderRules(brief), ...cardRules(slug, () => ctx.plan)], sectionIds: sectionIdsOf(() => ctx.plan) };
  const siteRoot = siteDir(slug);
  // the warm compiler runs in every mode (no model): a section that doesn't type-check is refused in the writer's own call,
  // so a site that would fail its production build never reaches Ready
  const types = new LiveTypesClient(siteRoot);
  const inspector = new Inspector(`http://localhost:${webPort}`);
  const ctx: Ctx = { slug, plan: shell, look, brief, dir, rounds: Number(arg('rounds') ?? 3), inspector, files: new SiteFiles(slug, check, undefined, types), judged: [], ...(types ? { types } : {}) };
  const pieces = ctx.files.list().filter((f) => f.startsWith('src/components/')).map((f) => ctx.files.read(f));
  const design = hash([look.language, pieces]);
  const hashes = readHashes(siteRoot);
  const saved = (t: Part) => {
    hashes[partKey(t)] = partHash(t, design);
    writeAtomic(hashesFile(siteRoot), JSON.stringify(hashes));
  };
  const kept = (t: Part) => hashes[partKey(t)] === partHash(t, design) && !isStub(ctx.files, t);
  emit({ type: 'note', text: 'Set up the kit, the colours, fonts, forms and navigation; each page joins as soon as it is planned' });
  emit({ type: 'site.scaffolded' });
  // the design goes into the library beside the writers (it reads the look, its pieces and the header and footer, all
  // here by now), so it is ready when they are: it can't fail the build, and only a build that passes saves it
  const library: Promise<Prepared | null> = FAST ? Promise.resolve(null) : prepare(slug, brief, assets).catch((e) => { log(`design library: ${(e as Error).message}`); return null; });

  emit({ type: 'phase', phase: 'pages', label: 'Writing the site' });
  // (the compiler is warmed whatever the checks: every writer's file waits for it, and the first to ask paid its whole load while the rest queued behind)
  types?.warm();
  if (!FAST) inspector.warm();
  // the system prompt has the whole site map from the shell: one cached prompt for every writer, whenever it joins
  const system = systemPrompt(ctx, readFileSync(path.join(siteRoot, 'src/site/config.ts'), 'utf8'));
  const parts = new Map<string, Part>();
  const pending = new Map<string, Set<string>>();
  const job = need('job');
  const shots = path.join(dir, 'shots');
  mkdirSync(shots, { recursive: true });
  const pictured = new Set<string>();
  // a page whose parts are all written is photographed once, as the site shows it now
  const picture = (p: PlanPage) => {
    if (pictured.has(p.key)) return;
    pictured.add(p.key);
    pageEvent(p, 'checked');
    if (FAST) return;   // (written is ready: no picture is taken)
    const file = path.join(shots, `page-${p.key}-live.png`);
    void inspector.visit(p, 'desktop', file)
      .then(() => { if (existsSync(file)) emit({ type: 'site.page', path: p.path, title: p.title, state: 'checked', shot: `/studio/jobs/${job}/shots/page-${p.key}-live.png` }); })
      .catch((e: Error) => log(`picture ${p.path}: ${e.message.split('\n')[0]}`));
  };
  const landed = (t: Part, ok: boolean) => {
    if (!ok) return;
    const left = pending.get(t.page);
    left?.delete(t.id);
    // with no checks, a page is ready the moment its last part lands
    const p = FAST && left && !left.size ? ctx.plan.pages.find((x) => x.path === t.page) : null;
    if (p) picture(p);
  };
  // media: a section waits for the clips, models and depth pictures it shows, synced into the site as each is ready
  const ready = new Set<string>();
  const mediaStamp = { videos: 0, models: 0, pictures: 0 };
  const refreshMedia = () => {
    const at = (f: string) => { try { return statSync(path.join(specDir(slug), f)).mtimeMs; } catch { return 0; } };
    const now = { videos: at('videos.json'), models: at('models.json'), pictures: at('pictures.json') };
    // the writers' check knows each clip, model and picture as it lands too: it was told the ones present when the build started, so a site whose
    // media came after (planned before Approve, or still encoding) had every one refused as "There is no clip" and its film dropped (2026-11-28)
    if (now.videos !== mediaStamp.videos) { syncVideos(slug); for (const v of readVideos(slug)) { ready.add(`video:${v.key}`); check.videoKeys?.add(v.key); } }
    if (now.models !== mediaStamp.models) { syncModels(slug); for (const m of readModels(slug)) { ready.add(`model:${m.key}`); check.modelKeys?.add(m.key); } }
    if (now.pictures !== mediaStamp.pictures) { syncPictures(slug); for (const x of readPictures(slug)) { ready.add(`scene:${x.key}`); check.sceneKeys?.add(x.key); } }
    Object.assign(mediaStamp, now);
  };
  refreshMedia();
  const pool = new Pool(ctx, system, saved, landed, (t) => (t.media ?? []).every((m) => ready.has(m)));
  // each page looked at on the running site as its parts land; a part it finds wrong goes back to the writers first (the pool's front), once
  if (!FAST) ctx.looks = new Looks(ctx, {
    complete: (at) => (pending.get(at)?.size ?? 1) === 0,
    repair: async (t, issues) => pool.addFront([repairPart(ctx, t, issues)]),
    checked: (at, shot) => {
      const p = ctx.plan.pages.find((x) => x.path === at);
      if (!p || pictured.has(p.key)) return;
      pictured.add(p.key);
      emit({ type: 'site.page', path: p.path, title: p.title, state: 'checked', ...(shot ? { shot: `/studio/jobs/${job}/shots/${path.basename(shot)}` } : {}) });
    },
  });

  // a ready-made section needs no writer: drawn the moment its page arrives, proved on the site at the end
  const direction = readFullDirection(slug);
  const replaced = readReplaced(siteRoot);
  const plainFiles = new SiteFiles(slug, check);
  const drawn = new Map<string, Part>();
  const drawBlock = (page: PlanPage, t: Part, i: number): boolean => {
    const sec = page.sections[i];
    if (!blocksOn() || !direction || !sec?.block || replaced[partKey(t)]) return false;
    const keyed = { ...t, signature: hash([t.signature, look.voice]) };
    if (hashes[partKey(t)] === partHash(keyed, design) && !isStub(ctx.files, t)) { partEvent(t, 'ready'); drawn.set(partKey(t), t); return true; }
    const r = plainFiles.put(t.file, blockSectionSource(sec.block, sec, ctx.plan, look, fingerprintOf(direction), i === 0));
    if (!r.ok) { log(`block ${partKey(t)} refused at the last check: ${r.reasons.join(' ')}`); return false; }
    hashes[partKey(t)] = partHash(keyed, design);
    writeAtomic(hashesFile(siteRoot), JSON.stringify(hashes));
    partEvent(t, 'ready');
    drawn.set(partKey(t), t);
    return true;
  };

  const chrome = chromeParts(ctx);
  for (const t of chrome) parts.set(partKey(t), t);
  const chromeTodo = chrome.filter((t) => { if (kept(t)) { partEvent(t, 'ready'); return false; } return true; });
  if (chromeTodo.length) pool.add(chromeTodo);

  const taken: Record<string, number> = {};
  let leadSaid = false;
  const pagesDir = path.join(specJob, 'pages');
  const take = () => {
    if (!existsSync(pagesDir)) return;
    for (const f of readdirSync(pagesDir).filter((x) => x.endsWith('.json'))) {
      const got = readJson<{ v: number; page: PlanPage; waiting?: string[] }>(path.join(pagesDir, f));
      if (!got?.page?.sections?.length || got.v <= (taken[got.page.key] ?? 0)) continue;
      const page = got.page;
      const waiting = new Set(got.waiting ?? []);
      // a newer version waits until this page's sections in flight have landed, unless it has each of them as it is (then they go on being written)
      const flying = pool.flyingOn(page.path);
      const same = (t: Part) => { const i = page.sections.findIndex((s) => s.id === t.id); return i >= 0 && !waiting.has(t.id) && sectionPart(page, page.sections[i], i, ctx.plan.chrome.header, slug).signature === t.signature; };
      if (!flying.every(same)) continue;
      const still = new Set(flying.map((t) => t.id));
      taken[page.key] = got.v;
      // a page put again is photographed again once its new sections are in
      pictured.delete(page.key);
      ctx.plan = { ...ctx.plan, pages: ctx.plan.pages.map((p) => (p.key === page.key ? page : p)) };
      addPageRoutes(slug, page);
      // the old version's sections still waiting for a writer go: a section it no longer has must not be written
      pool.drop(page.path);
      for (const k of [...parts.keys()]) if (parts.get(k)!.page === page.path) { parts.delete(k); drawn.delete(k); }
      const mine = page.sections.map((sec, i) => sectionPart(page, sec, i, ctx.plan.chrome.header, slug));
      for (const t of mine) parts.set(partKey(t), t);
      const todo = mine.filter((t, i) => { if (waiting.has(t.id) || still.has(t.id)) return false; if (drawBlock(page, t, i)) return false; if (kept(t)) { partEvent(t, 'ready'); return false; } return true; });
      pending.set(page.path, new Set([...todo.map((t) => t.id), ...waiting, ...still]));
      // the page this build begins with: the first one handed over with a section still to write, said once
      if (!leadSaid && todo.length) { leadSaid = true; emit({ type: 'build.lead', page: page.path }); }
      pageEvent(page, 'writing');
      if (todo.length) pool.add(todo);
      else if (!waiting.size && !still.size) picture(page);
    }
  };

  let endedAt = 0;
  // waiting for the Plan's next page says nothing: while the Plan is visibly working (its log or heartbeat changed in the
  // last 3 minutes) a line says so, or Studio stops this Build after 12 quiet minutes and the Plan with it (QA 2026-11-29)
  const planAlive = () => Math.max(...['plan.log', 'design.wait'].map((f) => { try { return statSync(path.join(specJob, f)).mtimeMs; } catch { return 0; } }));
  const waitBeat = setInterval(() => { if (Date.now() - planAlive() < 3 * 60_000) log('waiting for the plan to hand over its next page'); }, 60_000);
  waitBeat.unref();
  for (;;) {
    take();
    refreshMedia();
    const e = ended();
    if (e && !e.ok) { pool.close(); throw failedPlan(e); }
    if (e?.ok) {
      endedAt ||= Date.now();
      take();
      const missing = ctx.plan.pages.filter((p) => !(taken[p.key] ?? 0));
      if (!missing.length && pool.idle() && (ctx.looks?.idle() ?? true)) break;
      // a Plan that passed hands over every page before it ends: one that didn't is a fault, never a wait forever
      if (missing.length && Date.now() - endedAt > 60_000) { pool.close(); throw new Stop(`The plan ended without ${missing.map((p) => p.title).join(', ')}.`); }
    }
    if (costStopped()) throw new Stop('The cost limit was reached while writing.');
    await sleep(250);
  }
  clearInterval(waitBeat);
  pool.close();
  await pool.done();
  if (costStopped()) throw new Stop('The cost limit was reached while writing.');

  // the whole plan, as the Plan finished it
  ctx.plan = readPlan(slug) ?? ctx.plan;
  refreshMedia();
  if (FAST) return finishFast(ctx, [...parts.values()], system, saved, drawn.size);
  // the ready-made sections, measured on the running site and then looked at beside their neighbours
  const blocks = [...drawn.values()];
  const failedMeasure = blocks.length ? await measureBlocks(ctx, blocks).catch((e) => { log(`measuring the blocks: ${(e as Error).message}`); return []; }) : [];
  await replaceBlocks(ctx, failedMeasure, 'measure', system, saved);
  const standing = blocks.filter((t) => !failedMeasure.some((f) => f.part === t));
  const failedEye = standing.length ? await judgeBlocks(ctx, standing).catch((e) => { log(`judging the blocks: ${(e as Error).message}`); return []; }) : [];
  await replaceBlocks(ctx, failedEye, 'judge', system, saved);
  if (costStopped()) throw new Stop('The cost limit was reached while writing.');
  const result = { ...(await finalPass(ctx, [...parts.values()])), blocks: { drawn: blocks.length, measureFailed: failedMeasure.length, judgeFailed: failedEye.length, judged: ctx.judged } };
  writeFileSync(path.join(dir, 'result.json'), JSON.stringify(result, null, 2));
  reportAsks(ctx);
  types?.close();
  await inspector.close();
  await saveDesign(slug, brief, library, result.gaps);
  process.exit(0);
}

/** What the library does with a site that passed: save its design if nothing was left over, and promote a seed it reused. */
async function saveDesign(slug: string, brief: Parameters<typeof prepare>[1], pending: Promise<Prepared | null>, gaps: string[]) {
  try {
    // a build that left things to look at saves nothing: no wait for the librarian either
    if (gaps.length) { log('design library: not saved: the build left things to look at'); return; }
    const waited = await Promise.race([pending, new Promise<null>((resolve) => setTimeout(() => resolve(null), WAIT_MS))]);
    const saved = commit(slug, brief, waited);
    log(`design library: ${saved}`);
    // said to the person too: the Build's Ready card says the design was saved (it reads this note)
    if (saved.startsWith('saved ')) emit({ type: 'note', text: 'Your design was saved to the design library' });
    const promoted = promote(slug);
    if (promoted) log(`design library: ${promoted}`);
  } catch (e) {
    log(`design library: ${(e as Error).message}`);
  }
}

main().catch((e) => {
  const message = (e as Error).message ?? String(e);
  log(message);
  writeStop({ kind: costStopped() ? 'cost' : e instanceof Stop ? e.kind : 'crash', message: message.slice(0, 500), ...(e instanceof Stop ? e.at : {}) });
  emit({ type: 'error', message: message.slice(0, 500), phase: 'check' });
  process.exit(e instanceof Stop || costStopped() ? 2 : 1);
});
