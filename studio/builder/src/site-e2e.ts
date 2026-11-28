/**
 * Studio end to end for websites, the way a person uses it: a customer with their own needs and their own taste in
 * looks types one line, answers every interview round (options and typed facts: email, phone, address, hours), approves
 * the Brief, and waits for the site. Then the site is photographed (every page on desktop, the home page on a phone),
 * its home page's layout is measured in the browser (for sameness.ts), and a rater playing that customer scores what
 * was asked against what was delivered, and whether the look follows what they asked for.
 *
 *   bun studio/builder/src/site-e2e.ts --cases=<file.json> [--only=a,b] [--jobs=2] [--out=studio-data/campaign/<date>] [--rerate]
 *
 * --rerate: sites already built in <out> are photographed, measured and rated again; nothing is built.
 *
 * A case: { id, persona, prompt, design?, facts: { email, phone, address, … }, asks: ["online table booking", …] }.
 * `design` is the look in the customer's own words ("" or absent: they leave it to Studio). Needs Studio running
 * (bun run dev:studio). Writes <out>/<case>.json as each site finishes (a case with a result file is skipped next time),
 * <out>/shots/<case>/*.png, <out>/layout/<case>.json and <out>/report.md.
 */
process.env.STUDIO_EVENTS = 'off'; // the rater runs through agent.ts: its usage lines are not this tool's output
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { query, tool } from '@anthropic-ai/claude-agent-sdk';
import type { Page } from 'playwright-core';
import sharp from 'sharp';
import { z } from 'zod';
import { studioPick, type BatchAnswer, type BatchQuestion } from 'studio-shared';
import { model } from './models.ts';
import { def, reply, run, type Agent } from './agent.ts';
import { claudeEnv } from './auth.ts';
import { api, buildJobOf, eventsOf, flag, freeGb, log, networkBack, ROOT, settle, signIn, sleep, until } from './e2e-common.ts';
import type { BrowserContext } from 'playwright-core';
import { launch, newContext, shoot } from './shoot.ts';

const OUT = flag('out') ?? path.join(ROOT, 'studio-data', 'campaign', new Date().toISOString().slice(0, 10));
const ONLY = flag('only')?.split(',');
const JOBS = Number(flag('jobs') ?? 2);
const RERATE = process.argv.includes('--rerate');
/**
 * How long the customer reads the Brief before Approve: `prepared` (until Studio's background work for it is done: the design and the site map, at most
 * 10 minutes), a number of seconds, or nothing (Approve at once, as before).
 */
const THINK = flag('think');

export type SiteCase = { id: string; persona: string; prompt: string; design?: string; facts: Record<string, string>; asks: string[] };

if (!flag('cases')) throw new Error('--cases=<file.json> is required');
const CASES: SiteCase[] = (JSON.parse(readFileSync(path.resolve(flag('cases')!), 'utf8')) as SiteCase[]);

/* ---------- the simulated customer ---------- */

/** A question of the round as the simulated customer reads it: its words, how it is answered, the answers to pick from, a typed fact's kind and what Studio prefilled, and the designer's own pick. */
const asked = (q: BatchQuestion) => ({
  id: q.id, question: q.question, kind: q.input ? `typed ${q.input.kind}` : q.control.kind,
  ...(q.input ? { prefilled: q.input.value ?? '' } : q.control.kind === 'number' ? { range: `${q.control.min} to ${q.control.max} ${q.control.unit}, in steps of ${q.control.step}` } : { answers: q.suggestions.map((s) => s.label) }),
  designersPick: studioPick(q),
});

async function answer(c: SiteCase, history: string, questions: BatchQuestion[]): Promise<{ answers: BatchAnswer[]; note: string }> {
  const system = `You play a small-business customer being interviewed by a web designer about the website they want. Persona: ${c.persona}
Your original request was: "${c.prompt}"
What you need the site to do (bring these up whenever a question touches them, or in the note if no question does, until each has been said once): ${c.asks.map((a) => `"${a}"`).join('; ')}.
${c.design ? `How you want it to look, in your words: "${c.design}". Whenever a question touches the look, the feel, colours, type or pictures, say this in your own words; if no question asks about the look, say it in the note of the first round.` : 'You have no particular look in mind: you leave the design to the designer.'}
Your business facts (type these exactly when asked for one): ${JSON.stringify(c.facts)}.
Answer the form like that real person would. A question with answers: pick by their exact label (several only where the kind is "multi"), sometimes type your own words instead ("other"), occasionally leave a question out when you don't care (the designer keeps their pick). A typed question (kind "typed …"): leave "selected" empty and put the fact in "other" (or leave it out to keep what was prefilled). Stay consistent with what you said before. Return ONLY JSON: {"answers":[{"id":"<question id>","selected":["<exact answer label>"],"value":<a number, only for a number question>,"other":"<free text or empty>"}],"note":"<optional extra remark or empty>"}`;
  const prompt = `${history}\n\nThe designer now asks:\n${JSON.stringify(questions.map(asked))}`;
  let text = '';
  for await (const m of query({ prompt, options: { model: model('PLAN'), systemPrompt: system, tools: [], settingSources: [], maxTurns: 1, env: claudeEnv() } })) {
    if (m.type === 'result' && m.subtype === 'success') text = (m as { result?: string }).result ?? '';
  }
  try {
    const j = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)) as { answers?: Partial<BatchAnswer>[]; note?: string };
    const answers = (j.answers ?? []).flatMap((a) => (typeof a.id === 'string' ? [{ id: a.id, selected: Array.isArray(a.selected) ? a.selected : [], ...(typeof a.value === 'number' ? { value: a.value } : {}), other: a.other ?? '' }] : []));
    return { answers, note: j.note ?? '' };
  } catch {
    return { answers: [], note: '' };
  }
}

type Round = { recap: string; questions: BatchQuestion[]; answers: BatchAnswer[]; note: string };

async function interview(c: SiteCase, slug: string): Promise<{ rounds: Round[]; done: { summary: string; decided: string[] } | null; seconds: number }> {
  const t0 = Date.now();
  const rounds: Round[] = [];
  let history = '';
  let retried = false;
  for (let i = 0; i < 400; i++) {
    const p = await api(`/studio/projects/${slug}`);
    if (p.thinking) { await sleep(3000); continue; }
    if (p.interview === 'done') {
      const msgs = await api<any[]>(`/studio/projects/${slug}/messages`);
      const done = [...msgs].reverse().find((m) => m.form?.kind === 'done')?.form ?? null;
      return { rounds, done, seconds: Math.round((Date.now() - t0) / 1000) };
    }
    if (p.interview === 'stalled' || p.interview === 'legacy') {
      if (retried) throw new Error(`interview stalled: ${p.interviewError ?? '?'}`);
      retried = true;
      await api(`/studio/projects/${slug}/interview/retry`, { method: 'POST' });
      continue;
    }
    if (p.interview === 'asking') {
      const msgs = await api<any[]>(`/studio/projects/${slug}/messages`);
      const form = [...msgs].reverse().find((m) => m.form?.kind === 'questions');
      const questions = form.form.questions as BatchQuestion[];
      const got = await answer(c, history, questions);
      log(`  ${c.id}: round ${rounds.length + 1} — ${questions.length} question(s): ${questions.map((q) => q.header).join(', ')}`);
      rounds.push({ recap: form.form.recap || form.form.intro, questions, answers: got.answers, note: got.note });
      history += `\n\nRound ${rounds.length}: ${questions.map((q) => `${q.question} → ${JSON.stringify(got.answers.find((a) => a.id === q.id) ?? {})}`).join(' | ')}${got.note ? ` | note: ${got.note}` : ''}`;
      await api(`/studio/projects/${slug}/answers`, { method: 'POST', body: { questionsId: form.id, answers: got.answers, note: got.note } });
      await sleep(2000);
      continue;
    }
    await sleep(3000);
  }
  throw new Error('the interview never finished');
}

/* ---------- the delivered site, photographed and measured ---------- */

/**
 * The home page's layout as drawn: the header, every band of the page (the main element's top-level blocks, or the
 * body's) and the footer, each as its height, background tone, alignment, how much is picture and where, and how many
 * columns it lays out. sameness.ts compares these sequences between sites.
 */
export type Band = { role: 'header' | 'band' | 'footer'; h: number; tone: number; dark: boolean; align: 'centre' | 'left' | 'right' | 'none'; media: number; mediaAt: 'full' | 'left' | 'right' | 'centre' | 'none'; cols: number; headingPx: number };
export type Layout = { width: number; height: number; bands: Band[]; fonts: string[]; radius: number };

async function measure(page: Page): Promise<Layout> {
  return page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const lum = (c: string) => {
      const m = c.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/);
      if (!m || (m[4] !== undefined && Number(m[4]) < 0.1)) return -1;
      return (0.2126 * Number(m[1]) + 0.7152 * Number(m[2]) + 0.0722 * Number(m[3])) / 255;
    };
    // the painted background of an element: its own, else the nearest ancestor's, else the page's
    const bgOf = (el: Element | null): number => {
      for (let e = el; e; e = e.parentElement) { const l = lum(getComputedStyle(e).backgroundColor); if (l >= 0) return l; }
      return 1;
    };
    const visible = (r: DOMRect) => r.width > 4 && r.height > 4;
    // a section wrapper drawn as display: contents has no box of its own: its children's boxes, joined
    const rectOf = (el: Element): DOMRect => {
      if (getComputedStyle(el).display !== 'contents') return el.getBoundingClientRect();
      const rs = [...el.children].map(rectOf).filter(visible);
      if (!rs.length) return new DOMRect(0, 0, 0, 0);
      const l = Math.min(...rs.map((x) => x.left)); const t = Math.min(...rs.map((x) => x.top));
      return new DOMRect(l, t, Math.max(...rs.map((x) => x.right)) - l, Math.max(...rs.map((x) => x.bottom)) - t);
    };
    const band = (el: Element, role: 'header' | 'band' | 'footer') => {
      const r = rectOf(el);
      const top = r.top + window.scrollY;
      const media = [...el.querySelectorAll('img, video, canvas, picture, svg[width], [style*="background-image"]')].map((m) => m.getBoundingClientRect()).filter(visible);
      const area = Math.max(1, r.width * r.height);
      const covered = Math.min(1, media.reduce((s, m) => s + m.width * m.height, 0) / area);
      const big = media.sort((a, b) => b.width * b.height - a.width * a.height)[0];
      const mediaAt = !big || covered < 0.05 ? 'none' : big.width > r.width * 0.8 ? 'full' : big.left + big.width / 2 < r.left + r.width * 0.4 ? 'left' : big.left + big.width / 2 > r.left + r.width * 0.6 ? 'right' : 'centre';
      const heading = el.querySelector('h1, h2, h3');
      let align: Band['align'] = 'none';
      let headingPx = 0;
      if (heading) {
        const hr = heading.getBoundingClientRect();
        const ta = getComputedStyle(heading).textAlign;
        headingPx = parseFloat(getComputedStyle(heading).fontSize) || 0;
        align = ta === 'center' || Math.abs(hr.left + hr.width / 2 - vw / 2) < vw * 0.04 && hr.width < vw * 0.8 ? 'centre' : ta === 'right' || ta === 'end' ? 'right' : 'left';
      }
      // columns: distinct left edges of the visible blocks a level or two down that sit side by side
      const kids = [...el.querySelectorAll(':scope > * > *, :scope > * > * > *, :scope > * > * > * > *')].map((k) => k.getBoundingClientRect()).filter((k) => visible(k) && k.width < r.width * 0.9 && k.height > 40);
      const lefts = new Set(kids.map((k) => Math.round(k.left / 24)));
      return { role, top, h: Math.round((r.height / vh) * 100) / 100, tone: Math.round(bgOf(el) * 100) / 100, dark: bgOf(el) < 0.35, align, media: Math.round(covered * 100) / 100, mediaAt, cols: Math.min(6, Math.max(1, lefts.size)), headingPx: Math.round(headingPx) };
    };
    const header = document.querySelector('header');
    const footer = [...document.querySelectorAll('footer')].pop() ?? null;
    const main = document.querySelector('main');
    // the page's sections: Studio marks each with data-section; else the main element's (or the body's) blocks
    const marked = [...document.querySelectorAll('[data-section]')].filter((e) => !e.parentElement?.closest('[data-section]'));
    const parts = (marked.length ? marked : [...(main ?? document.body).children]).filter((e) => e !== header && e !== footer && !['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(e.tagName) && visible(rectOf(e)) && rectOf(e).height > 60);
    const bands = [
      ...(header ? [band(header, 'header')] : []),
      ...parts.map((e) => band(e, 'band')),
      ...(footer ? [band(footer, 'footer')] : []),
    ].sort((a, b) => a.top - b.top).map(({ top: _t, ...b }) => b);
    const fonts = [...new Set([...document.querySelectorAll('h1, h2, p, a')].slice(0, 40).map((e) => getComputedStyle(e).fontFamily.split(',')[0].replace(/["']/g, '').trim()))];
    const btn = document.querySelector('main a[class*="rounded"], main button, main a[href]');
    const radius = btn ? parseFloat(getComputedStyle(btn).borderTopLeftRadius) || 0 : 0;
    return { width: vw, height: document.documentElement.scrollHeight, bands, fonts, radius };
  }) as Promise<Layout>;
}

/** The whole page, down to 12000 px (lazy pictures and scroll-in sections loaded on the way down). */
async function shootFull(ctx: BrowserContext, url: string, out: string) {
  const page = await ctx.newPage();
  try {
    await page.goto(url, { waitUntil: 'networkidle', timeout: 45_000 }).catch(() => page.waitForLoadState('load', { timeout: 15_000 }));
    await page.evaluate(async () => {
      for (let y = 0; y < Math.min(document.documentElement.scrollHeight, 12000); y += Math.max(400, window.innerHeight - 100)) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); }
      window.scrollTo(0, 0);
    }).catch(() => undefined);
    await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' }).catch(() => undefined);
    await page.waitForTimeout(1500);
    const height = await page.evaluate(() => document.documentElement.scrollHeight).catch(() => 800);
    const width = page.viewportSize()?.width ?? 1280;
    await page.screenshot({ path: out, type: 'png', fullPage: true, clip: { x: 0, y: 0, width, height: Math.min(height, 12000) } });
  } finally {
    await page.close();
  }
}

async function waitUp(url: string) {
  for (let i = 0; i < 60; i++) {
    const ok = await fetch(url, { signal: AbortSignal.timeout(10_000) }).then((r) => r.status < 500, () => false);
    if (ok) return true;
    await sleep(3000);
  }
  return false;
}

/** Every page on desktop (full length), the home page's first screen on desktop and on a phone, the home layout. */
async function photograph(c: SiteCase, base: string, pages: { key: string; path: string }[]) {
  const dir = path.join(OUT, 'shots', c.id);
  mkdirSync(dir, { recursive: true });
  mkdirSync(path.join(OUT, 'layout'), { recursive: true });
  const browser = await launch();
  const taken: string[] = [];
  try {
    const desk = await newContext(browser, { viewport: { width: 1280, height: 800 } });
    for (const p of pages.filter((x) => !x.path.includes('['))) {
      const out = path.join(dir, `${p.key}-desktop.png`);
      try { await shootFull(desk, `${base}${p.path}`, out); taken.push(out); } catch (e) { log(`  ${c.id}: ${p.path} not photographed — ${(e as Error).message.slice(0, 120)}`); }
    }
    try { await shoot(desk, `${base}/`, path.join(dir, 'home-fold.png')); } catch { /* the full one is enough */ }
    const page = await desk.newPage();
    await page.goto(`${base}/`, { waitUntil: 'networkidle', timeout: 45_000 }).catch(() => undefined);
    await page.waitForTimeout(1500);
    const layout = await measure(page).catch((e) => { log(`  ${c.id}: layout not measured — ${(e as Error).message.slice(0, 120)}`); return null; });
    if (layout) writeFileSync(path.join(OUT, 'layout', `${c.id}.json`), `${JSON.stringify(layout, null, 2)}\n`);
    await page.close();
    const phone = await newContext(browser, { viewport: { width: 390, height: 844 }, mobile: true });
    try { await shoot(phone, `${base}/`, path.join(dir, 'home-phone.png')); taken.push(path.join(dir, 'home-phone.png')); } catch { /* desktop is enough */ }
    // every page on a phone too, full length (kept for comparison, not sent to the rater)
    for (const p of pages.filter((x) => !x.path.includes('['))) {
      try { await shootFull(phone, `${base}${p.path}`, path.join(dir, `${p.key}-phone.png`)); } catch (e) { log(`  ${c.id}: ${p.path} not photographed on a phone — ${(e as Error).message.slice(0, 120)}`); }
    }
  } finally {
    await Promise.race([browser.close().catch(() => undefined), new Promise((r) => setTimeout(r, 10_000))]);
  }
  return taken;
}

/** A page for a model: cut into pieces 1600 px tall (at most `n`), each 800 px wide, as JPEG. */
async function forModel(file: string, n = 3) {
  const { width = 1280, height = 800 } = await sharp(file).metadata();
  const out: { mediaType: 'image/jpeg'; data: string }[] = [];
  for (let top = 0; top < height && out.length < n; top += 1600) {
    const buf = await sharp(file).extract({ left: 0, top, width, height: Math.min(1600, height - top) }).resize({ width: Math.min(800, width), withoutEnlargement: true }).jpeg({ quality: 70 }).toBuffer();
    out.push({ mediaType: 'image/jpeg', data: buf.toString('base64') });
  }
  return out;
}

/* ---------- the customer's rating ---------- */

const RateSchema = {
  asks: z.array(z.object({
    ask: z.string().describe('one thing the customer asked for or chose, in plain words'),
    from: z.enum(['must-have', 'answer', 'implied']),
    status: z.enum(['delivered', 'partial', 'missing']),
    evidence: z.string().describe('where it is (or is not) on the delivered site: a page, a section, a screenshot'),
    score: z.number().min(0).max(10),
  })),
  look: z.object({
    asked: z.string().describe('the look the customer asked for, or "left to Studio"'),
    followed: z.number().min(0).max(10).describe('how closely the site looks like what they asked for (left to Studio: how well it suits the business)'),
    ignored: z.array(z.string()).describe('what they asked about the look that the site does not do'),
  }),
  madeForMe: z.number().min(0).max(10).describe('would this customer believe the site was designed for their business, not a template with their words in it'),
  traits: z.array(z.string()).describe('the visible layout and style traits of the site, short: "full-width photo hero with centred heading", "three-column card grid", "dark footer with four columns", "serif headings"'),
  overall: z.number().min(0).max(10),
  strengths: z.array(z.string()),
  problems: z.array(z.string()),
};
type Rating = { asks: { ask: string; from: string; status: string; evidence: string; score: number }[]; look: { asked: string; followed: number; ignored: string[] }; madeForMe: number; traits: string[]; overall: number; strengths: string[]; problems: string[] };

async function rate(c: SiteCase, evidence: string, shots: string[]): Promise<Rating | null> {
  let got: Rating | null = null;
  const rateTool = tool('rate', 'Record your rating of this website (call once).', RateSchema, async (r) => { got = r as Rating; return reply('ok — recorded; stop here.'); });
  const images = [];
  // the home page whole (up to 6 screens), every other page's first 2 screens, the phone's first screen
  for (const f of shots) images.push(...(await forModel(f, /home-desktop/.test(f) ? 6 : f.endsWith('-phone.png') ? 1 : 2)));
  const agent: Agent = {
    name: 'rater',
    model: model('PLAN'),
    system: `You are the customer who ordered this website from an AI website builder (Studio), and a strict, fair judge of it. Persona: ${c.persona}. You compare what you asked for (your first message, your must-haves and every answer you gave in the interview) with the site delivered, using the screenshots and the plan of its pages. List every distinct thing you asked for or chose (plus what any professional would assume a site like this needs, marked "implied"), say for each whether it was delivered, partly delivered or missing, with concrete evidence from the screenshots or the page plan, and score it 0–10. A thing that is only described in words but not actually there (a "book online" button that goes to a plain contact form, a map that is only an address) is partial. Then judge the look against what you asked for, whether you'd believe it was made for you, and list the site's visible layout and style traits. Be specific and honest: missing is missing. Then call the rate tool once.`,
    tools: [def(rateTool)],
    maxTurns: 6,
    endAfter: (name) => name === 'rate',
    images,
  };
  for (let attempt = 0; attempt < 3 && !got; attempt++) {
    try {
      await run(agent, `${evidence}\n\nRate this website now with the rate tool.`, `rate-site-${c.id}-${attempt}`);
    } catch (e) {
      log(`  ${c.id}: rater failed — ${(e as Error).message.slice(0, 160)}`);
      await networkBack();
      agent.session = undefined;
    }
  }
  return got;
}

const short = (v: unknown, n = 4000) => { const s = typeof v === 'string' ? v : JSON.stringify(v); return s.length > n ? `${s.slice(0, n)}…` : s; };
const readJson = (f: string) => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null);

/* ---------- one website ---------- */

async function one(c: SiteCase) {
  for (let i = 0; freeGb() < 15; i++) {
    if (i % 12 === 0) log(`  only ${freeGb().toFixed(1)} GB free — waiting before ${c.id}`);
    await sleep(10_000);
  }
  const file = path.join(OUT, `${c.id}.json`);
  // --rerate: a site built before is photographed, measured and rated again (nothing is built)
  const again = RERATE && existsSync(file) && JSON.parse(readFileSync(file, 'utf8')).build?.status === 'PASSED';
  if (existsSync(file) && !again) { log(`${c.id}: done before — skipped`); return JSON.parse(readFileSync(file, 'utf8')); }
  const t0 = Date.now();
  const result: Record<string, any> = again ? JSON.parse(readFileSync(file, 'utf8')) : { id: c.id, prompt: c.prompt, design: c.design ?? '', asks: c.asks, persona: c.persona };
  const save = () => writeFileSync(file, `${JSON.stringify(result, null, 2)}\n`);
  try {
    const p = again ? { slug: result.slug as string } : await api('/studio/projects', { method: 'POST', body: { line: c.prompt, kind: 'SITE' } });
    if (again) {
      log(`${c.id}: rating ${p.slug} again`);
      await api(`/studio/projects/${p.slug}`, { method: 'PATCH', body: { archived: false } }).catch(() => undefined);
    } else {
    result.slug = p.slug;
    log(`${c.id}: project ${p.slug}`);
    result.interview = await interview(c, p.slug);
    result.brief = (await api(`/studio/projects/${p.slug}/brief`)).data;
    const brief = result.brief;
    // was the customer's look caught? (their words, the flag that lets them win, what to avoid)
    result.designCaught = { direction: brief?.design?.direction ?? '', fromPerson: !!brief?.design?.fromPerson, avoid: brief?.design?.avoid ?? '', palette: brief?.design?.palette ?? null, typeface: brief?.design?.typeface ?? null, experience: brief?.experience ?? null };
    log(`${c.id}: interview done in ${result.interview.seconds}s, ${result.interview.rounds.length} round(s); look from the person: ${result.designCaught.fromPerson}`);
    save();

    if (THINK === 'prepared') {
      const t = Date.now();
      const looking = async () => (await api<any[]>(`/studio/projects/${p.slug}/jobs`)).some((j) => j.kind === 'LOOK' && ['QUEUED', 'RUNNING'].includes(j.status));
      // (Studio queues its work a moment after the interview says it is done: wait for it to begin, then for it to end)
      while (Date.now() - t < 20_000 && !(await looking())) await sleep(1000);
      while (Date.now() - t < 10 * 60_000 && (await looking())) await sleep(3000);
      result.thought = Math.round((Date.now() - t) / 1000);
      log(`${c.id}: read the brief for ${result.thought}s (Studio's work before Approve done)`);
    } else if (THINK && Number(THINK) > 0) await sleep(Number(THINK) * 1000);
    const approved = await api(`/studio/projects/${p.slug}/brief/approve`, { method: 'POST' });
    const specId = approved.job.id as string;
    const buildId = await buildJobOf(p.slug, specId);
    const specJob = await until(specId, 'plan');
    result.plan = { status: specJob.status, seconds: specJob.seconds, error: specJob.error ?? null, costUsd: specJob.costUsd };
    log(`${c.id}: plan ${specJob.status} (${specJob.seconds}s)`);
    if (buildId) {
      const buildJob = await settle(buildId, 'build', c.id);
      const events = await eventsOf(buildJob.id);
      result.build = { status: buildJob.status, seconds: buildJob.seconds, retried: buildJob.retried ?? 0, error: buildJob.error ?? null, costUsd: buildJob.costUsd, notes: events.filter((e) => e.type === 'note').map((e) => e.text) };
      log(`${c.id}: build ${buildJob.status} (${buildJob.seconds}s)`);
    }
    }
    const iv = result.interview as Awaited<ReturnType<typeof interview>>;
    const brief = result.brief;

    // what was designed and planned
    const specDir = path.join(ROOT, 'site-specs', p.slug);
    const direction = readJson(path.join(specDir, 'direction.json'));
    const look = readJson(path.join(specDir, 'look.json'));
    const plan = readJson(path.join(specDir, 'plan.json'));
    const prepared = (await api(`/studio/projects/${p.slug}/brief`).catch(() => null))?.data?.prepared ?? brief?.prepared;
    result.designed = {
      family: direction?.family ?? null,
      library: prepared?.library ?? null,
      fingerprint: direction?.fingerprint ?? null,
      fonts: look?.type ?? null,
      palette: look?.palette?.light ?? null,
      radius: look?.shape?.radius ?? null,
      motion: look?.motion?.signature ?? null,
      summary: look?.summary ?? null,
    };
    const pages = ((plan?.pages ?? []) as any[]).map((pg) => ({ key: pg.key as string, path: pg.path as string, title: pg.title as string, sections: (pg.sections ?? []).map((s: any) => `${s.id} (${s.kind}${s.block ? `, ready-made block` : ''}): ${s.heading || ''} — ${s.intent ?? ''}`.slice(0, 220)) }));
    result.pages = pages;
    save();

    // the site as a visitor sees it
    let shots: string[] = [];
    if (result.build?.status === 'PASSED') {
      await api(`/studio/projects/${p.slug}/preview/wake`, { method: 'POST' }).catch(() => undefined);
      const proj = await api(`/studio/projects/${p.slug}`);
      const base = proj.preview?.webUrl as string | undefined;
      if (base && (await waitUp(base))) shots = await photograph(c, base, pages);
      else log(`  ${c.id}: preview did not come up`);
    }
    result.shots = shots.map((f) => path.relative(OUT, f));

    // the customer's rating: home page (full), up to four more pages, the home page on a phone
    const home = shots.find((f) => /home-desktop\.png$/.test(f)) ?? shots[0];
    const pick = [home, ...shots.filter((f) => f !== home && f.endsWith('-desktop.png')).slice(0, 8), ...shots.filter((f) => f.endsWith('home-phone.png'))].filter(Boolean) as string[];
    const evidence = [
      `# My request\n${c.prompt}`,
      `# My must-haves\n${c.asks.map((a) => `- ${a}`).join('\n')}`,
      `# The look I asked for\n${c.design || '(none — I left the design to Studio)'}`,
      `# The interview\n${iv.rounds.map((r, i) => `Round ${i + 1} — Studio's read-back: ${r.recap}\n${r.questions.map((q) => { const a = r.answers.find((x) => x.id === q.id); return `- ${q.question}${q.suggestions.length ? ` (options: ${q.suggestions.map((o) => o.label).join(' | ')})` : ''}\n  my answer: ${[...(a?.selected ?? []), ...(a?.other ? [`"${a.other}"`] : [])].join('; ') || '(blank — Studio decides)'}`; }).join('\n')}${r.note ? `\n- my extra note: "${r.note}"` : ''}`).join('\n\n') || '(no questions were asked)'}\nStudio's summary: ${iv.done?.summary ?? '?'}\nDecided for me: ${(iv.done?.decided ?? []).join(' · ')}`,
      `# What Studio understood about the look\n${short(result.designCaught, 1500)}`,
      `# The pages built (each with its sections)\n${pages.map((pg) => `## ${pg.title} (${pg.path})\n${pg.sections.map((s: string) => `- ${s}`).join('\n')}`).join('\n')}`,
      `# Build\nPlan: ${result.plan?.status} · Build: ${result.build?.status ?? 'not run'}${result.build?.error ? ` (${result.build.error})` : ''}\nNotes: ${short(result.build?.notes ?? [], 1500)}`,
      pick.length ? `# Screenshots attached, in order: ${pick.map((f) => path.basename(f)).join(', ')} (the home page whole, in screens of 1600 px; other pages: their first one or two screens only, so what is lower on them is known from the page plan above)` : '# No screenshots (the site did not build or could not be opened)',
    ].join('\n\n');
    result.rating = await rate(c, evidence, pick);
    if (!again) result.minutes = Math.round((Date.now() - t0) / 6000) / 10;
    result.usd = (await api(`/studio/projects/${p.slug}/usage`).catch(() => null))?.total?.costUsd ?? null;
    save();
    log(`${c.id}: rated ${result.rating?.overall ?? '?'} /10, look followed ${result.rating?.look?.followed ?? '?'} /10, in ${result.minutes} min, $${result.usd ?? '?'}`);
    // the preview stops; the project is archived (its plan and site stay on disk for sameness.ts)
    await api(`/studio/admin/containers/${p.slug}/stop`, { method: 'POST' }).catch(() => undefined);
    await api(`/studio/projects/${p.slug}`, { method: 'PATCH', body: { archived: true } }).catch(() => undefined);
  } catch (e) {
    result.error = (e as Error).message;
    result.minutes = Math.round((Date.now() - t0) / 6000) / 10;
    save();
    log(`${c.id}: FAILED — ${result.error}`);
  }
  return result;
}

/* ---------- the report ---------- */

function report(results: any[]) {
  const by = new Map(results.map((r) => [r.id, r]));
  const rows = CASES.filter((c) => by.has(c.id)).map((c) => by.get(c.id));
  const n = (v: unknown) => (typeof v === 'number' ? v.toFixed(1) : '–');
  const lines = [
    `# Studio websites as customers — ${rows.length} sites`,
    '',
    '| # | Site | Look asked | Look caught | Design | Build | Asked → delivered | Look followed | Made for me | Overall | Minutes | Cost |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|',
    ...rows.map((r, i) => {
      const asks = r.rating?.asks ?? [];
      const got = asks.filter((a: any) => a.status === 'delivered').length;
      const part = asks.filter((a: any) => a.status === 'partial').length;
      const design = r.designed?.library ? `reused ${r.designed.library.name} (${r.designed.library.score}/10)` : r.designed?.family ?? '–';
      return `| ${i + 1} | ${r.id} (${r.slug ?? '–'}) | ${r.design ? r.design.slice(0, 40) : '(Studio)'} | ${r.designCaught?.fromPerson ? 'yes' : 'no'} | ${design} | ${r.build?.status ?? '–'} | ${got}/${asks.length} full, ${part} partial | ${n(r.rating?.look?.followed)} | ${n(r.rating?.madeForMe)} | **${n(r.rating?.overall)}** | ${r.minutes ?? '–'} | ${r.usd != null ? `$${Number(r.usd).toFixed(2)}` : '–'} |`;
    }),
    '',
    ...rows.flatMap((r) => [
      `## ${r.id} — ${n(r.rating?.overall)}/10`,
      `> ${String(r.prompt).replace(/\n/g, '\n> ')}`,
      r.error ? `**Stopped:** ${r.error}` : '',
      `**Look asked:** ${r.design || '(left to Studio)'} · **caught in the Brief:** ${r.designCaught?.direction || '–'} (fromPerson ${r.designCaught?.fromPerson ?? '–'})`,
      `**Designed:** ${r.designed?.summary ?? '–'} · fonts ${r.designed?.fonts ? `${r.designed.fonts.heading} + ${r.designed.fonts.body}` : '–'}`,
      '',
      '| Asked | From | Delivered | Score | Evidence |',
      '|---|---|---|---|---|',
      ...(r.rating?.asks ?? []).map((a: any) => `| ${a.ask} | ${a.from} | ${a.status} | ${a.score} | ${String(a.evidence).replace(/\|/g, '/').slice(0, 220)} |`),
      '',
      r.rating ? `**Look ${r.rating.look.followed}/10** — ignored: ${r.rating.look.ignored.join(' · ') || 'nothing'}\n\n**Traits:** ${r.rating.traits.join(' · ')}` : '',
      r.rating?.strengths?.length ? `**Strengths:** ${r.rating.strengths.join(' · ')}` : '',
      r.rating?.problems?.length ? `**Problems:** ${r.rating.problems.join(' · ')}` : '',
      '',
    ].filter((x) => x !== '')),
  ];
  writeFileSync(path.join(OUT, 'report.md'), `${lines.join('\n')}\n`);
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  await signIn();
  const settings = await api('/studio/admin/settings');
  const was = settings.concurrency ?? 1;
  if (was < JOBS) await api('/studio/admin/settings', { method: 'PATCH', body: { concurrency: Math.min(4, JOBS) } });
  log(`Studio concurrency ${was} → ${Math.min(4, Math.max(was, JOBS))}; ${JOBS} sites at a time; out: ${OUT}`);
  const cases = CASES.filter((c) => !ONLY || ONLY.includes(c.id));
  // results already on disk (an earlier run of this campaign) count in the report
  const results: any[] = readdirSync(OUT).filter((f) => f.endsWith('.json') && CASES.some((c) => `${c.id}.json` === f) && !cases.some((c) => `${c.id}.json` === f)).map((f) => JSON.parse(readFileSync(path.join(OUT, f), 'utf8')));
  let next = 0;
  try {
    await Promise.all(Array.from({ length: Math.min(JOBS, cases.length) }, async () => {
      while (next < cases.length) {
        const c = cases[next++];
        results.push(await one(c));
        report(results);
      }
    }));
  } finally {
    if (was < JOBS) await api('/studio/admin/settings', { method: 'PATCH', body: { concurrency: was } }).catch(() => undefined);
  }
  report(results);
  const scored = results.filter((r) => typeof r.rating?.overall === 'number');
  log(`done: ${results.length} sites, ${scored.length} rated, average ${(scored.reduce((s, r) => s + r.rating.overall, 0) / Math.max(1, scored.length)).toFixed(1)}/10 — ${path.join(OUT, 'report.md')}`);
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
