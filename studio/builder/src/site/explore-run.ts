/**
 * Reading an existing website (an EXPLORE job for a SITE project): visit its pages in real Chrome through the guard,
 * gather its logo and pictures, then have agents write the brief. It writes only inside --dir: the worker saves the
 * result after a clean exit, so a run that stops leaves the project as it was.
 *
 *   bun studio/builder/src/site/explore-run.ts --job <id> --slug <slug> --dir <jobDir> --url <url> --request <file>
 *        --depth quick|standard|thorough [--max-cost 8] [--allow 127.0.0.1:port,…]
 *
 * cwd: the repo root. stdout: NDJSON JobEvents. Exit 0: result.json holds the brief. 2: it stopped for a reason, in
 * result.json. 1: a crash.
 */
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { emptySiteBrief, siteFormSchema, type ExploreResult, type SiteBrief, type SiteForm } from 'studio-shared';
import { costStopped, setMaxCost } from '../agent.ts';
import { authProblem } from '../auth.ts';
import { emit, log } from '../events.ts';
import { arg, need } from './common.ts';
import { labelImages, readLook, readRequest, readSite } from './explore/agents.ts';
import { STOP_WORDS, StopRun, blockedHost, choosePages, launchCrawl, openTab, readPage, readRobots, readSitemap, saveCard, saveSlices, wall } from './explore/crawl.ts';
import type { PageData, RawForm } from './explore/extract.ts';
import { startGuard } from './explore/guard.ts';
import { Pictures, rankImages, sniff } from './explore/images.ts';

const DEPTH = {
  quick: { pages: 5, minutes: 2, images: 12, cost: 1.5 },
  standard: { pages: 12, minutes: 5, images: 24, cost: 3 },
  thorough: { pages: 25, minutes: 10, images: 40, cost: 6 },
} as const;

const fieldType = (t: string): SiteForm['fields'][number]['type'] => (t === 'email' ? 'email' : t === 'tel' ? 'phone' : t === 'textarea' ? 'longText' : t === 'select' ? 'select' : t === 'date' ? 'date' : t === 'number' ? 'number' : t === 'checkbox' ? 'checkbox' : 'text');
const keyOf = (s: string, n: number) => { const w = s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean); const k = w.map((x, i) => (i ? x[0].toUpperCase() + x.slice(1) : x)).join('').slice(0, 30); return /^[a-z]/.test(k) ? k : `field${n}`; };
const title = (s: string) => s.replace(/^./, (c) => c.toUpperCase());
const fontName = (k: string) => k.split('-').map(title).join(' ');

type Read = { id: string; url: string; path: string; title: string; shot: string; slices: string[]; data: PageData };

async function main() {
  const job = need('job'), slug = need('slug'), dir = need('dir'), start = need('url');
  const request = readFileSync(need('request'), 'utf8').trim();
  const depth = DEPTH[(arg('depth') ?? 'standard') as keyof typeof DEPTH] ?? DEPTH.standard;
  setMaxCost(Math.min(Number(arg('max-cost') ?? depth.cost), depth.cost));
  const problem = authProblem();
  if (problem) { emit({ type: 'error', message: problem, phase: 'visit' }); process.exit(1); }
  for (const sig of ['SIGTERM', 'SIGINT'] as const) process.on(sig, () => process.exit(143));
  mkdirSync(path.join(dir, 'shots'), { recursive: true });
  const shotPath = (file: string) => `/studio/jobs/${job}/shots/${file}`;
  const stopAt = Date.now() + depth.minutes * 60_000 * 0.6;
  const skipped: string[] = [];

  const guard = await startGuard({ allow: (arg('allow') ?? '').split(',').filter(Boolean), blockedHost, log: (l) => log(`guard ${l}`) });
  const { browser, ctx, phone } = await launchCrawl(guard, job);
  const pictures = new Pictures(browser, guard, dir);

  /* ---------- the home page first: it decides whether there's anything to read ---------- */

  emit({ type: 'phase', phase: 'visit', label: 'Visiting the site' });
  const startPath = new URL(start).pathname.replace(/\/+$/, '') || '/';
  emit({ type: 'site.visit', url: start, path: startPath, state: 'visiting' });
  const tab = await openTab(ctx);
  const stopped = (reason: 'unreachable' | 'blocked' | 'login' | 'empty', note: string): never => {
    emit({ type: 'site.visit', url: start, path: startPath, title: 'Home', state: 'failed', note });
    throw new StopRun(reason, STOP_WORDS[reason]);
  };
  const home = await readPage(tab, start).catch((e: Error) => {
    log(`home: ${e.message}`);
    return stopped('unreachable', 'No answer');
  });
  const refused = guard.refusalFor(new URL(start).hostname);
  if (!home.response && refused && refused.verdict === 'refuse') stopped('unreachable', 'It isn’t a public address');
  const barrier = wall(home);
  if (barrier) stopped(barrier, barrier === 'blocked' ? `It answered ${home.response?.status() ?? ''} with a bot check`.replace('  ', ' ') : barrier === 'login' ? 'It asks visitors to sign in' : 'Almost nothing on it');
  const origin = new URL(home.finalUrl).origin;
  const homeUrl = new URL(home.finalUrl);
  const read: Read[] = [];
  const contactSeen = new Set<string>();
  const formsSeen = new Set<string>();
  const rawForms: RawForm[] = [];
  const noteFound = (d: PageData, p: string) => {
    for (const [list, label] of [[d.emails, 'Email'], [d.phones, 'Phone']] as const) for (const v of list) {
      if (contactSeen.has(v)) continue;
      const n = [...contactSeen].filter((x) => (label === 'Email') === x.includes('@')).length;
      contactSeen.add(v);
      emit({ type: 'site.found', kind: 'contact', label: n ? `${label} ${n + 1}` : label, value: v });
    }
    for (const f of d.forms) {
      if (f.sensitive) { skipped.push(`A sign-in or payment form on ${p}: these never come across`); continue; }
      const sig = f.fields.map((x) => x.name || x.label).join('|');
      if (formsSeen.has(sig)) continue;
      formsSeen.add(sig);
      rawForms.push(f);
      emit({ type: 'site.found', kind: 'form', label: f.heading || 'Contact form', value: `${f.fields.length} field${f.fields.length === 1 ? '' : 's'}` });
    }
  };
  const finishPage = async (page: typeof tab, d: PageData, url: string, p: string, n: number, slices: number) => {
    const id = `p${String(n + 1).padStart(2, '0')}`;
    const shot = await saveCard(page, dir, id);
    const files = await saveSlices(page, dir, id, slices, 1280);
    const title_ = p === '/' ? 'Home' : (d.title.split(/\s[|–—-]\s/)[0] || p).slice(0, 80);
    read.push({ id, url, path: p, title: title_, shot: shotPath(shot), slices: files, data: d });
    emit({ type: 'site.visit', url, path: p, title: title_, state: 'read', shot: shotPath(shot) });
    noteFound(d, p);
  };
  await finishPage(tab, home.data, home.finalUrl, startPath, 0, 4);

  // the first things to land: its colours and type, then its logo
  for (const c of home.data.colours) emit({ type: 'site.found', kind: 'colour', label: c.label, value: c.value });
  const rawFont = home.data.fonts;
  if (rawFont.heading) emit({ type: 'site.found', kind: 'font', label: 'Headings', value: rawFont.heading });
  if (rawFont.body && rawFont.body !== rawFont.heading) emit({ type: 'site.found', kind: 'font', label: 'Text', value: rawFont.body });

  const seen = new Set<string>();
  const images: { id: string; file: string; kind: 'logo' | 'photo'; label: string; alt: string; thumb: string }[] = [];
  const logoInfo = home.data.logo;
  let logoSrc: string | null = null;
  if (logoInfo?.src) {
    logoSrc = logoInfo.src;
    const kept = await pictures.keep(logoInfo.src, 'logo', seen);
    if (kept) images.push({ id: kept.id, file: kept.file, kind: 'logo', label: 'The logo', alt: `${home.data.siteName || home.data.title} logo`.slice(0, 200), thumb: kept.thumb });
  } else if (logoInfo?.inline) {
    // drawn in the page: a picture of it, enlarged so it stays sharp. Its markup never leaves the page.
    const el = tab.locator('[data-studio-logo]').first();
    const bytes = await (async () => {
      await el.evaluate((e) => { (e as HTMLElement).style.setProperty('zoom', '4'); });
      return el.screenshot({ type: 'png', omitBackground: true, timeout: 8000 });
    })().catch(() => null);
    if (bytes && sniff(bytes)) {
      const kept = await pictures.keepBytes(bytes, 'image/png', createHash('sha256').update(bytes).digest('hex'), 'logo');
      if (kept) images.push({ id: kept.id, file: kept.file, kind: 'logo', label: 'The logo', alt: `${home.data.siteName || home.data.title} logo`.slice(0, 200), thumb: kept.thumb });
    }
  }
  const logoKept = images.find((i) => i.kind === 'logo');
  if (logoKept) emit({ type: 'site.found', kind: 'logo', label: 'The logo in its header', thumb: shotPath(logoKept.thumb) });

  // how it looks on a phone, for the design eye
  const phoneSlices: string[] = [];
  try {
    const phoneTab = await openTab(phone);
    await readPage(phoneTab, home.finalUrl);
    phoneSlices.push(...await saveSlices(phoneTab, dir, 'p01', 1, 390, 'm'));
    await phoneTab.close();
  } catch (e) {
    log(`phone: ${(e as Error).message}`);
  }

  /* ---------- the other pages ---------- */

  const robots = await readRobots(guard, origin);
  const sitemap = await readSitemap(guard, origin, robots);
  const plan = choosePages(home.data, homeUrl, sitemap, robots, depth.pages);
  const queue = [...plan.pages];
  let n = 1;
  const worker = async () => {
    const page = await openTab(ctx);
    for (;;) {
      const next = queue.shift();
      if (!next) break;
      if (Date.now() > stopAt) { skipped.push(`${next.path}: there wasn't time to read it at this depth`); continue; }
      const order = n++;
      emit({ type: 'site.visit', url: next.url, path: next.path, state: 'visiting' });
      try {
        const v = await readPage(page, next.url);
        const w = wall(v);
        if (w) { emit({ type: 'site.visit', url: next.url, path: next.path, state: 'skipped', note: w === 'login' ? 'It asks visitors to sign in' : w === 'blocked' ? 'It blocks automated visits' : 'Almost nothing on it' }); skipped.push(`${next.path}: ${w === 'login' ? 'it asks visitors to sign in' : w === 'blocked' ? 'it blocks automated visits' : 'almost nothing on it'}`); continue; }
        await finishPage(page, v.data, next.url, next.path, order, 2);
      } catch (e) {
        log(`${next.path}: ${(e as Error).message}`);
        emit({ type: 'site.visit', url: next.url, path: next.path, state: 'failed', note: 'It didn’t load' });
        skipped.push(`${next.path}: it didn't load`);
      }
    }
    await page.close().catch(() => undefined);
  };
  await Promise.all([worker(), worker()]);
  read.sort((a, b) => a.id.localeCompare(b.id));
  for (const s of plan.skipped.slice(0, 20)) {
    emit({ type: 'site.visit', url: s.url, path: s.path, title: title(s.path.replace(/^\//, '').replace(/[-_]/g, ' ')), state: 'skipped', note: s.note });
    skipped.push(`${s.path}: ${s.note.toLowerCase()}`);
  }

  /* ---------- pictures ---------- */

  emit({ type: 'phase', phase: 'collect', label: 'Collecting the logo and images' });
  const idOfSrc = new Map<string, string>();
  const ranked = rankImages(read.map((r) => r.data), depth.images, logoSrc);
  const dropped = Math.max(0, new Set(read.flatMap((r) => r.data.images.filter((i) => i.area >= 4_000).map((i) => i.src))).size - ranked.length);
  for (const img of ranked) {
    if (Date.now() > stopAt + 30_000) { skipped.push('Some pictures: there wasn’t time to collect them all at this depth'); break; }
    const kept = await pictures.keep(img.src, 'photo', seen);
    if (!kept) continue;
    idOfSrc.set(img.src, kept.id);
    const label = (img.alt || img.near || 'A picture from the site').slice(0, 120);
    images.push({ id: kept.id, file: kept.file, kind: 'photo', label, alt: img.alt.slice(0, 300), thumb: kept.thumb });
    emit({ type: 'site.found', kind: 'image', label, thumb: shotPath(kept.thumb) });
  }
  if (dropped) skipped.push(`${dropped} smaller or repeated picture${dropped === 1 ? '' : 's'}: this depth keeps the best ${depth.images}`);
  await browser.close().catch(() => undefined);
  // nothing after this goes through the guard: the agents only read what's already been collected
  await guard.close().catch(() => undefined);

  /* ---------- the words and the look ---------- */

  emit({ type: 'phase', phase: 'read', label: 'Reading what it says' });
  const draft: SiteBrief = emptySiteBrief();
  const lang = home.data.lang;
  draft.site.slug = slug;
  draft.site.name = (home.data.siteName || home.data.title.split(/\s[|–—-]\s/)[0] || new URL(start).hostname).slice(0, 120);
  if (/^[a-z]{2}(-[a-z]{2})?$/i.test(lang)) draft.site.locale = lang;
  draft.context.today = start;
  draft.design.fromPerson = true;
  const put = (key: keyof SiteBrief, value: unknown) => {
    (draft as unknown as Record<string, unknown>)[key] = value;
    emit({ type: 'site.brief', path: key, value });
  };

  const routeOf = (p: string) => (p === startPath ? '/' : p.replace(/\.html?$/i, '').replace(startPath === '/' ? /^$/ : new RegExp(`^${startPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`), '').toLowerCase() || '/');
  const textOf = (r: Read) => {
    const lines: string[] = [];
    let total = 0;
    for (const s of r.data.sections) {
      const pics = s.images.map((src) => idOfSrc.get(src)).filter(Boolean).map((id) => `[picture ${id}]`);
      const block = [s.heading && !s.text.startsWith(s.heading) ? s.heading : '', s.text, ...pics].filter(Boolean).join('\n');
      if (total + block.length > 12_000) break;
      total += block.length;
      lines.push(block);
    }
    return (lines.length ? lines.join('\n\n') : r.data.text.slice(0, 12_000));
  };
  const siteText = read.map((r) => `## Page: ${r.title} (${routeOf(r.path)})\n${textOf(r).replace(/\[picture img-[0-9a-f]+\]\n?/g, '')}`).join('\n\n').slice(0, 80_000);
  const links = [...new Set(read.flatMap((r) => r.data.links.map((l) => l.href)))];
  const evidence = {
    text: read.map((r) => `${r.data.text} ${r.data.description} ${r.data.jsonLd.join(' ')}`).join(' '),
    emails: [...new Set(read.flatMap((r) => r.data.emails))],
    phones: [...new Set(read.flatMap((r) => r.data.phones))],
    links,
    request,
  };
  const paths = read.map((r) => routeOf(r.path));
  const measured = { colours: home.data.colours, fonts: home.data.fonts, buttonRadiusPx: home.data.radius, motion: [...new Set(read.flatMap((r) => r.data.motion))] };
  const slices = [
    ...read[0].slices.map((f, i) => ({ file: f, label: `${routeOf(read[0].path)}, slice ${i + 1}` })),
    ...phoneSlices.map((f) => ({ file: f, label: `${routeOf(read[0].path)} on a phone` })),
    ...read.slice(1).flatMap((r) => r.slices.slice(0, 1).map((f) => ({ file: f, label: `${routeOf(r.path)}, first slice` }))),
  ].slice(0, 14);

  const reading = await readRequest(request);
  const { changes } = reading;
  const fresh = reading.design === 'new';
  // a new design takes nothing from how the old site looks: no colours or type in the brief, and no design eye
  if (fresh) {
    put('design', { direction: reading.lookWords || 'Studio designs an original look', palette: { canvas: '', ink: '', accent: '' }, typeface: { heading: '', body: '' }, corners: 'rounded', darkMode: false, imagery: 'photography', fromPerson: !!reading.lookWords });
    put('motion', { level: reading.motion, ideas: [] });
  }
  const runTag = randomBytes(4).toString('hex');
  const onFonts = (h: string, b: string) => {
    if (rawFont.heading) emit({ type: 'site.found', kind: 'font', label: 'Headings', value: `${fontName(h)}, the closest to its ${rawFont.heading}` });
    if (rawFont.body && rawFont.body !== rawFont.heading) emit({ type: 'site.found', kind: 'font', label: 'Text', value: `${fontName(b)}, the closest to its ${rawFont.body}` });
  };
  const photos = images.filter((i) => i.kind === 'photo');
  const [labels, , eye] = await Promise.all([
    labelImages(dir, photos.map((p) => ({ id: p.id, thumb: p.thumb }))),
    readSite(put, draft, evidence, siteText, runTag),
    fresh ? null : readLook(put, draft, slices, dir, measured, paths, request, onFonts),
  ]);
  for (const i of images) { const l = labels.get(i.id); if (l) { i.label = l.label || i.label; i.alt = l.alt || i.alt; } }

  /* ---------- forms: from what the page really has, and only to an address it publishes as its own ---------- */

  const host = homeUrl.hostname.replace(/^www\./, '');
  const published = evidence.emails.find((e) => { const d = e.split('@')[1] ?? ''; return d === host || host.endsWith(`.${d}`) || d.endsWith(`.${host}`); });
  const keys = new Set<string>();
  const forms = rawForms.flatMap((f) => {
    const usable = f.fields.filter((x) => x.label);
    if (!usable.length) return [];
    let key = keyOf(f.heading || 'contact', 0);
    while (keys.has(key)) key += '2';
    keys.add(key);
    const fieldKeys = new Set<string>();
    const parsed = siteFormSchema.safeParse({
      key, title: (f.heading || 'Get in touch').slice(0, 80), purpose: '', sendTo: published ?? '', success: 'Thank you. We’ll be in touch soon.',
      fields: usable.map((x, i) => { let k = keyOf(x.label || x.name, i); while (fieldKeys.has(k)) k += '2'; fieldKeys.add(k); return { key: k, label: x.label, type: fieldType(x.type), required: x.required, ...(x.options.length ? { options: x.options } : {}) }; }),
    });
    return parsed.success ? [parsed.data] : [];
  });
  // the reader only sees words: whether there's a logo is known here
  const open = draft.openQuestions.filter((q) => !/\blogo\b/i.test(q.text));
  if (forms.length && !published) open.push({ text: 'The site publishes no address of its own, so Studio doesn’t know where form messages should go.', label: '', about: '' });
  if (!logoKept) open.push({ text: 'Studio found no logo on the site. Add one if you have it; until then the name is set as a wordmark.', label: '', about: '' });
  put('contact', { ...draft.contact, forms, email: draft.contact.email || published || '' });
  put('openQuestions', open);
  if (!draft.seo.title) draft.seo = { title: home.data.title.slice(0, 120), description: home.data.description.slice(0, 300) };

  /* ---------- the result ---------- */

  const result: ExploreResult = {
    ok: true, brief: draft, design: reading.design, changes, skipped: [...new Set(skipped)],
    images: images.map(({ id, file, kind, label, alt }) => ({ id, file, kind, label: label.slice(0, 120), alt: alt.slice(0, 300) })),
    reference: {
      url: start,
      pages: read.map((r) => ({ id: r.id, url: r.url, path: routeOf(r.path), title: r.title, shot: r.shot, slices: [...r.slices, ...(r.id === 'p01' ? phoneSlices : [])], text: textOf(r), layout: eye?.layouts.get(routeOf(r.path)) ?? '' })),
      colours: home.data.colours,
      fonts: fresh ? [
        ...(rawFont.heading ? [{ label: 'Headings', value: rawFont.heading }] : []),
        ...(rawFont.body && rawFont.body !== rawFont.heading ? [{ label: 'Text', value: rawFont.body }] : []),
      ] : [
        ...(rawFont.heading ? [{ label: 'Headings', value: `${fontName(draft.design.typeface.heading)}, the closest to its ${rawFont.heading}` }] : []),
        ...(rawFont.body && rawFont.body !== rawFont.heading ? [{ label: 'Text', value: `${fontName(draft.design.typeface.body)}, the closest to its ${rawFont.body}` }] : []),
      ],
      motion: measured.motion,
      design: { character: eye?.character ?? '', hero: eye?.hero ?? '', header: eye?.header ?? '', rhythm: eye?.rhythm ?? '' },
    },
  };
  writeFileSync(path.join(dir, 'result.json'), JSON.stringify(result, null, 1));
  process.exit(0);
}

function fail(reason: 'unreachable' | 'blocked' | 'login' | 'empty' | 'cost', message: string): never {
  const dir = need('dir');
  mkdirSync(dir, { recursive: true });
  const result: ExploreResult = { ok: false, reason, message };
  writeFileSync(path.join(dir, 'result.json'), JSON.stringify(result));
  process.exit(2);
}

main().catch((e) => {
  if (e instanceof StopRun) fail(e.reason, e.message);
  if (costStopped()) fail('cost', STOP_WORDS.cost);
  log((e as Error).stack ?? String(e));
  process.exit(1);
});

