/**
 * Recorded website runs, as the events a real site job emits: the Plan (look ∥ content agents), the Build (kit,
 * header and footer, page writers, checks, a visit to every page) and a change from the Preview. Offsets are
 * seconds from the job's start; the mock replays them against the clock, so a reload picks up where it was.
 */
import type { JobEvent, PlanPage, SiteLook, SitePlan, SiteSectionState } from 'studio-shared';
import type { Scripted } from '../job-scripts';
import { photoUrl, type Explored } from './explored';

/** What a website's fixer says about a page it cannot finish (its `stuck`), for the site's owner. */
const WHY = 'it needs pictures that aren’t in your uploads yet';

/** In time order, so a replayed event's number never changes as later ones become due (stable for equal times). */
const byTime = (xs: Scripted[]) => xs.sort((a, b) => a[0] - b[0]);

const shot = (slug: string, path: string, mode: 'desktop' | 'mobile') => `/api/mock/studio/site-shot/${slug}${path === '/' ? '' : path}?mode=${mode}`;

/**
 * The Plan job: the content agent's plan grows page by page while the look agent settles the look, then a composer lays out each
 * page. A change (`edit`) or another look (`lookOnly`) starts from the plan as it was (`before`), told before the design phase as
 * the real worker does. `fail`: the checker finds the plan can't be built. `say`: a first plan's line about its own choices, sent when the
 * content agent finishes (a change or another look has none).
 */
export function planRun(plan: SitePlan, look: SiteLook, opts: { lookOnly?: boolean; edit?: string; before?: { plan: SitePlan; look: SiteLook }; fail?: boolean; say?: string; prepared?: boolean } = {}): Scripted[] {
  const agent = (id: string, label: string, model: string, state: 'working' | 'done' | 'failed', text: string): JobEvent => ({ type: 'build.agent', id, label, model, state, text });
  if (opts.prepared) return preparedPlanRun(plan, look, agent);
  const content = (state: 'working' | 'done', text: string) => agent('content', 'Pages and words', 'claude-sonnet-5-5', state, text);
  const art = (state: 'working' | 'done', text: string) => agent('look', 'Art director', 'claude-opus-5-5', state, text);
  const lay = (key: string, title: string, state: 'working' | 'done', n = 0) => agent(`compose-${key}`, `Layout: ${title}`, 'claude-opus-5-5', state, state === 'working' ? 'Composing its sections' : `${n} section${n === 1 ? '' : 's'} composed`);
  const out: Scripted[] = [[0, { type: 'phase', phase: 'plan', label: 'Reading the brief' }]];
  const first = !opts.before;
  if (opts.before) out.push([0.2, { type: 'site.plan', plan: opts.before.plan }], [0.4, { type: 'site.look', look: opts.before.look }]);
  out.push(
    [1, { type: 'note', text: opts.edit ? `Changing the plan: “${opts.edit}”` : opts.lookOnly ? 'Designing another look; the pages and their words stay' : 'Read the brief, the uploads and the recent sites to stay distinct from' }],
    [2, { type: 'phase', phase: 'design', label: 'Planning the pages and the look' }],
  );
  let end = 0;
  if (opts.lookOnly) {
    out.push([2, art('working', 'Choosing colours and type')], [6, { type: 'site.look', look }], [6, art('done', look.summary)]);
    plan.pages.forEach((p, i) => { out.push([7 + i * 0.5, lay(p.key, p.title, 'working')], [9 + i * 0.5, lay(p.key, p.title, 'done', p.sections.length)]); end = Math.max(end, 9 + i * 0.5); });
    out.push([end + 0.5, { type: 'usage', turns: 9, costUsd: 0.31 }]);
  } else if (opts.edit) {
    out.push([2, content('working', 'Reading the plan')], [5, { type: 'site.plan', plan }], [5, content('working', 'Rewrote what you asked for')], [7, content('done', 'The change is in')], [7.5, { type: 'usage', turns: 5, costUsd: 0.06 }]);
    end = 7;
  } else {
    // the one run, as the real Plan makes it: the site map's shell at once (every page, no words yet), a writer for every page working in parallel (each
    // lands its page's sections when it is done), the design settled meanwhile (a saved design reused and made this site's own), then a layout per page
    const shell: SitePlan = { ...plan, pages: plan.pages.map((p) => ({ ...p, sections: [] })) as PlanPage[] };
    const grown = (n: number): SitePlan => ({ ...plan, pages: plan.pages.map((p, j) => (j < n ? p : { ...p, sections: [] })) as PlanPage[] });
    const words = (key: string, title: string, state: 'working' | 'done', text: string) => agent(`words-${key}`, `Words: ${title}`, 'claude-sonnet-5-5', state, text);
    out.push([0.8, { type: 'site.plan', plan: shell }], [1.5, art('working', 'Choosing colours and type')], [1.5, content('working', 'Writing the sitemap')]);
    const lookAt = 3;
    out.push([lookAt - 0.4, { type: 'note', text: `Reusing the “${look.summary.split(/[.:—,]/)[0].trim().slice(0, 40) || 'Studio'}” design from the library (8/10): it suits ${plan.pages.length} pages and this tone` }]);
    plan.pages.forEach((p, i) => {
      const done = lookAt + 0.8 + i * 1.1;
      out.push([1.6, words(p.key, p.title, 'working', 'Writing its words')], [done, { type: 'site.plan', plan: grown(i + 1) }], [done, words(p.key, p.title, 'done', `${p.sections.length} section${p.sections.length === 1 ? '' : 's'} written`)]);
    });
    const t = lookAt + 0.8 + (plan.pages.length - 1) * 1.1;
    out.push([lookAt, { type: 'site.look', look }], [lookAt, art('done', look.summary)]);
    plan.pages.forEach((p, i) => {
      const from = lookAt + 0.8 + i * 1.1 + 0.4;
      out.push([from, lay(p.key, p.title, 'working')], [from + 2.5, lay(p.key, p.title, 'done', p.sections.length)]);
      end = Math.max(end, from + 2.5);
    });
    out.push([t + 0.5, content('done', `${plan.pages.length} pages, ${plan.pages.reduce((n, p) => n + p.sections.length, 0)} sections`)], [t + 0.5, { type: 'usage', turns: 14, costUsd: first ? 0.94 : 0.31 }]);
    if (opts.say && first) out.push([t + 0.5, { type: 'plan.say', text: opts.say }]);
    end = Math.max(end, t + 1);
  }
  const c = end + 1;
  out.push([c, { type: 'phase', phase: 'check', label: 'Checking' }]);
  if (opts.fail) {
    out.push(
      [c + 1, { type: 'spec.check', ok: false, errors: 2, warnings: 1, round: 1 }],
      [c + 1, { type: 'error', message: `The plan has 2 problems: the home page must come first; the link “Contact” goes to a page that isn’t in the plan (contact)`, phase: 'check' }],
      [c + 2, { type: 'done', ok: false, summary: 'The plan didn’t pass its checks.', gaps: [] }],
    );
    return byTime(out);
  }
  out.push(
    [c + 1, { type: 'spec.check', ok: true, errors: 0, warnings: 1, round: 1 }],
    [c + 2, { type: 'phase', phase: 'done', label: 'Done' }],
    [c + 2, { type: 'done', ok: true, summary: `${plan.pages.length} pages, ${plan.forms.length} form${plan.forms.length === 1 ? '' : 's'} and a look, ready for you to review.`, gaps: [] }],
  );
  return byTime(out);
}

/**
 * The Plan of a one run whose site map was made before Approve (the API's prep job: the design, every page's words and its layout): it says the design
 * and the whole plan at once, each page's words and layout done ("Planned before you approved"), and hands every page to the Build in its first second.
 */
function preparedPlanRun(plan: SitePlan, look: SiteLook, agent: (id: string, label: string, model: string, state: 'working' | 'done' | 'failed', text: string) => JobEvent): Scripted[] {
  const out: Scripted[] = [
    [0, { type: 'phase', phase: 'plan', label: 'Reading the brief' }],
    [0.3, { type: 'site.look', look }],
    [0.3, agent('look', 'Design tailor', 'claude-sonnet-5-5', 'done', `Made before you approved: ${look.summary}`)],
    [0.3, { type: 'note', text: `The design: “${look.summary.split(/[.:—,]/)[0].trim().slice(0, 40) || 'Studio'}” from the library, made this organisation's own before you approved` }],
    [0.4, { type: 'site.plan', plan }],
    [0.5, { type: 'note', text: `${plan.pages.length} of ${plan.pages.length} pages were planned before you approved` }],
  ];
  for (const p of plan.pages) {
    out.push([0.5, agent(`words-${p.key}`, `Words: ${p.title}`, 'claude-sonnet-5-5', 'done', 'Planned before you approved')]);
    out.push([0.5, agent(`compose-${p.key}`, `Layout: ${p.title}`, 'claude-sonnet-5-5', 'done', 'Planned before you approved')]);
  }
  out.push(
    [1, { type: 'spec.check', ok: true, errors: 0, warnings: 0, round: 1 }],
    [1.2, { type: 'phase', phase: 'done', label: 'Done' }],
    [1.2, { type: 'done', ok: true, summary: `${plan.pages.length} pages, ${plan.forms.length} form${plan.forms.length === 1 ? '' : 's'} and a look, planned before you approved.`, gaps: [] }],
  );
  return byTime(out);
}

/** How the mock's section writers share the work (the real Build's `Pool`): at most `writers` at once, the lead page (the first with work left) up to `lead`, any other `perPage`. */
export type WriterPool = { writers?: number; perPage?: number; lead?: number };

/**
 * The pages of a one run written as the real Build writes them: a writer per section (not per page), at most `writers` at once, the lead page first up to
 * `lead` writers and every other page up to `perPage` (a slot that would sit idle takes the page with the fewest at work). Each writer's lane names the page
 * it is on (`page`), as the real Pool's does; the second page is fixed once after its sections are in, by a fixer standing on it. Returns the events and when
 * the last page was ready (s from `t0`).
 */
function poolPages(slug: string, pages: PlanPage[], t0: number, o: Required<WriterPool>, busyUntil: Record<number, number> = {}): { out: Scripted[]; last: number } {
  const out: Scripted[] = [];
  const lane = (n: number, state: 'waiting' | 'working' | 'done', text: string, page?: string): JobEvent => ({ type: 'build.agent', id: `w${n}`, label: `Writer ${n}`, model: 'claude-sonnet-5-5', state, text, ...(page ? { page } : {}) });
  const section = (page: string, id: string, title: string, state: SiteSectionState, error?: string): JobEvent => ({ type: 'site.section', page, id, title, state, ...(error ? { error } : {}) });
  type Job = { page: PlanPage; s: PlanPage['sections'][number]; pi: number; si: number };
  const queue: Job[] = pages.flatMap((page, pi) => page.sections.map((s, si) => ({ page, s, pi, si })));
  // the first writer alone a moment (its prompt cached for the rest), the others a little apart; a slot still busy elsewhere (the header) from when it is free
  const free = Array.from({ length: o.writers }, (_, i) => Math.max(t0 + (i === 0 ? 0 : 1.2 + i * 0.15), busyUntil[i + 1] ?? 0));
  const busy: { page: string; until: number }[] = [];
  const doneAt = new Map<string, number>(), startAt = new Map<string, number>();
  const left = new Map(pages.map((p) => [p.path, p.sections.length]));
  while (queue.length) {
    const n = free.indexOf(Math.min(...free)), t = free[n];
    const inFlight = (path: string) => busy.filter((b) => b.page === path && b.until > t).length;
    const lead = queue[0].page.path;
    const cap = (path: string) => (path === lead ? o.lead : o.perPage);
    let i = queue.findIndex((j) => inFlight(j.page.path) < cap(j.page.path));
    if (i === -1) {   // every page at its cap: the page with the fewest at work
      const fewest = [...new Set(queue.map((j) => j.page.path))].sort((a, b) => inFlight(a) - inFlight(b))[0];
      i = queue.findIndex((j) => j.page.path === fewest);
    }
    const j = queue.splice(i, 1)[0];
    const title = j.s.heading.slice(0, 70) || j.s.kind;
    const d = 4 + ((j.pi * 3 + j.si * 7) % 5) * 0.7;
    if (!startAt.has(j.page.path)) { startAt.set(j.page.path, t); out.push([t, { type: 'site.page', path: j.page.path, title: j.page.title, state: 'writing', by: `Writer ${n + 1}` }]); }
    out.push([t, section(j.page.path, j.s.id, title, 'writing')], [t, lane(n + 1, 'working', `${j.page.title} · ${title}`, j.page.path)]);
    out.push([t + d * 0.7, section(j.page.path, j.s.id, title, 'checking')], [t + d, section(j.page.path, j.s.id, title, 'ready')]);
    busy.push({ page: j.page.path, until: t + d });
    free[n] = t + d + 0.2;
    // the slot rests a moment between sections when nothing is left for it
    if (!queue.length) out.push([t + d + 0.1, lane(n + 1, 'waiting', 'Waiting for the next page')]);
    const k = left.get(j.page.path)! - 1;
    left.set(j.page.path, k);
    if (k === 0) doneAt.set(j.page.path, t + d);
  }
  // a page is ready the moment its last section lands (no checks after the writers: no picture, no fixer)
  let last = t0;
  for (const p of pages) {
    const at = doneAt.get(p.path) ?? t0;
    out.push([at + 0.05, { type: 'site.page', path: p.path, title: p.title, state: 'checked' }]);
    last = Math.max(last, at + 0.05);
  }
  for (let n = 1; n <= o.writers; n++) out.push([last + 0.3, lane(n, 'done', 'Finished')]);
  return { out, last: last + 0.3 };
}

/**
 * The Build job: the kit, the header and footer, every page's sections written and checked by parallel writers, then the final
 * checks (the code, the production build, a visit to every page, every form). `fail`: the page at that index can't be written, and
 * the build stops there with what it had made. `pool`: the pages are written as the real Build writes them (a writer per section, spread over the pages:
 * `poolPages`); without it, a writer per page (the older shape, kept for the thread's tests).
 */
export function buildRun(slug: string, plan: SitePlan, port: number, opts: { fail?: number; kept?: string[]; pool?: WriterPool } = {}): Scripted[] {
  if (opts.pool && opts.fail === undefined) return pooledBuildRun(slug, plan, port, opts.pool, opts.kept ?? []);
  const all = plan.pages, kept = new Set(opts.kept ?? []);
  const pages = all.filter((p) => !kept.has(p.key));   // `kept`: pages an earlier build had written and checked, which this one only takes up again
  const writers = Math.min(8, Math.max(2, Math.ceil(pages.length * 0.75)));
  // a section writer's lane, as the real Build says it: working on "<page> · <section>" (or the header and footer), waiting between, done at the end
  const lane = (n: number, state: 'waiting' | 'working' | 'done', text: string): JobEvent => ({ type: 'build.agent', id: `w${n}`, label: `Writer ${n}`, model: 'claude-sonnet-5-5', state, text });
  const section = (page: string, id: string, title: string, state: SiteSectionState, error?: string): JobEvent => ({ type: 'site.section', page, id, title, state, ...(error ? { error } : {}) });
  const out: Scripted[] = [
    [0, { type: 'phase', phase: 'scaffold', label: 'Setting up the site' }],
    ...all.map((p): Scripted => [0, { type: 'site.page', path: p.path, title: p.title, state: 'planned' }]),
    ...pages.flatMap((p) => p.sections.map((s): Scripted => [0.1, section(p.path, s.id, s.heading.slice(0, 70) || s.kind, 'queued')])),
    [0.1, section('chrome', 'header', 'Header', 'queued')], [0.1, section('chrome', 'footer', 'Footer', 'queued')],
    ...Array.from({ length: writers }, (_, i): Scripted => [0.2, lane(i + 1, 'waiting', 'Waiting for the next page')]),
    [2, { type: 'note', text: 'Copied the kit, linked its packages, wrote the colours, fonts, forms and navigation' }],
    ...(pages[0] ? [[3, { type: 'build.lead', page: pages[0].path }] as Scripted] : []),   // the first page with something left to write
    [3, { type: 'phase', phase: 'pages', label: 'Writing the site' }],
  ];
  // what an earlier build kept is whole at once; the header and footer too, once there is an earlier build
  for (const p of all.filter((x) => kept.has(x.key))) {
    p.sections.forEach((s) => out.push([0.3, section(p.path, s.id, s.heading.slice(0, 70) || s.kind, 'ready')]));
    out.push([0.3, { type: 'site.page', path: p.path, title: p.title, state: 'checked', by: 'Writer 1' }]);
  }
  if (opts.kept) out.push([0.3, section('chrome', 'header', 'Header', 'ready')], [0.3, section('chrome', 'footer', 'Footer', 'ready')]);
  else {
    out.push(
      [3, section('chrome', 'header', 'Header', 'writing')], [3, lane(1, 'working', 'Header')], [5, section('chrome', 'header', 'Header', 'checking')], [6, section('chrome', 'header', 'Header', 'ready')],
      [6, section('chrome', 'footer', 'Footer', 'writing')], [6, lane(2, 'working', 'Footer')], [7, section('chrome', 'footer', 'Footer', 'checking')], [8, section('chrome', 'footer', 'Footer', 'ready')],
      [8, lane(2, 'waiting', 'Waiting for the next page')],
      [8, { type: 'usage', turns: 6, costUsd: 0.42 }],
    );
  }
  // the site answers soon after its first page begins (the real worker says so when its dev server is up)
  out.push([(opts.kept ? 3 : 8) + 1.5, { type: 'site.live', url: `/api/mock/studio/site-preview/${slug}` }]);
  let last = opts.kept ? 3 : 8;
  const stop = opts.fail === undefined ? pages.length : Math.min(opts.fail, pages.length - 1);
  pages.slice(0, stop + (opts.fail === undefined ? 0 : 1)).forEach((p, i) => {
    const w = (i % writers) + 1;
    const start = (opts.kept ? 3 : 8) + Math.floor(i / writers) * 9 + (i % writers);
    const by = `Writer ${w}`, n = Math.max(1, p.sections.length), step = 5 / n;
    const failing = opts.fail === i;
    out.push([start, { type: 'site.page', path: p.path, title: p.title, state: 'writing', by }]);
    p.sections.forEach((s, j) => {
      const at = start + j * step, title = s.heading.slice(0, 70) || s.kind;
      out.push([at, section(p.path, s.id, title, 'writing')], [at, lane(w, 'working', `${p.title} · ${title}`)]);
      if (failing && j === Math.min(1, n - 1)) {
        out.push([at + 1.5, section(p.path, s.id, title, 'fixing', 'It imports a component that doesn’t exist')], [at + 3, section(p.path, s.id, title, 'failed', 'It imports a component that doesn’t exist')]);
        return;
      }
      out.push([at + step * 0.6, section(p.path, s.id, title, 'checking')]);
      if (i === 1 && j === 0 && opts.fail === undefined && !opts.kept) {
        out.push([at + step * 0.8, section(p.path, s.id, title, 'fixing', 'A section uses useScroll without "use client": added it')]);
      }
      out.push([at + step, section(p.path, s.id, title, 'ready')]);
    });
    if (failing) {
      const at = start + Math.min(1, n - 1) * step + 3;
      out.push([at, { type: 'site.page', path: p.path, title: p.title, state: 'failed', by, error: `The ${p.title} page couldn’t be finished`, reason: WHY }]);
      last = Math.max(last, at);
      return;
    }
    if (i === 1 && opts.fail === undefined && !opts.kept) {
      out.push([start + 5, { type: 'site.page', path: p.path, title: p.title, state: 'fixing', by: 'Checker', error: 'A section uses useScroll without "use client" — added it' }]);
      out.push([start + 5, { type: 'build.agent', id: `fix-${p.key}`, label: 'Fixer', model: 'claude-sonnet-5-5', state: 'working', text: 'A section uses useScroll without "use client"' }]);
      out.push([start + 7, { type: 'build.agent', id: `fix-${p.key}`, label: 'Fixer', model: 'claude-sonnet-5-5', state: 'done', text: 'Fixed' }]);
      out.push([start + 7, { type: 'site.page', path: p.path, title: p.title, state: 'checked', by }]);
    } else {
      out.push([start + 6, { type: 'site.page', path: p.path, title: p.title, state: 'checked', by }]);
    }
    last = Math.max(last, start + 8);
    out.push([start + 6.5, lane(w, 'waiting', 'Waiting for the next page')]);
  });
  // (every writer is done once the pages are)
  for (let n = 1; n <= writers; n++) out.push([last + 0.5, lane(n, 'done', 'Finished')]);
  if (opts.fail !== undefined) {
    const p = pages[stop];
    out.push(
      [last + 1, { type: 'usage', turns: 19, costUsd: 1.37 }],
      [last + 1, { type: 'error', message: `${p.title}: a section imports a component that doesn’t exist, and three tries did not fix it`, phase: 'pages' }],
      [last + 2, { type: 'done', ok: false, summary: `Stopped on the ${p.title} page: ${stop} of ${pages.length} pages are made.`, gaps: [], stop: { kind: 'unresolved', resumable: true, detail: `${p.title}: a section imports a component that doesn’t exist`, page: p.path, reason: WHY } }],
    );
    return byTime(out);
  }
  const t = last;
  out.push(
    [t, { type: 'usage', turns: 31, costUsd: 2.14 }],
    [t + 1, { type: 'phase', phase: 'check', label: 'Final checks' }],
    [t + 3, { type: 'site.gate', gate: 'types', ok: false, errors: 2, detail: 'sections/work/index.tsx: Property "year" does not exist; sections/home/process.tsx: missing key in list' }],
    [t + 8, { type: 'site.gate', gate: 'types', ok: true, errors: 0 }],
    [t + 9, { type: 'note', text: 'Building for production' }],
    [t + 15, { type: 'site.gate', gate: 'bundle', ok: true, errors: 0, detail: `${all.length} pages prerendered · 148 kB first load` }],
    [t + 16, { type: 'note', text: `Site on :${port}` }],
    ...all.map((p, i): Scripted => [t + 19 + i, { type: 'site.page', path: p.path, title: p.title, state: 'visited', shot: shot(slug, p.path, 'desktop'), mobileShot: shot(slug, p.path, 'mobile') }]),
  );
  const u = t + 20 + all.length;
  out.push(
    [u, { type: 'site.gate', gate: 'pages', ok: true, errors: 0, detail: `${all.length * 2} visits on desktop and phone · no errors, nothing wider than the screen` }],
    [u + 1, { type: 'site.gate', gate: 'forms', ok: true, errors: 0, detail: `${plan.forms.length} form${plan.forms.length === 1 ? '' : 's'} sent with sample answers · all arrived in the Inbox` }],
    [u + 1, { type: 'usage', turns: 38, costUsd: 2.61 }],
    [u + 2, { type: 'phase', phase: 'done', label: 'Ready' }],
    [u + 2, { type: 'done', ok: true, summary: `${all.length} pages and ${plan.forms.length} form${plan.forms.length === 1 ? '' : 's'}, checked on desktop and phone.`, webPort: port, gaps: [] }],
  );
  return byTime(out);
}

/** A one run's Build as the real one goes now: set up in a second, the header and footer first, every section by the pool, the site answering early, and ready with its last page (no checks after). */
function pooledBuildRun(slug: string, plan: SitePlan, port: number, pool: WriterPool, keptKeys: string[]): Scripted[] {
  const all = plan.pages, kept = new Set(keptKeys);
  const pages = all.filter((p) => !kept.has(p.key));
  const o = { writers: pool.writers ?? 12, perPage: pool.perPage ?? 2, lead: pool.lead ?? 6 };
  const section = (page: string, id: string, title: string, state: SiteSectionState): JobEvent => ({ type: 'site.section', page, id, title, state });
  const lane = (n: number, state: 'waiting' | 'working' | 'done', text: string, page?: string): JobEvent => ({ type: 'build.agent', id: `w${n}`, label: `Writer ${n}`, model: 'claude-sonnet-5-5', state, text, ...(page ? { page } : {}) });
  const out: Scripted[] = [
    [0, { type: 'phase', phase: 'scaffold', label: 'Setting up the site' }],
    ...all.map((p): Scripted => [0, { type: 'site.page', path: p.path, title: p.title, state: 'planned' }]),
    ...pages.flatMap((p) => p.sections.map((s): Scripted => [0.3, section(p.path, s.id, s.heading.slice(0, 70) || s.kind, 'queued')])),
    [0.4, { type: 'note', text: 'Set up the kit, the colours, fonts, forms and navigation; each page joins as soon as it is planned' }],
    [0.4, { type: 'phase', phase: 'pages', label: 'Writing the site' }],
    ...(pages[0] ? [[0.5, { type: 'build.lead', page: pages[0].path }] as Scripted] : []),
  ];
  for (const p of all.filter((x) => kept.has(x.key))) {
    p.sections.forEach((s) => out.push([0.3, section(p.path, s.id, s.heading.slice(0, 70) || s.kind, 'ready')]));
    out.push([0.3, { type: 'site.page', path: p.path, title: p.title, state: 'checked' }]);
  }
  // the header and footer: the first two parts in the queue (writers 1 and 2, the first alone until its prompt is cached)
  out.push(
    [0.5, section('chrome', 'header', 'Header', 'writing')], [0.5, lane(1, 'working', 'Header', 'chrome')], [3.5, section('chrome', 'header', 'Header', 'checking')], [4.5, section('chrome', 'header', 'Header', 'ready')],
    [2, section('chrome', 'footer', 'Footer', 'writing')], [2, lane(2, 'working', 'Footer', 'chrome')], [4.5, section('chrome', 'footer', 'Footer', 'checking')], [5.5, section('chrome', 'footer', 'Footer', 'ready')],
  );
  // the pages start beside them (writers 3 on; 1 and 2 join once the header and footer are in)
  const { out: written, last } = poolPages(slug, pages, 2, o, { 1: 4.7, 2: 5.7 });
  out.push(...written);
  out.push([6, { type: 'site.live', url: `/api/mock/studio/site-preview/${slug}` }], [last, { type: 'usage', turns: 31, costUsd: 1.62 }]);
  // no checks after the writers (the real Build's default now): ready with its last page
  out.push(
    [last + 0.2, { type: 'phase', phase: 'done', label: 'Ready' }],
    [last + 0.2, { type: 'done', ok: true, summary: `${all.length} pages and ${plan.forms.length} form${plan.forms.length === 1 ? '' : 's'}, written and live.`, webPort: port, gaps: [] }],
  );
  return byTime(out);
}

/** What a change reads as in the thread, when the mock knows what it did (the seeded one): its name, what Studio says, its steps. */
type Made = { title: string; say: string; reply: string; read: string; edit: string; everywhere?: boolean };

/** Atelier Tejo's one change before the prototype opens: a darker footer, which every page shares. */
export const TEJO_FOOTER = {
  prompt: 'Make the footer darker, with the address on one line',
  page: { key: 'home', title: 'Home', path: '/' },
  made: { title: 'Darker footer, one-line address', say: 'The footer is shared, so one change reaches every page.', reply: 'The footer is dark now, and the address sits on one line.', read: 'Read the footer', edit: 'Made the footer darker', everywhere: true } satisfies Made,
};

/**
 * A change from the Site view's chat, step by step, worded as the app's (job-scripts.ts changeRun): the steps name the page, Studio
 * says what it will do, then one plain sentence of what it did and a short name for the change. Only a seeded change (`made`) knows
 * what it did; any other is "<page> is updated" under "<page> page changed".
 */
export function changeRun(prompt: string, page: { key: string; title: string; path: string }, opts: { undo?: boolean; made?: Made } = {}): Scripted[] {
  const pg = { id: page.key, title: page.title, path: page.path };
  const e = (o: number, ev: JobEvent): Scripted => [o, ev];
  if (opts.undo) {
    return [
      [0, { type: 'step', id: 's1', verb: 'update', label: 'Putting the pages back as they were', state: 'run' }],
      [2, { type: 'step', id: 's1', verb: 'update', label: 'Putting the pages back as they were', state: 'ok' }],
      [2, { type: 'live', pages: [page.key] }],
      [3, { type: 'reply', text: `Done: ${page.title} is back as it was before that change.`, title: 'Undo' }],
      [3, { type: 'done', ok: true, summary: 'Undone.', gaps: [] }],
    ];
  }
  const m = opts.made, read = m?.read ?? `Read the ${page.title} page`, edit = m?.edit ?? `Edited the ${page.title} page`;
  const step = (o: number, id: string, verb: 'read' | 'edit' | 'check' | 'update', label: string, state: 'run' | 'ok', withPage = true): Scripted =>
    e(o, { type: 'step', id, verb, label, state, ...(withPage ? { page: pg } : {}) });
  const shot = (when: 'before' | 'after') => `/api/mock/studio/site-shot/ateliertejo${page.path === '/' ? '' : page.path}?mode=desktop${when === 'after' ? '&v=2' : ''}`;
  return byTime([
    e(0, { type: 'say', text: m?.say ?? `I’ll do that on ${page.title}.` }),
    step(1, 's1', 'read', read, 'run'), step(2, 's1', 'read', read, 'ok'),
    e(2, { type: 'change.shot', page: page.key, title: page.title, path: page.path, when: 'before', url: shot('before') }),
    step(3, 's2', 'edit', edit, 'run'), step(6, 's2', 'edit', edit, 'ok'),
    e(6, { type: 'live', pages: m?.everywhere ? ['*'] : [page.key] }),
    step(7, 's3', 'check', `Checked that ${m?.everywhere ? 'every page' : page.title} works`, 'run', false), step(9, 's3', 'check', `Checked that ${m?.everywhere ? 'every page' : page.title} works`, 'ok', false),
    step(9, 's4', 'update', 'Updated your site', 'run', false), step(10, 's4', 'update', 'Updated your site', 'ok', false),
    e(9.5, { type: 'change.shot', page: page.key, title: page.title, path: page.path, when: 'after', url: shot('after') }),
    e(10, { type: 'usage', turns: 5, costUsd: 0.18 }),
    e(10, { type: 'reply', text: m?.reply ?? `${page.title} is updated.`, title: m?.title ?? `${page.title} page changed` }),
    e(10, { type: 'done', ok: true, summary: 'Change applied.', gaps: [] }),
  ]);
}

const AGENT = {
  request: { id: 'request', label: 'Your request', model: 'claude-sonnet-5-5' },
  reader: { id: 'reader', label: 'What the site says', model: 'claude-sonnet-5-5' },
  eye: { id: 'eye', label: 'How the site looks', model: 'claude-opus-5-5' },
  labeller: { id: 'labeller', label: 'Describing the images', model: 'claude-haiku-5-5' },
};

/** Exploring a site: every page visited, the logo and images collected, then the agents write the brief. */
export function exploreRun(x: Explored, slug: string): Scripted[] {
  const out: Scripted[] = [[0, { type: 'phase', phase: 'visit', label: 'Visiting the site' }]];
  const at = (path: string) => new URL(path, x.url).toString();
  const shotOf = (path: string) => `/api/mock/studio/site-source-shot/${slug}${path === '/' ? '' : path}`;
  let t = 1;
  x.pages.forEach((p, i) => {
    out.push([t, { type: 'site.visit', url: at(p.path), path: p.path, state: 'visiting' }]);
    t += i === 0 ? 3.5 : 2.2;
    out.push([t, { type: 'site.visit', url: at(p.path), path: p.path, title: p.title, state: 'read', shot: shotOf(p.path) }]);
    if (i === 0) {
      if (x.logoSvg) out.push([t, { type: 'site.found', kind: 'logo', label: 'The logo in its header', thumb: `/api/mock/studio/site-source-shot/${slug}?logo=1` }]);
      x.colours.forEach((c, n) => out.push([t + 0.4 + n * 0.3, { type: 'site.found', kind: 'colour', label: c.label, value: c.value }]));
      x.fonts.forEach((f, n) => out.push([t + 1 + n * 0.4, { type: 'site.found', kind: 'font', label: f.label, value: f.value }]));
    }
    if (i === 1) x.contact.forEach((c, n) => out.push([t + n * 0.3, { type: 'site.found', kind: 'contact', label: c.label, value: c.value }]));
    if (i === 3) x.forms.forEach((f) => out.push([t, { type: 'site.found', kind: 'form', label: f.label, value: f.value }]));
  });
  if (x.pages.length < 4) x.forms.forEach((f) => out.push([t, { type: 'site.found', kind: 'form', label: f.label, value: f.value }]));
  for (const p of x.skippedPages) {
    t += 0.4;
    out.push([t, { type: 'site.visit', url: at(p.path), path: p.path, title: p.title, state: 'skipped', note: p.note }]);
  }
  t += 1;
  out.push([t, { type: 'phase', phase: 'collect', label: 'Collecting the logo and images' }]);
  x.images.forEach((img) => { t += 0.75; out.push([t, { type: 'site.found', kind: 'image', label: img.label, thumb: photoUrl(img.id, 360) }]); });
  t += 1;
  out.push([t, { type: 'phase', phase: 'read', label: 'Reading what it says' }]);
  const lane = (o: number, a: { id: string; label: string; model: string }, state: 'working' | 'done', text: string) => out.push([o, { type: 'build.agent', ...a, state, text }]);
  lane(t, AGENT.request, 'working', 'Reading your request');
  lane(t + 2, AGENT.request, 'done', x.changes.length ? `${x.changes.length} change${x.changes.length === 1 ? '' : 's'}` : 'Keep it as it is');
  lane(t + 2, AGENT.reader, 'working', 'Reading every page');
  lane(t + 2, AGENT.labeller, 'working', `${x.images.length} images`);
  lane(t + 5, AGENT.labeller, 'done', 'Every image has a description');
  lane(t + 5, AGENT.eye, 'working', 'Looking at the screenshots');
  const b = x.brief;
  out.push([t + 3, { type: 'usage', turns: 3, costUsd: 0.09 }]);
  out.push([t + 4, { type: 'site.brief', path: 'site', value: b.site }]);
  out.push([t + 5, { type: 'site.brief', path: 'context', value: b.context }]);
  out.push([t + 6, { type: 'site.brief', path: 'pages', value: b.pages }]);
  out.push([t + 7.5, { type: 'site.brief', path: 'content', value: b.content }]);
  out.push([t + 8.5, { type: 'site.brief', path: 'voice', value: b.voice }]);
  out.push([t + 9, { type: 'site.brief', path: 'contact', value: b.contact }]);
  out.push([t + 9, { type: 'usage', turns: 9, costUsd: 0.42 }]);
  lane(t + 10, AGENT.reader, 'done', `${b.pages.length} page${b.pages.length === 1 ? '' : 's'}, their words and contact details`);
  out.push([t + 11, { type: 'site.brief', path: 'design', value: b.design }]);
  out.push([t + 12, { type: 'site.brief', path: 'motion', value: b.motion }]);
  lane(t + 13, AGENT.eye, 'done', 'Colours, type and a note on each page’s layout');
  out.push([t + 13.5, { type: 'usage', turns: 14, costUsd: 0.86 }]);
  out.push([t + 14, { type: 'phase', phase: 'done', label: 'Done' }]);
  out.push([t + 14, { type: 'done', ok: true, summary: 'The brief is ready for you to review.', gaps: [] }]);
  return byTime(out);
}

/** A run that stops at the door: the site can't be reached, blocks visits, or wants a sign-in. */
export function exploreStopped(url: string, reason: { message: string; note: string }): Scripted[] {
  return byTime([
    [0, { type: 'phase', phase: 'visit', label: 'Visiting the site' }],
    [1, { type: 'site.visit', url, path: '/', state: 'visiting' }],
    [4, { type: 'site.visit', url, path: '/', title: 'Home', state: 'failed', note: reason.note }],
    [4, { type: 'error', message: reason.message, phase: 'visit' }],
    [4, { type: 'done', ok: false, summary: 'Stopped at the first page.', gaps: [] }],
  ]);
}
