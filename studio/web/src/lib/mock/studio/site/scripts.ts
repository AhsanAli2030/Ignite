/**
 * Recorded website runs, as the events a real site job emits: the Plan (look ∥ content agents), the Build (kit,
 * header and footer, page writers, checks, a visit to every page) and a change from the Preview. Offsets are
 * seconds from the job's start; the mock replays them against the clock, so a reload picks up where it was.
 */
import type { JobEvent, PlanPage, SiteLook, SitePlan } from 'studio-shared';
import type { Scripted } from '../job-scripts';
import { photoUrl, type Explored } from './explored';

/** In time order, so a replayed event's number never changes as later ones become due (stable for equal times). */
const byTime = (xs: Scripted[]) => xs.sort((a, b) => a[0] - b[0]);

const shot = (slug: string, path: string, mode: 'desktop' | 'mobile') => `/api/mock/studio/site-shot/${slug}${path === '/' ? '' : path}?mode=${mode}`;

/** The Plan job: the content agent's plan grows page by page while the look agent settles the look. */
export function planRun(plan: SitePlan, look: SiteLook, opts: { lookOnly?: boolean; edit?: string } = {}): Scripted[] {
  const out: Scripted[] = [
    [0, { type: 'phase', phase: 'plan', label: 'Reading the brief' }],
    [1, { type: 'note', text: opts.edit ? `Changing the plan: “${opts.edit}”` : opts.lookOnly ? 'Designing another look; the pages and their words stay' : 'Read the brief, the uploads and the recent sites to stay distinct from' }],
    [2, { type: 'phase', phase: 'design', label: 'Planning the pages and the look' }],
    [2, { type: 'build.agent', id: 'look', label: 'Look', model: 'claude-opus-5-5', state: 'working', text: 'Choosing colours and type' }],
  ];
  if (!opts.lookOnly) out.push([2, { type: 'build.agent', id: 'content', label: 'Pages and words', model: 'claude-sonnet-5-5', state: 'working', text: 'Writing the sitemap' }]);
  if (!opts.lookOnly) {
    plan.pages.forEach((_, i) => {
      const partial: SitePlan = { ...plan, pages: plan.pages.slice(0, i + 1) as PlanPage[] };
      out.push([4 + i * 3, { type: 'site.plan', plan: partial }]);
      out.push([4 + i * 3, { type: 'build.agent', id: 'content', label: 'Pages and words', model: 'claude-sonnet-5-5', state: 'working', text: `Writing ${plan.pages[i].title}` }]);
    });
  }
  const t = opts.lookOnly ? 6 : 4 + plan.pages.length * 3;
  out.push(
    [Math.min(t, 9), { type: 'site.look', look }],
    [Math.min(t, 9), { type: 'build.agent', id: 'look', label: 'Look', model: 'claude-opus-5-5', state: 'done', text: look.summary }],
    [t + 1, { type: 'usage', turns: 14, costUsd: opts.lookOnly ? 0.31 : 0.94 }],
  );
  if (!opts.lookOnly) out.push([t + 1, { type: 'build.agent', id: 'content', label: 'Pages and words', model: 'claude-sonnet-5-5', state: 'done', text: `${plan.pages.length} pages, ${plan.pages.reduce((n, p) => n + p.sections.length, 0)} sections` }]);
  out.push(
    [t + 2, { type: 'phase', phase: 'check', label: 'Checking' }],
    [t + 3, { type: 'spec.check', ok: true, errors: 0, warnings: 1, round: 1 }],
    [t + 4, { type: 'phase', phase: 'done', label: 'Done' }],
    [t + 4, { type: 'done', ok: true, summary: `${plan.pages.length} pages, ${plan.forms.length} form${plan.forms.length === 1 ? '' : 's'} and a look, ready for you to review.`, gaps: [] }],
  );
  return byTime(out);
}

/** The Build job: the kit, the header and footer, every page written and checked, then the gates and a visit. */
export function buildRun(slug: string, plan: SitePlan, port: number): Scripted[] {
  const pages = plan.pages;
  const writers = Math.min(4, Math.max(1, Math.ceil(pages.length / 2)));
  const out: Scripted[] = [
    [0, { type: 'phase', phase: 'scaffold', label: 'Setting up the site' }],
    ...pages.map((p): Scripted => [0, { type: 'site.page', path: p.path, title: p.title, state: 'planned' }]),
    [2, { type: 'note', text: 'Copied the kit, linked its packages, wrote the colours, fonts, forms and navigation' }],
    [3, { type: 'phase', phase: 'pages', label: 'Writing the header and footer' }],
    [3, { type: 'build.agent', id: 'chrome', label: 'Header and footer', model: 'claude-opus-5-5', state: 'working', text: 'Writing the header' }],
    [8, { type: 'build.agent', id: 'chrome', label: 'Header and footer', model: 'claude-opus-5-5', state: 'done', text: 'Header with a menu for phones; footer with three columns' }],
    [8, { type: 'phase', phase: 'pages', label: 'Writing the pages' }],
    [8, { type: 'usage', turns: 6, costUsd: 0.42 }],
  ];
  let last = 8;
  pages.forEach((p, i) => {
    const w = (i % writers) + 1;
    const start = 8 + Math.floor(i / writers) * 9 + (i % writers);
    const by = `Writer ${w}`;
    out.push([start, { type: 'build.agent', id: `writer${w}`, label: by, model: 'claude-opus-5-5', state: 'working', text: `Writing ${p.title}` }]);
    out.push([start, { type: 'site.page', path: p.path, title: p.title, state: 'writing', by }]);
    if (i === 1) {
      out.push([start + 5, { type: 'site.page', path: p.path, title: p.title, state: 'fixing', by: 'Checker', error: 'A section uses useScroll without "use client" — added it' }]);
      out.push([start + 7, { type: 'site.page', path: p.path, title: p.title, state: 'checked', by }]);
    } else {
      out.push([start + 6, { type: 'site.page', path: p.path, title: p.title, state: 'checked', by }]);
    }
    out.push([start + 7, { type: 'build.agent', id: `writer${w}`, label: by, model: 'claude-opus-5-5', state: i + writers >= pages.length ? 'done' : 'working', text: i + writers >= pages.length ? 'Finished' : `Next: ${pages[i + writers]?.title}` }]);
    last = Math.max(last, start + 8);
  });
  const t = last;
  out.push(
    [t, { type: 'usage', turns: 31, costUsd: 2.14 }],
    [t + 1, { type: 'phase', phase: 'check', label: 'Checking the code' }],
    [t + 3, { type: 'site.gate', gate: 'types', ok: false, errors: 2, detail: 'sections/work/index.tsx: Property "year" does not exist; sections/home/process.tsx: missing key in list' }],
    [t + 3, { type: 'build.agent', id: 'fixer', label: 'Fixer', model: 'claude-sonnet-5-5', state: 'working', text: 'Fixing 2 type errors' }],
    [t + 7, { type: 'build.agent', id: 'fixer', label: 'Fixer', model: 'claude-sonnet-5-5', state: 'done', text: 'Fixed 2 type errors' }],
    [t + 8, { type: 'site.gate', gate: 'types', ok: true, errors: 0 }],
    [t + 9, { type: 'phase', phase: 'check', label: 'Building for production' }],
    [t + 15, { type: 'site.gate', gate: 'bundle', ok: true, errors: 0, detail: `${pages.length} pages prerendered · 148 kB first load` }],
    [t + 16, { type: 'phase', phase: 'start', label: 'Starting the site' }],
    [t + 18, { type: 'note', text: `Site on :${port}` }],
    [t + 18, { type: 'phase', phase: 'check', label: 'Visiting every page' }],
    ...pages.map((p, i): Scripted => [t + 19 + i, { type: 'site.page', path: p.path, title: p.title, state: 'visited', shot: shot(slug, p.path, 'desktop'), mobileShot: shot(slug, p.path, 'mobile') }]),
  );
  const u = t + 20 + pages.length;
  out.push(
    [u, { type: 'site.gate', gate: 'pages', ok: true, errors: 0, detail: `${pages.length * 2} visits on desktop and phone · no errors, nothing wider than the screen` }],
    [u + 1, { type: 'site.gate', gate: 'forms', ok: true, errors: 0, detail: `${plan.forms.length} form${plan.forms.length === 1 ? '' : 's'} sent with sample answers · all arrived in the Inbox` }],
    [u + 1, { type: 'usage', turns: 38, costUsd: 2.61 }],
    [u + 2, { type: 'phase', phase: 'done', label: 'Ready' }],
    [u + 2, { type: 'done', ok: true, summary: `${pages.length} pages and ${plan.forms.length} form${plan.forms.length === 1 ? '' : 's'}, checked on desktop and phone.`, webPort: port, gaps: [] }],
  );
  return byTime(out);
}

/** A change from the Preview's chat: read, edit, check, live, reply. */
export function changeRun(prompt: string, page: { key: string; title: string; path: string }, undo = false): Scripted[] {
  const file = `src/sections/${page.key}/hero.tsx`;
  if (undo) {
    return [
      [0, { type: 'step', id: 's1', verb: 'update', label: 'Putting the files back as they were', state: 'run' }],
      [2, { type: 'step', id: 's1', verb: 'update', label: 'Putting the files back as they were', state: 'ok' }],
      [2, { type: 'live', pages: [page.key] }],
      [3, { type: 'reply', text: 'Done — the site is back as it was before that change.', title: 'Undo' }],
      [3, { type: 'done', ok: true, summary: 'Undone.', gaps: [] }],
    ];
  }
  const e = (o: number, ev: JobEvent): Scripted => [o, ev];
  return byTime([
    e(0, { type: 'say', text: `I’ll do that on ${page.title}.` }),
    e(1, { type: 'step', id: 's1', verb: 'read', label: `Reading ${file}`, page: { id: page.key, title: page.title, path: page.path }, state: 'run' }),
    e(2, { type: 'step', id: 's1', verb: 'read', label: `Reading ${file}`, page: { id: page.key, title: page.title, path: page.path }, state: 'ok' }),
    e(2, { type: 'change.shot', page: page.key, title: page.title, path: page.path, when: 'before', url: `/api/mock/studio/site-shot/ateliertejo${page.path === '/' ? '' : page.path}?mode=desktop` }),
    e(3, { type: 'step', id: 's2', verb: 'edit', label: `Editing ${file}`, page: { id: page.key, title: page.title, path: page.path }, state: 'run' }),
    e(6, { type: 'step', id: 's2', verb: 'edit', label: `Editing ${file}`, page: { id: page.key, title: page.title, path: page.path }, state: 'ok', detail: 'SplitText by word, 60 ms apart' }),
    e(6, { type: 'live', pages: [page.key] }),
    e(7, { type: 'step', id: 's3', verb: 'check', label: 'Checking the types', state: 'run' }),
    e(9, { type: 'step', id: 's3', verb: 'check', label: 'Checking the types', state: 'ok' }),
    e(9, { type: 'change.shot', page: page.key, title: page.title, path: page.path, when: 'after', url: `/api/mock/studio/site-shot/ateliertejo${page.path === '/' ? '' : page.path}?mode=desktop&v=2` }),
    e(10, { type: 'usage', turns: 5, costUsd: 0.18 }),
    e(10, { type: 'reply', text: `Done: ${prompt.charAt(0).toLowerCase()}${prompt.slice(1).replace(/\.$/, '')} — on ${page.title}. It respects “reduce motion”.`, title: prompt.split(/\s+/).slice(0, 5).join(' ') }),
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
