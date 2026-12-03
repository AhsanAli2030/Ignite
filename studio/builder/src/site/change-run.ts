/**
 * A change to a built website from the Preview's chat: one agent edits the site's real code with typed tools. Each
 * save lands in the running site through Next.js's hot reload, while the chat shows the steps and the preview follows
 * the page being edited. Everything it touches is saved first, so the change can be undone, and a change that fails
 * leaves the site as it was (the worker restores it).
 *
 *   bun studio/builder/src/site/change-run.ts --job <id> --slug <slug> --dir <jobDir> --web-port <n>
 *        --feedback <request.md> [--max-cost 4] [--page <path>] [--target <file>] [--history <file>]
 *
 * cwd: the repo root. stdout: NDJSON JobEvents. Exit 0: done, and it type-checks. 2: not, or a cost limit.
 */
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { tool } from '@anthropic-ai/claude-agent-sdk';
import type { Browser, BrowserContext } from 'playwright-core';
import { z } from 'zod';
import { SITE_PATH, contrastIssues, planPageSchema, siteAssetsSource, siteBriefSchema, siteFormSchema, siteLookSchema, sitePlanSchema, type SiteBrief, type SiteLook, type SitePlan, type StepPage, type StepVerb } from 'studio-shared';
import { costStopped, def, reply, run, setMaxCost, zodWhy, type Agent } from '../agent.ts';
import { authProblem } from '../auth.ts';
import { emit, log } from '../events.ts';
import { prepareFonts } from '../../../../tools/modctl/src/app/font-files.ts';
import { supportedFonts } from '../fonts.ts';
import { effort, model, modelProblem } from '../models.ts';
import { partialJson } from '../partial-json.ts';
import { launch, newContext, shoot } from '../shoot.ts';
import { earlierLabel, readTargetFile, targetBlock } from '../target-block.ts';
import { KIT_DIR, ROOT, arg, kitDoc, need, pageFile, prompt, readAssets, readLook, readPlan, recipients, sectionIdsOf, siteDir, specDir, writeAtomic } from './common.ts';
import { loadCheckContext } from './checker.ts';
import { shaderRules } from './industry.ts';
import { SiteFiles, Snapshot } from './files.ts';
import { PAGES_LAYOUT, fontsSource, pagesLayoutSource, siteFontDefs } from './generate.ts';
import { revisionOf, syncAssets, writeGenerated } from './scaffold.ts';
import { tsc } from './typecheck.ts';
import { checkOptions } from './style.ts';

const MAX_SHOTS = 4;
const OBJECT = z.record(z.string(), z.unknown());

const slug = need('slug');
const job = need('job');
const jobDir = need('dir');
const base = `http://localhost:${need('web-port')}`;

let plan: SitePlan;
let look: SiteLook;
let brief: SiteBrief;
const snapshot = new Snapshot(jobDir);

/* ---------- where a file shows ---------- */

function pageOfFile(rel: string): StepPage | null {
  const section = /^src\/sections\/([^/]+)\//.exec(rel)?.[1];
  const route = /^src\/app\/\(pages\)(?:\/(.+))?\/page\.tsx$/.exec(rel);
  const p = section ? plan.pages.find((x) => x.key === section) : route ? plan.pages.find((x) => x.path === (route[1] ? `/${route[1]}` : '/')) : null;
  return p ? { id: p.key, title: p.title, path: p.path } : null;
}

const short = (rel: string) => rel.replace(/^src\//, '').replace(/^app\/\(pages\)\//, '').replace(/^sections\//, '');

/* ---------- pictures before and after ---------- */

class Shots {
  private browser: Browser | null = null;
  private ctx: BrowserContext | null = null;
  private pages = new Map<string, StepPage>();
  private dead = false;

  private async open() {
    if (!this.ctx && !this.dead) {
      try {
        this.browser = await launch();
        this.ctx = await newContext(this.browser);
      } catch (e) {
        this.dead = true;
        log(`no pictures: ${(e as Error).message}`);
      }
    }
    return this.ctx;
  }

  private async take(p: StepPage, when: 'before' | 'after') {
    const ctx = await this.open();
    if (!ctx) return;
    const name = `${when}-${p.id.replace(/[^A-Za-z0-9_-]/g, '-')}.png`;
    const dir = path.join(jobDir, 'shots');
    mkdirSync(dir, { recursive: true });
    try {
      await shoot(ctx, `${base}${p.path === '/' ? '/' : p.path}`, path.join(dir, name), { full: true });
      emit({ type: 'change.shot', page: p.id, title: p.title, path: p.path, when, url: `/studio/jobs/${job}/shots/${name}` });
    } catch (e) {
      log(`picture of ${p.path} failed: ${(e as Error).message.split('\n')[0]}`);
    }
  }

  /** Before the first edit of a page (at most MAX_SHOTS of them). */
  async before(p: StepPage | null) {
    if (!p || p.path?.includes('[') || this.pages.has(p.id) || this.pages.size >= MAX_SHOTS) return;
    this.pages.set(p.id, p);
    await this.take(p, 'before');
  }

  async after() {
    for (const p of this.pages.values()) await this.take(p, 'after');
    await this.browser?.close().catch(() => undefined);
  }
}

const shots = new Shots();
let herePage: StepPage | null = null;

/* ---------- the running site catching up ---------- */

let liveTimer: ReturnType<typeof setTimeout> | null = null;
const dirty = new Set<string>();
function landed(page: StepPage | null) {
  dirty.add(page?.id ?? '*');
  if (liveTimer) clearTimeout(liveTimer);
  liveTimer = setTimeout(() => {
    liveTimer = null;
    emit({ type: 'live', pages: dirty.has('*') ? ['*'] : [...dirty] });
    dirty.clear();
  }, 700);
}

let n = 0;
const step = (verb: StepVerb, label: string, page: StepPage | null | undefined, state: 'run' | 'ok' | 'fail', id = `s${++n}`, detail?: string) => {
  emit({ type: 'step', id, verb, label, ...(page ? { page } : {}), state, ...(detail ? { detail } : {}) });
  return id;
};

/* ---------- config: plan, look and contact, regenerated into the site ---------- */

function saveShell() {
  for (const f of [path.join(specDir(slug), 'plan.json'), path.join(specDir(slug), 'look.json'), path.join(specDir(slug), 'brief.json')]) snapshot.save(f);
  writeAtomic(path.join(specDir(slug), 'plan.json'), JSON.stringify(plan, null, 2));
  writeAtomic(path.join(specDir(slug), 'look.json'), JSON.stringify(look, null, 2));
  writeAtomic(path.join(specDir(slug), 'brief.json'), JSON.stringify(brief, null, 2));
  const assets = readAssets(slug);
  for (const rel of ['tokens.css', 'fonts.ts', 'config.ts', 'forms.ts', 'form-routes.ts', 'assets.ts']) snapshot.save(path.join(siteDir(slug), 'src', 'site', rel));
  snapshot.save(path.join(siteDir(slug), PAGES_LAYOUT)); // the plan's new revision, undone with the plan
  writeGenerated(slug, plan, look, brief, assets);
  // a font Studio hasn't downloaded yet (a new look): loaded from Google meanwhile, and from the site itself once it is here
  const f = siteFontDefs(look), was = look;
  void prepareFonts([f.h, f.b], log).then(() => { if (look === was) writeAtomic(path.join(siteDir(slug), 'src', 'site', 'fonts.ts'), fontsSource(look, siteDir(slug))); });
}

const deepMerge = (a: unknown, b: unknown): unknown => {
  if (Array.isArray(b) || typeof b !== 'object' || b === null) return b;
  const o = typeof a === 'object' && a !== null && !Array.isArray(a) ? (a as Record<string, unknown>) : {};
  return Object.fromEntries([...new Set([...Object.keys(o), ...Object.keys(b)])].map((k) => [k, k in (b as object) ? deepMerge(o[k], (b as Record<string, unknown>)[k]) : o[k]]));
};

/* ---------- main ---------- */

async function main() {
  setMaxCost(Number(arg('max-cost') ?? 4));
  const problem = authProblem() ?? modelProblem(['CHANGE'], ['GENERATE']);
  if (problem) { emit({ type: 'error', message: problem, phase: 'pages' }); process.exit(1); }
  const p0 = readPlan(slug);
  const l0 = readLook(slug);
  if (!p0 || !l0 || !existsSync(siteDir(slug))) { emit({ type: 'error', message: 'This site has no plan to change.', phase: 'pages' }); process.exit(1); }
  plan = p0;
  look = l0;
  brief = siteBriefSchema.parse(JSON.parse(readFileSync(path.join(specDir(slug), 'brief.json'), 'utf8')));

  // images attached since the last build: into public/media, and into the lookup, saved like any other file
  const assets = readAssets(slug);
  snapshot.save(path.join(siteDir(slug), 'src', 'site', 'assets.ts'));
  syncAssets(slug, assets);
  writeAtomic(path.join(siteDir(slug), 'src', 'site', 'assets.ts'), siteAssetsSource(assets));

  // the revision the site shows is the plan file's as it is now (the plan can change outside a run, and a site built before the revision existed has none). Not saved for an undo:
  // a run that fails or is undone puts back the plan it started with, and with it a layout of that plan's revision; `saveShell` saves the layout when the plan is about to change
  const layout = path.join(siteDir(slug), PAGES_LAYOUT);
  const layoutNow = pagesLayoutSource(revisionOf(slug));
  if (!existsSync(layout) || readFileSync(layout, 'utf8') !== layoutNow) writeAtomic(layout, layoutNow);
  const quiet = snapshot.touched.length; // what the run itself wrote before the agent started: more than this means the agent changed something

  // each page's route has to keep the wrapper of every section the plan gives it, so a change cannot lose a section's mark
  const check = { ...(await loadCheckContext(assets.map((a) => a.key), checkOptions(slug, brief))), design: shaderRules(brief), sectionIds: sectionIdsOf(() => plan) };
  const files = new SiteFiles(slug, check, snapshot);

  const request = readFileSync(need('feedback'), 'utf8').trim();
  const pagePath = arg('page');
  // the page the person is on, from the preview's address: without its query, hash and trailing slashes ("/menu/?x=1#top" is "/menu")
  const pathOnly = (p: string) => p.replace(/[?#].*$/, '').replace(/\/+$/, '') || '/';
  const page = pagePath ? plan.pages.find((x) => x.path === pathOnly(pagePath)) : undefined;
  herePage = page ? { id: page.key, title: page.title, path: page.path } : null;
  const historyFile = arg('history');
  const history = historyFile && existsSync(historyFile) ? (JSON.parse(readFileSync(historyFile, 'utf8')) as { ask: string; target?: unknown; reply: string }[]) : [];

  let finished = false;
  let refusals = 0;
  let summary = '';
  let title = '';

  const tools = [
    def(tool('list_files', 'Every page, section, shared piece and the header and footer.', {}, async () => reply({ files: files.list(), pages: plan.pages.map((x) => ({ key: x.key, path: x.path, title: x.title })) }))),
    def(tool('read_file', 'Reads a file under src/.', { path: z.string() }, async ({ path: rel }) => {
      const id = step('read', `Reading ${short(rel)}`, pageOfFile(rel), 'run');
      const text = files.read(rel);
      step('read', `Reading ${short(rel)}`, pageOfFile(rel), text === null ? 'fail' : 'ok', id);
      return text === null ? reply(`There is no ${rel}`, true) : reply(text);
    })),
    def(tool('edit_file', 'Replaces one exact piece of a file.', { path: z.string(), find: z.string(), replace: z.string() }, async ({ path: rel, find, replace }) => {
      const pg = pageOfFile(rel) ?? (rel.startsWith('src/site/chrome') || rel.startsWith('src/components') ? herePage : null);
      await shots.before(pg);
      const id = stepFor('edit', rel, pg);
      const r = files.edit(rel, find, replace);
      step('edit', `Editing ${short(rel)}`, pg, r.ok ? 'ok' : 'fail', id);
      if (!r.ok) return reply(`Not changed. ${r.reasons.join(' ')}`, true);
      landed(pageOfFile(rel));
      return reply(r.fixed.length ? { ok: true, repaired: r.fixed } : { ok: true });
    })),
    def(tool('put_file', 'Writes a whole file.', { path: z.string(), code: z.string() }, async ({ path: rel, code }) => {
      const pg = pageOfFile(rel) ?? (rel.startsWith('src/site/chrome') || rel.startsWith('src/components') ? herePage : null);
      await shots.before(pg);
      const id = stepFor(files.exists(rel) ? 'edit' : 'add', rel, pg);
      const r = files.put(rel, code);
      step(files.exists(rel) ? 'edit' : 'add', `Writing ${short(rel)}`, pg, r.ok ? 'ok' : 'fail', id);
      if (!r.ok) return reply(`Not written. ${r.reasons.slice(0, 6).join(' ')}`, true);
      landed(pageOfFile(rel));
      return reply(r.fixed.length ? { ok: true, repaired: r.fixed } : { ok: true });
    })),
    def(tool('remove_file', 'Removes a file.', { path: z.string() }, async ({ path: rel }) => {
      const id = step('remove', `Removing ${short(rel)}`, pageOfFile(rel), 'run');
      const r = files.remove(rel);
      step('remove', `Removing ${short(rel)}`, pageOfFile(rel), r.ok ? 'ok' : 'fail', id);
      if (!r.ok) return reply(r.reasons.join(' '), true);
      landed(pageOfFile(rel));
      return reply({ ok: true });
    })),
    def(tool('add_page', 'Registers a new page, with a menu link if nav is given. Write its route and sections next.', { page: OBJECT, nav: z.object({ label: z.string() }).optional() }, async ({ page: raw, nav }) => {
      const parsed = planPageSchema.safeParse({ sections: [], ...raw });
      if (!parsed.success) return reply(zodWhy(parsed.error), true);
      const pg = parsed.data;
      if (!SITE_PATH.test(pg.path)) return reply(`"${pg.path}" isn't a path like /our-work`, true);
      if (plan.pages.some((x) => x.path === pg.path || x.key === pg.key)) return reply('A page with that key or address exists.', true);
      const id = step('add', `Adding the page ${pg.title}`, { id: pg.key, title: pg.title, path: pg.path }, 'run');
      plan = { ...plan, pages: [...plan.pages, pg], nav: nav ? { ...plan.nav, links: [...plan.nav.links, { label: nav.label, page: pg.key }] } : plan.nav };
      saveShell();
      step('add', `Adding the page ${pg.title}`, { id: pg.key, title: pg.title, path: pg.path }, 'ok', id);
      landed(null);
      return reply({ ok: true, write: pageFile(pg.path), sections: `src/sections/${pg.key}/<name>.tsx` });
    })),
    def(tool('remove_page', 'Removes a page, its files and its links.', { key: z.string() }, async ({ key }) => {
      const pg = plan.pages.find((x) => x.key === key);
      if (!pg) return reply(`There is no page "${key}"`, true);
      if (pg.path === '/') return reply('The home page stays.', true);
      const id = step('remove', `Removing the page ${pg.title}`, { id: pg.key, title: pg.title, path: pg.path }, 'run');
      for (const rel of files.list()) if (rel.startsWith(`src/sections/${key}/`) || rel === pageFile(pg.path)) files.remove(rel);
      const keep = (l: { page?: string }) => l.page !== key;
      plan = { ...plan, pages: plan.pages.filter((x) => x.key !== key), nav: { links: plan.nav.links.filter(keep), cta: plan.nav.cta && keep(plan.nav.cta) ? plan.nav.cta : undefined }, footer: { ...plan.footer, columns: plan.footer.columns.map((c) => ({ ...c, links: c.links.filter(keep) })) } };
      saveShell();
      step('remove', `Removing the page ${pg.title}`, null, 'ok', id);
      landed(null);
      return reply({ ok: true });
    })),
    def(tool('get_config', 'The menu, footer, forms and contact details.', {}, async () => reply({ nav: plan.nav, footer: plan.footer, forms: plan.forms, contact: brief.contact }))),
    def(tool('set_config', 'Changes the menu, footer, forms or contact details: send only what changes.', { nav: OBJECT.optional(), footer: OBJECT.optional(), forms: z.array(OBJECT).optional(), contact: OBJECT.optional() }, async ({ nav, footer, forms, contact }) => {
      const shell = sitePlanSchema.pick({ nav: true, footer: true, forms: true }).safeParse({ nav: nav ?? plan.nav, footer: footer ?? plan.footer, forms: forms ?? plan.forms });
      if (!shell.success) return reply(zodWhy(shell.error), true);
      for (const f of shell.data.forms) if (!siteFormSchema.safeParse(f).success) return reply(`The form ${f.key} isn't valid`, true);
      // where messages go is the person's to say: what the site already has, or an address in their own words now
      const said = new Set([...recipients(brief), ...plan.forms.map((f) => f.sendTo.trim().toLowerCase()), ...[request, ...history.map((h) => h.ask)].flatMap((t) => (t.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) ?? []).map((x) => x.toLowerCase()))]);
      const redirected = [...shell.data.forms.map((f) => f.sendTo), typeof (contact as { email?: unknown } | undefined)?.email === 'string' ? (contact as { email: string }).email : ''].map((x) => x.trim().toLowerCase()).filter((x) => x && !said.has(x));
      if (redirected.length) return reply(`Not changed: ${redirected.join(', ')} isn't an address the person gave. Ask them for it in your answer.`, true);
      const nextBrief = contact ? siteBriefSchema.safeParse({ ...brief, contact: { ...brief.contact, ...contact, forms: brief.contact.forms } }) : null;
      if (nextBrief && !nextBrief.success) return reply(zodWhy(nextBrief.error), true);
      const id = step('menu', 'Changing the site’s settings', null, 'run');
      plan = { ...plan, ...shell.data };
      if (nextBrief?.success) brief = nextBrief.data;
      saveShell();
      step('menu', 'Changing the site’s settings', null, 'ok', id);
      landed(null);
      return reply({ ok: true });
    })),
    def(tool('set_look', 'Merges changes into the look: colours, type, shape, motion, logo.', { changes: OBJECT }, async ({ changes }) => {
      const parsed = siteLookSchema.safeParse(deepMerge(look, changes));
      if (!parsed.success) return reply(zodWhy(parsed.error), true);
      const fonts = new Set(supportedFonts(ROOT));
      const problems = [...contrastIssues(parsed.data), ...[parsed.data.type.heading, parsed.data.type.body].filter((k) => !fonts.has(k)).map((k) => `there is no font "${k}". The fonts are: ${[...fonts].join(', ')}`)];
      if (problems.length) return reply(`Not changed. ${problems.join('; ')}`, true);
      await shots.before(herePage ?? { id: 'home', title: 'Home', path: '/' });
      const id = step('look', 'Changing the look', null, 'run');
      look = parsed.data;
      saveShell();
      step('look', 'Changing the look', null, 'ok', id);
      landed(null);
      return reply({ ok: true });
    })),
    def(tool('done', 'Finish: what you tell the person, and a 3–6 word name for the change. Refused while the site has type errors.', { summary: z.string(), title: z.string() }, async (a) => {
      if (snapshot.touched.length > quiet) {
        const id = step('check', 'Checking the code', null, 'run');
        const t = await tsc(files.dir);
        // it never finished: no verdict on the code, so nothing to send the writer back for
        if (t.timedOut) log('types timed out twice; finishing without their verdict');
        if (!t.ok && !t.timedOut && refusals < 3) {
          refusals++;
          step('check', 'Checking the code', null, 'fail', id, `${t.errors.length} errors`);
          return reply(`Not finished. The site has type errors; fix them:\n${t.errors.slice(0, 12).map((e) => `${path.relative(files.dir, path.resolve(files.dir, e.file))}:${e.line} ${e.message}`).join('\n') || t.raw.slice(0, 1500)}`, true);
        }
        if (!t.ok && !t.timedOut) { step('check', 'Checking the code', null, 'fail', id); throw new Error('The change still has type errors'); }
        step('check', 'Checking the code', null, 'ok', id);
      }
      summary = a.summary;
      title = a.title;
      finished = true;
      return reply('ok — finished; stop here.');
    })),
  ];

  /** A step that may already have started while the tool call was being written. */
  const drafted = new Map<string, string>();
  function stepFor(verb: StepVerb, rel: string, pg: StepPage | null) {
    const id = drafted.get(rel) ?? step(verb, `${verb === 'add' ? 'Writing' : 'Editing'} ${short(rel)}`, pg, 'run');
    drafted.delete(rel);
    return id;
  }

  const agent: Agent = {
    name: 'change agent', model: model('CHANGE'), effort: effort('GENERATE'), maxTurns: 40, summarize: true,
    system: `${prompt('change.md')}\n\n# The kit\n${kitDoc(brief)}`,
    tools,
    onSay: (text) => emit({ type: 'say', text }),
    onThinking: (text) => emit({ type: 'change.thinking', text }),
    onDraft: (toolName, input) => {
      if (toolName !== 'put_file' && toolName !== 'edit_file') return;
      const v = partialJson(input) as { path?: unknown } | undefined;
      const rel = typeof v?.path === 'string' ? v.path : '';
      if (!rel || drafted.has(rel) || !/\.tsx?$/.test(rel)) return;
      // the preview opens the page while it is being written
      const pg = pageOfFile(rel);
      drafted.set(rel, step('edit', `Editing ${short(rel)}`, pg, 'run'));
    },
  };

  const pageFiles = page ? [pageFile(page.path), ...files.list().filter((f) => f.startsWith(`src/sections/${page.key}/`))] : [];
  const shown = pageFiles.map((f) => { const t = files.read(f); return t === null ? '' : `--- ${f}\n${t}`; }).filter(Boolean).join('\n\n');
  const text = [
    `<site>\n${JSON.stringify({ name: brief.site.name, voice: brief.voice, pages: plan.pages.map((x) => ({ key: x.key, path: x.path, title: x.title })), uploads: assets.map((a) => ({ key: `asset:${a.key}`, kind: a.kind, label: a.label, alt: a.alt })) })}\n</site>`,
    `<look>\n${JSON.stringify(look)}\n</look>`,
    history.length ? `<earlier>\n${history.map((h) => `They asked: ${h.ask}${earlierLabel(h.target)}\nYou answered: ${h.reply}`).join('\n\n')}\n</earlier>` : '',
    page ? `<their_page path="${page.path}" title="${page.title}">\n${shown}\n</their_page>` : '',
    `<request>\n${request}\n</request>`,
    targetBlock(readTargetFile(arg('target'))),
  ].filter(Boolean).join('\n\n');

  await run(agent, text, 'change');
  for (let round = 1; !finished && round <= 2 && !costStopped(); round++) await run(agent, 'You stopped before done. Finish the change and call done with what you tell the person.', `change-${round}`);
  if (!finished) throw new Error('The change wasn’t finished');

  if (liveTimer) { clearTimeout(liveTimer); liveTimer = null; emit({ type: 'live', pages: dirty.has('*') ? ['*'] : [...dirty] }); }
  // the files saved at the start (assets.ts, and the layout when its revision was behind) are always there: more than that means something changed
  const changed = snapshot.touched.length > quiet;
  if (changed) await new Promise((r) => setTimeout(r, 1500)); // hot reload catches up before the picture
  await shots.after();
  emit({ type: 'reply', text: summary, title, ...(changed ? {} : { unchanged: true }) });
  process.exit(0);
}

main().catch(async (e) => {
  const message = (e as Error).message ?? String(e);
  log(message);
  emit({ type: 'error', message: message.slice(0, 400), phase: 'pages' });
  process.exit(2);
});
