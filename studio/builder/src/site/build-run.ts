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
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { cleanReason, siteBriefSchema, type PlanPage, type StopKind, type PlanSection, type SiteLook, type SitePageState, type SitePlan, type SiteSectionState } from 'studio-shared';
import { abort, costStopped, def, reply, run, setMaxCost, type Agent, type AnyTool } from '../agent.ts';
import { authProblem } from '../auth.ts';
import { emit, log } from '../events.ts';
import { stopIn, writeStop } from '../stop.ts';
import { KIT_DIR, arg, need, pageFile, prompt, readAssets, readDirection, readLook, readPlan, siteDir, specDir, writeAtomic } from './common.ts';
import { loadCheckContext } from './checker.ts';
import { designRules, familyOf, readFullDirection } from './seed.ts';
import { SiteFiles } from './files.ts';
import { STUB_MARK, componentName, footerStubSource, headerStubSource, sectionFile, sectionStubSource } from './generate.ts';
import { Inspector, sendForm, type Issue, type Mode } from './inspector.ts';
import { LiveTypes } from './live-types.ts';
import { scaffold } from './scaffold.ts';
import { buildTail, nextBuild, tsc, type TscError } from './typecheck.ts';

const WRITER_MODEL = 'claude-sonnet-5-5'; // the user chose Sonnet 5.5 at medium effort for generation: cost and time
const FIXER_MODEL = 'claude-sonnet-5-5';
const MAX_WRITERS = 8;
/** A writer's tries: after these, the final pass takes over. */
const MAX_TRIES = 3;
/** The composition is decided in the Plan, so most writers only implement. These parts set the standard, or have no composition. */
const EFFORT = { implement: 'medium', decide: 'medium' } as const;   // generation runs at medium effort (the user's choice)

const kitDoc = () => readFileSync(path.join(KIT_DIR, 'KIT.md'), 'utf8');
const hash = (v: unknown) => createHash('sha1').update(JSON.stringify(v)).digest('hex').slice(0, 16);

const pageEvent = (p: { path: string; title: string }, state: SitePageState, extra: { by?: string; error?: string; reason?: string } = {}) => emit({ type: 'site.page', path: p.path, title: p.title, state, ...extra });

/** One thing a writer writes: a section of a page, or the header or footer. */
type Part = {
  page: string; id: string; title: string; file: string; component: string; signature: string; effort: 'low' | 'medium';
  /** Where to look at it on the running site. */
  at: string; target: string;
  stub: string; ask: string;
};
type Ctx = { slug: string; plan: SitePlan; look: SiteLook; files: SiteFiles; inspector: Inspector; rounds: number; dir: string };

const partEvent = (t: Part, state: SiteSectionState, error?: string) => emit({ type: 'site.section', page: t.page, id: t.id, title: t.title, state, ...(error ? { error: error.slice(0, 200) } : {}) });

/* ---------- what writers are told ---------- */

function systemPrompt(ctx: Ctx, config: string): string {
  const direction = readDirection(ctx.slug);
  const pieces = ctx.files.list().filter((f) => f.startsWith('src/components/') && !f.endsWith('studio-bridge.tsx')).map((f) => `--- ${f}\n${ctx.files.read(f)}`).join('\n\n');
  const { language, ...look } = ctx.look;
  return [
    prompt('build-section.md'),
    `# The kit\n${kitDoc()}`,
    `<look>\n${JSON.stringify(look, null, 1)}\n</look>`,
    `<design_language>\n${language || 'Not written down: follow the design direction, and keep to one treatment of headings, labels and rules.'}\n</design_language>`,
    direction ? `<design_direction>\n${direction.lines.map((l) => `- ${l}`).join('\n')}\n</design_direction>` : '',
    `<signature_pieces>\n${pieces || 'none'}\n</signature_pieces>`,
    `<site_map>\n${ctx.plan.pages.map((p) => `- ${p.key}: ${p.path} (${p.title})`).join('\n')}\n</site_map>`,
    `<forms>\n${ctx.plan.forms.map((f) => `- ${f.key}: ${f.title}`).join('\n') || 'none'}\n</forms>`,
    `<site>\n${config}\n</site>`,
  ].filter(Boolean).join('\n\n');
}

function sectionPart(p: PlanPage, s: PlanSection, i: number, header = ''): Part {
  const key = p.path === '/' && i === 0;
  const near = (x: PlanSection | undefined) => (x ? `${x.kind} on ${x.tone}: ${x.heading.slice(0, 60)}` : 'none');
  const name = componentName(s.id);
  const ask = [
    `Write the section "${s.id}" of the page ${p.title} (${p.path}). The file exports \`${name}\`.`,
    i === 0 ? `It is first on the page: its heading is the page's one <h1>.${header ? ` The header above it: ${header}` : ''}` : 'It is not first on the page: its heading is an <h2>.',
    `The section before it: ${near(p.sections[i - 1])}. After it: ${near(p.sections[i + 1])}.`,
    `<section>\n${JSON.stringify(s, null, 1)}\n</section>`,
  ].join('\n\n');
  return {
    page: p.path, id: s.id, title: s.heading.slice(0, 70) || s.kind, file: sectionFile(p.key, s.id), component: name, ask,
    signature: hash(s), effort: key || !s.composition ? EFFORT.decide : EFFORT.implement,
    at: p.path, target: s.id, stub: sectionStubSource(s),
  };
}

function chromeParts(ctx: Ctx): Part[] {
  const home = ctx.plan.pages[0]?.path ?? '/';
  const part = (id: 'header' | 'footer', component: string, title: string, direction: string, stub: string): Part => ({
    page: 'chrome', id, title, file: `src/site/chrome/${id}.tsx`, component, effort: EFFORT.decide, at: home, target: id, stub,
    signature: hash(direction),
    ask: `Write the site's ${id}: \`src/site/chrome/${id}.tsx\`, exporting \`${component}\`.\n\n<direction>\n${direction || `Follow the design direction's ${id} line.`}\n</direction>`,
  });
  return [part('header', 'Header', 'Header', ctx.plan.chrome.header, headerStubSource()), part('footer', 'Footer', 'Footer', ctx.plan.chrome.footer, footerStubSource())];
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
  const putSection = def(tool('put_section', 'Writes your part of the site. Checked at once, on the running site; a problem comes back here.', { code: z.string() }, async ({ code }) => {
    tries++;
    partEvent(t, 'checking');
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
    const r = ctx.files.put(t.file, code);
    if (!r.ok) return refused(`Not written. ${r.reasons.slice(0, 6).join(' ')}`);
    saved();
    const issues = await ctx.inspector.section(t.at, t.target, [t.file.replace(/^src\//, ''), t.component]);
    if (issues.length) return refused(`It landed, but the running site shows: ${issues.join(' ')} Fix this and put the whole file again.`);
    finished = true;
    partEvent(t, 'ready');
    return reply(r.fixed.length ? `ok — repaired ${r.fixed.join(', ')}; finished, stop here.` : 'ok — finished; stop here.');
  }));
  const agent: Agent = { name: `writer ${t.page === 'chrome' ? t.id : `${t.page} ${t.id}`}`, model: WRITER_MODEL, effort: t.effort, maxTurns: MAX_TRIES + 3, system, tools: [putSection], onStart };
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
    if (p && left && !left.size) pageEvent(p, 'checked');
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
  await Promise.race([cached, first, new Promise((r) => setTimeout(r, 30_000))]);
  const results = await Promise.allSettled([first, ...Array.from({ length: Math.min(MAX_WRITERS - 1, queue.length) }, worker)]);
  const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
  if (failed) throw failed.reason;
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
      const r = ctx.files.edit(rel, find, replace);
      return r.ok ? reply(r.fixed.length ? { ok: true, repaired: r.fixed } : { ok: true }) : reply(`Not changed. ${r.reasons.join(' ')}`, true);
    })),
    def(tool('put_file', 'Writes one file of the site. Checked at once; a refusal says why.', { path: z.string(), code: z.string() }, async ({ path: rel, code }) => {
      const r = ctx.files.put(rel, code);
      return r.ok ? reply(r.fixed.length ? { ok: true, repaired: r.fixed } : { ok: true }) : reply(`Not written. ${r.reasons.slice(0, 6).join(' ')}`, true);
    })),
    def(tool('done', 'Finish: a line on what you fixed.', { summary: z.string(), stuck: SITE_STUCK }, async ({ stuck }) => { onDone(stuck); return reply('ok — finished; stop here.'); })),
  ];
}

/**
 * One fixer session on a set of problems: a file's compiler errors, what a visit found, or a part with no writer left. Returns
 * why it could not finish, for the site's owner, when it said (its `stuck`).
 */
async function fix(ctx: Ctx, id: string, problems: string, focus: string[]): Promise<string | undefined> {
  let finished = false;
  let why: string | undefined;
  const agent: Agent = {
    name: `fixer ${id}`, model: FIXER_MODEL, effort: 'medium', maxTurns: 24,
    system: `${prompt('build-fix.md')}\n\n# The kit\n${kitDoc()}`,
    tools: fixerTools(ctx, (stuck) => { finished = true; why = cleanReason(stuck); }),
  };
  const sources = focus.map((rel) => { const t = ctx.files.read(rel); return t === null ? '' : `--- ${rel}\n${t}`; }).filter(Boolean).join('\n\n');
  await run(agent, `<problems>\n${problems}\n</problems>\n\n<files>\n${sources}\n</files>\n\nAll the files you can write: ${ctx.files.list().join(', ')}\n\nFix these, then call done.`, id);
  if (!finished && !costStopped()) await run(agent, 'You stopped before done. Fix what remains and call done.', `${id}-2`);
  return why;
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
async function typesOnce(ctx: Ctx): Promise<{ ok: boolean; errors: TscError[]; raw: string }> {
  const r = await tsc(ctx.files.dir);
  const errors = r.errors.filter((e) => !relOf(ctx.files.dir, e.file).startsWith('.next'));
  const ok = r.ok || (r.errors.length > 0 && !errors.length);
  const byFile = new Set(errors.map((e) => relOf(ctx.files.dir, e.file)));
  emit({ type: 'site.gate', gate: 'types', ok, errors: ok ? 0 : errors.length || 1, ...(ok ? {} : { detail: [...byFile].slice(0, 3).map((f) => `${f.replace(/^src\//, '')}: ${errors.find((e) => relOf(ctx.files.dir, e.file) === f)!.message.slice(0, 120)}`).join('; ') || buildTail(r.raw, 4) }) });
  return { ok, errors, raw: r.raw };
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
  return all.flat();
}

async function finalPass(ctx: Ctx, parts: Part[]): Promise<{ gaps: string[]; fixRounds: number }> {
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
  const pageOfForm = (key: string) => plan.pages.find((p) => p.sections.some((s) => s.copy.form === key))?.path ?? '/';

  for (let round = 0; ; round++) {
    const stubs = parts.filter((t) => isStub(files, t));
    const [types, bundle, visits, sent] = await Promise.all([
      codeChanged ? typesOnce(ctx) : Promise.resolve({ ok: true, errors: [] as TscError[], raw: '' }),
      codeChanged ? bundleOnce(ctx) : Promise.resolve({ ok: true, tail: '' }),
      visitPages(ctx, visitPending),
      Promise.all(formsPending.map((f) => sendForm(inspector.base, files.dir, f, pageOfForm(f.key)))),
    ]);
    // a fresh visit replaces what that page said last time
    const visited = new Set(visitPending.map((p) => p.path));
    warnings = new Map([...warnings].filter(([, i]) => !visited.has(i.page)));
    for (const i of visits) if (i.level === 'warn') warnings.set(`${i.page}:${i.what}`, i);
    const pageErrors = visits.filter((i) => i.level === 'error');
    emit({ type: 'site.gate', gate: 'pages', ok: !pageErrors.length, errors: pageErrors.length, detail: pageErrors.length ? pageErrors.slice(0, 2).map((i) => `${i.page}: ${i.what}`).join('; ').slice(0, 300) : `${totalVisits} visits on ${ctx.look.palette.dark ? 'desktop, phone and dark' : 'desktop and phone'}: no errors, nothing wider than the screen` });
    const formErrors = sent.flat();
    emit({ type: 'site.gate', gate: 'forms', ok: !formErrors.length, errors: formErrors.length, detail: formErrors.length ? formErrors[0].what.slice(0, 300) : plan.forms.length ? `${plan.forms.length} form${plan.forms.length === 1 ? '' : 's'} sent with sample answers and received` : 'This site has no forms' });
    left = [...pageErrors, ...formErrors];
    const failing = new Set([...left.map((i) => i.page), ...stubs.map((t) => t.page)]);
    for (const at of [...reasons.keys()]) if (!failing.has(at)) reasons.delete(at);   // a page that passes has no reason left

    const clean = types.ok && bundle.ok && !left.length && !stubs.length;
    if (clean) break;
    if (round >= ctx.rounds || costStopped()) {
      if (stubs.length) {
        const message = `${stubs.map((t) => `${t.page === 'chrome' ? '' : `${t.page} → `}${t.id}`).join(', ')} still ${stubs.length === 1 ? 'shows a skeleton' : 'show skeletons'}: ${stubs.length === 1 ? 'its writer' : 'their writers'} didn’t finish.`;
        // the first page that has a part left unwritten is the one it couldn't finish (the header and footer belong to no page)
        const p = plan.pages.find((x) => stubs.some((t) => t.page === x.path));
        const reason = p && reasons.get(p.path);
        if (p) pageEvent(p, 'failed', { error: message.slice(0, 140), ...(reason ? { reason } : {}) });
        throw new Stop(message, p ? { page: p.path, ...(reason ? { reason } : {}) } : {});
      }
      if (!types.ok) throw new Stop(`The code still has ${types.errors.length || 1} type error${types.errors.length === 1 ? '' : 's'}: ${types.errors.slice(0, 2).map((e) => `${e.file}: ${e.message}`).join('; ').slice(0, 400)}`);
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
      jobs.push(fix(ctx, `stub-${t.id}-${round}`, `${t.file} is still a skeleton: its writer didn't finish. Write it with put_file, exporting \`${t.component}\`, following this exactly, on this design:\n\n${t.ask}\n\n<design>\n${JSON.stringify(ctx.look)}\n</design>`, [t.file]).then(about(p?.path)));
    }
    if (!types.ok) {
      const byFile = new Map<string, TscError[]>();
      for (const e of types.errors) { const f = relOf(files.dir, e.file); byFile.set(f, [...(byFile.get(f) ?? []), e]); }
      const groups = [...byFile.entries()];
      const batches: [string, TscError[]][][] = [];
      for (let i = 0; i < groups.length; i += 3) batches.push(groups.slice(i, i + 3));
      if (!batches.length) batches.push([]);
      batches.slice(0, 4).forEach((b, i) => jobs.push(fix(ctx, `types-${round}-${i}`, b.flatMap(([f, es]) => es.map((e) => `${f}:${e.line} ${e.message}`)).join('\n') || types.raw.slice(0, 3000), b.map(([f]) => f)).then(() => undefined)));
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
      jobs.push(fix(ctx, `visit-${p.key}-${round}`, mine.map((i) => `${i.page}: ${i.what}`).join('\n'), focus.slice(0, 14)).then(about(p.path)));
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
  return { gaps: [...left, ...warnings.values()].map((i) => `${i.page}: ${i.what}`.slice(0, 160)).slice(0, 8), fixRounds };
}

/* ---------- main ---------- */

async function main() {
  const slug = need('slug');
  need('job');
  const dir = need('dir');
  stopIn(dir);   // why it stops (stop.json), for the worker
  const webPort = Number(need('web-port'));
  setMaxCost(Number(arg('max-cost') ?? 8));
  const problem = authProblem();
  if (problem) { emit({ type: 'error', message: problem, phase: 'scaffold' }); process.exit(1); }
  const plan = readPlan(slug);
  const look = readLook(slug);
  if (!plan || !look) { emit({ type: 'error', message: 'This site has no plan or look to build from.', phase: 'scaffold' }); process.exit(1); }
  const assets = readAssets(slug);
  const brief = siteBriefSchema.parse(JSON.parse(readFileSync(path.join(dir, 'brief.json'), 'utf8')));

  emit({ type: 'phase', phase: 'scaffold', label: 'Setting up the site' });
  for (const p of plan.pages) pageEvent(p, 'planned');
  scaffold(slug, webPort, { plan, look, brief, assets });
  writeAtomic(path.join(specDir(slug), 'brief.json'), JSON.stringify(brief, null, 2));

  // what the site's design family refuses is refused here too: writers and fixers alike are told what to do instead
  const check = { ...(await loadCheckContext(assets.map((a) => a.key))), design: designRules(familyOf(readFullDirection(slug))) };
  const siteRoot = siteDir(slug);
  const types = new LiveTypes(siteRoot);
  const inspector = new Inspector(`http://localhost:${webPort}`);
  const ctx: Ctx = { slug, plan, look, dir, rounds: Number(arg('rounds') ?? 3), inspector, files: new SiteFiles(slug, check, undefined, types) };

  // the home hero first (it primes the cache), then the header and footer, then everything else in page order
  const sections = plan.pages.flatMap((p) => p.sections.map((s, i) => sectionPart(p, s, i, plan.chrome.header)));
  const parts = [...sections.slice(0, 1), ...chromeParts(ctx), ...sections.slice(1)];
  const pieces = ctx.files.list().filter((f) => f.startsWith('src/components/')).map((f) => ctx.files.read(f));
  const design = hash([look.language, pieces]);
  const hashes = readHashes(siteRoot);

  const todo: Part[] = [];
  for (const t of parts) {
    if (hashes[partKey(t)] === partHash(t, design) && !isStub(ctx.files, t)) { partEvent(t, 'ready'); continue; }
    writeFileSync(path.join(siteRoot, t.file), t.stub);
    partEvent(t, 'queued');
    todo.push(t);
  }
  if (parts.length > todo.length) emit({ type: 'note', text: `Kept ${parts.length - todo.length} part${parts.length - todo.length === 1 ? '' : 's'} already written for this plan` });
  for (const p of plan.pages) if (!todo.some((t) => t.page === p.path)) pageEvent(p, 'checked');
  emit({ type: 'note', text: 'Set up the kit, the colours, fonts, forms, navigation and every page, with a skeleton for each section' });
  emit({ type: 'site.scaffolded' });

  // the page this build begins with: the first one with a section still to write (a rebuild keeps the parts written for the same
  // plan, so it is not always the plan's first); said before any writer starts
  const begins = todo.find((t) => t.page !== 'chrome');
  if (begins) emit({ type: 'build.lead', page: begins.page });
  emit({ type: 'phase', phase: 'pages', label: 'Writing the site' });
  inspector.warm();
  types.warm();
  await writeAll(ctx, todo, systemPrompt(ctx, readFileSync(path.join(siteRoot, 'src/site/config.ts'), 'utf8')), (t) => {
    hashes[partKey(t)] = partHash(t, design);
    writeAtomic(hashesFile(siteRoot), JSON.stringify(hashes));
  });
  if (costStopped()) throw new Stop('The cost limit was reached while writing.');

  const result = await finalPass(ctx, parts);
  writeFileSync(path.join(dir, 'result.json'), JSON.stringify(result, null, 2));
  await inspector.close();
  process.exit(0);
}

main().catch((e) => {
  const message = (e as Error).message ?? String(e);
  log(message);
  writeStop({ kind: costStopped() ? 'cost' : e instanceof Stop ? e.kind : 'crash', message: message.slice(0, 500), ...(e instanceof Stop ? e.at : {}) });
  emit({ type: 'error', message: message.slice(0, 500), phase: 'check' });
  process.exit(e instanceof Stop || costStopped() ? 2 : 1);
});
