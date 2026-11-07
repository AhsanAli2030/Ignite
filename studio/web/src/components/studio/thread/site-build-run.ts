/**
 * One website Build job told on the map and in the thread (building.html, needs-help.html with a site's words): a BuildRun
 * (build-run.ts) that reads a website's events. A page node fills with its sections as their writers land them (the part being
 * written hot), cools when the page is checked, keeps the danger edge when it failed, and goes back to the plan where a stop
 * left it half made. The header and footer come first, the pages next, then the code is checked, the site starts, and every
 * page and form is visited. One page fires at a time: the one Studio began last. The motion (Cinder, the wave when the site
 * runs, the failed page it attends) is the app's.
 *
 * A page is told by its path in the events and by its key on the map: `nodes` (the map's pages, read as they stand) says which.
 * The base class calls `derive()` from its constructor, so nothing here may depend on a field this class declares.
 */
import type { SiteGateKey, StoredJobEvent } from 'studio-shared';
import type { StepState } from '@/components/kiln/steps';
import { busySection, foldSiteBuild } from '@/components/studio/build/site-build-state';
import { BuildRun, type BuildPage, type BuildStep } from './build-run';

const ms = (e: StoredJobEvent) => Date.parse(e.at) || 0;
const CODE: BuildStep['words'] = ['Check the code', 'Checking the code', 'Checked the code'];
const PAGES: BuildStep['words'] = ['Check that every page works', 'Checking that every page works', 'Checked that every page works'];
const CHROME: BuildStep['words'] = ['Make the header and footer', 'Making the header and footer', 'Made the header and footer'];
const GATES = ['types', 'bundle', 'pages', 'forms'] as const;

export class SiteBuildRun extends BuildRun {
  protected derive() {
    const f = foldSiteBuild(this.events), nodes = this.nodes();
    this.error = f.error;
    this.outcome = f.done ? { ok: f.done.ok, summary: f.done.summary } : null;

    // when each page started, finished and was last begun (writing or fixing): the one begun last is the one being made
    let n = 0;
    const times: Record<string, { t0?: number; t1?: number; begun?: number; checked?: boolean }> = {}, was: Record<string, string | undefined> = {};
    this.phase = '';
    for (const e of this.events) {
      if (e.type === 'phase') {
        this.phase = e.phase;
        if (e.phase === 'check') this.at.check ??= ms(e);
      }
      if (e.type === 'done') this.at.end = ms(e);
      if (e.type !== 'site.page') continue;
      const x = (times[e.path] ??= {});
      if ((e.state === 'writing' || e.state === 'fixing') && was[e.path] !== e.state) x.begun = ++n;
      if (e.state === 'writing') x.t0 ??= ms(e);
      if (e.state === 'writing' && was[e.path] !== 'writing') x.checked = false;
      if (e.state === 'checked' || e.state === 'fixing') x.checked = true;
      if (e.state === 'checked' || e.state === 'visited') x.t1 ??= ms(e);
      was[e.path] = e.state;
    }

    const over = !!this.outcome || this.halted;
    const keyOf = (path: string) => nodes.find((nd) => nd.route === path)?.id ?? (path === '/' ? 'home' : path.replace(/^\//, '').replace(/\//g, '-'));
    const busy = (s: BuildPage['state']) => s === 'writing' || s === 'checking' || s === 'fixing';
    const list: BuildPage[] = f.pages.map((p) => {
      // the sections its writers have reached; the ones after them are still the plan
      const k = p.sections.reduce((m, s, i) => (s.state === 'queued' ? m : i + 1), 0);
      const state: BuildPage['state'] = p.state === 'checked' || p.state === 'visited' ? 'ready' : p.state;
      const t = times[p.path] ?? {};
      return { id: keyOf(p.path), title: p.title, path: p.path, state, show: 'raw', k, checked: t.checked ?? false, errors: p.state === 'failed' || p.state === 'fixing' ? 1 : undefined, t0: t.t0, t1: t.t1 };
    });
    const begun = (id: string) => times[f.pages.find((p) => keyOf(p.path) === id)?.path ?? '']?.begun ?? 0;
    const making = list.filter((p) => busy(p.state)).sort((a, b) => begun(b.id) - begun(a.id))[0];
    this.current = !over && making ? making.id : null;
    for (const p of list) {
      p.show = this.outcome?.ok ? 'built'
        : p.state === 'ready' ? 'built'
        : p.state === 'failed' ? 'failed'
        : busy(p.state) ? (over ? 'stopped' : p.id === this.current ? 'firing' : 'planned')
        : 'raw';
    }
    this.pages = list;

    // the steps: the header and footer, a page each, the code, every page and form, the start
    const ok = !!this.outcome?.ok, ph = this.phase, end: StepState = this.cancelled ? 'stopped' : 'failed';
    const passed = (...ks: SiteGateKey[]) => ks.every((k) => f.gates.get(k)?.ok);
    const failed = (...ks: SiteGateKey[]) => ks.some((k) => f.gates.get(k) && !f.gates.get(k)!.ok);
    /** Under way: doing, or where the build stopped; a step that never began stays to do. */
    const live = (doing: boolean, bad: boolean): StepState => (over ? (doing || bad ? end : 'todo') : doing ? 'doing' : 'todo');
    const chrome: StepState = ok || (f.chrome.length > 0 && f.chrome.every((s) => s.state === 'ready')) ? 'done' : live(f.chrome.some((s) => busySection(s.state)), f.chrome.some((s) => s.state === 'failed'));
    const code: StepState = ok || passed('types', 'bundle') ? 'done' : live(ph === 'check', failed('types', 'bundle'));
    const visit: StepState = ok || passed('pages', 'forms') ? 'done' : live(ph === 'check' && passed('types', 'bundle'), failed('pages', 'forms'));
    const start: StepState = ok ? 'done' : live(passed(...GATES), false);
    const secs = (a?: number, b?: number) => (a && b && b > a ? (b - a) / 1000 : undefined);
    this.steps = [
      ...(f.chrome.length ? [{ key: 'chrome', words: CHROME, tool: 'put_chrome', state: chrome, sub: null } as BuildStep] : []),
      ...list.map((p): BuildStep => {
        const sections = f.pages.find((x) => x.path === p.path)?.sections ?? [];
        return {
          key: p.id, page: p.id, words: [`Make the ${p.title} page`, `Making the ${p.title} page`, `Made the ${p.title} page`], tool: `put_page ${p.id}`,
          // a page another writer is still checking shows made on the map, and so in the thread
          state: p.show === 'firing' ? 'doing' : p.show === 'built' || p.show === 'planned' ? 'done' : p.show === 'failed' ? 'failed' : p.show === 'stopped' ? 'stopped' : 'todo',
          sub: p.show !== 'firing' ? null : p.state === 'fixing' ? { kind: 'fix', n: 1 } : { kind: 'part', name: [...sections].reverse().find((x) => busySection(x.state))?.title ?? 'Top of the page' },
          secs: secs(p.t0, p.t1), errors: p.state === 'failed' ? 1 : undefined,
        };
      }),
      { key: 'code', words: CODE, tool: 'run_gates types, bundle', state: code, sub: code === 'doing' ? { kind: 'gate', name: f.gates.get('types')?.ok ? 'The site builds' : 'The code has no mistakes' } : null },
      { key: 'check', words: PAGES, tool: 'visit_pages', state: visit, sub: visit === 'doing' ? { kind: 'gate', name: 'Every page and form' } : null },
      { key: 'start', words: [`Start ${this.app}`, `Starting ${this.app}`, `Started ${this.app}`], tool: 'start_site', state: start, sub: null, secs: ok ? secs(this.at.check, this.at.end) : undefined },
    ];
  }

  /** Each page node fills with the sections its writers have landed; a page not begun is bare, a made one is whole. */
  protected paint() {
    super.paint();
    const m = this.map;
    if (!m) return;
    const ids = new Set(m.ids());
    for (const p of this.pages) if (ids.has(p.id)) m.fill(p.id, p.show === 'built' ? null : p.show === 'raw' ? 0 : p.k);
  }
}
