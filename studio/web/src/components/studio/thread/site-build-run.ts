/**
 * One website Build job told on the map and in the thread (building.html, needs-help.html with a site's words): a BuildRun
 * (build-run.ts) that reads a website's events. A page node fills with its sections as their writers land them (the part being
 * written hot), cools when the page is checked, keeps the danger edge when it failed, and goes back to the plan where a stop
 * left it half made. The header and footer come first, the pages next, then the code is checked, the site starts, and every
 * page and form is visited. One page fires at a time: the one Studio began last. The motion (Cinder, the wave when the site
 * runs, the failed page it attends) is the app's.
 *
 * A page is told by its path in the events and by its key on the map, which the plan chooses (and may change): the run reads the
 * map's pages (`nodes`, or the engine drawn on) each time it tells itself, and again when they change (`reread`, `attach`).
 * The base class calls `derive()` from its constructor, so nothing here may depend on a field this class declares.
 */
import type { SiteGateKey } from 'studio-shared';
import type { StepState } from '@/components/kiln/steps';
import { busySection, foldSiteBuild } from '@/components/studio/build/site-build-state';
import type { FlowMapEngine } from '@/components/studio/map/flowmap';
import type { CinderApi } from '@/hooks/use-cinder';
import { BuildRun, pageTimes, type BuildPage, type BuildStep, type DrawPage } from './build-run';

const CODE: BuildStep['words'] = ['Check the code', 'Checking the code', 'Checked the code'];
const PAGES: BuildStep['words'] = ['Check that every page works', 'Checking that every page works', 'Checked that every page works'];
const CHROME: BuildStep['words'] = ['Make the header and footer', 'Making the header and footer', 'Made the header and footer'];
const GATES = ['types', 'bundle', 'pages', 'forms'] as const;
/** A website's page states, told in the app's: a checked page is a ready one. */
const READY = { planned: 'planned', writing: 'writing', fixing: 'fixing', failed: 'failed', checked: 'ready', visited: 'ready' } as const;
/** The key a plan gives a page whose map has not named it yet: its address, in the plan's camelCase (`/press-kit` is `pressKit`). */
const keyOfPath = (path: string) => path.replace(/^\//, '').split(/[-/]/).filter(Boolean).map((w, i) => (i ? w[0].toUpperCase() + w.slice(1) : w)).join('') || 'home';

export class SiteBuildRun extends BuildRun {
  /** The map's pages as they stand now: the engine drawn on (the freshest), else what the host last knew. */
  private pagesOnMap() { return this.map?.data.nodes ?? this.nodes(); }

  /** The engine takes the run: told again first, with the pages the engine has now. */
  attach(map: FlowMapEngine | null, cinder: CinderApi | null, draw: DrawPage | null = null, withPlan = false) {
    this.map = map;
    if (map) this.reread();
    super.attach(map, cinder, draw, withPlan);
  }

  protected derive() {
    const f = foldSiteBuild(this.events), nodes = this.pagesOnMap();
    this.error = f.error;
    this.outcome = f.done ? { ok: f.done.ok, summary: f.done.summary, stop: f.done.stop } : null;

    // a page is told by its path in the events and by its key on the map; the plan names its keys itself (and may change them), so the
    // map is asked every time this is read, and again whenever it changes (`reread`, `attach`)
    this.clock();
    // a page's time ends when it is checked, not when it is visited (the visit is after every page, with the code checked between)
    const times = pageTimes(this.events, (e) => (e.type === 'site.page' && e.state !== 'visited' ? { key: e.path, state: READY[e.state], checked: e.state === 'checked' } : null));
    const keyOf = (path: string) => nodes.find((nd) => nd.route === path)?.id ?? keyOfPath(path);
    const list: BuildPage[] = f.pages.map((p) => {
      // the sections its writers have reached; the ones after them are still the plan
      const k = p.sections.reduce((m, s, i) => (s.state === 'queued' ? m : i + 1), 0);
      const t = times[p.path] ?? {};
      return { id: keyOf(p.path), title: p.title, path: p.path, state: READY[p.state], show: 'raw', k, checked: t.checked ?? false, errors: p.state === 'failed' || p.state === 'fixing' ? 1 : undefined, reason: p.reason, t0: t.t0, t1: t.t1 };
    });
    this.settle(list, (p) => times[p.path!] ?? {});
    const over = !!this.outcome || this.halted;

    // the steps: the header and footer, a page each, the code, every page and form, the start
    const ok = !!this.outcome?.ok, ph = this.phase, end: StepState = this.cancelled ? 'stopped' : 'failed';
    const passed = (...ks: SiteGateKey[]) => ks.every((k) => f.gates.get(k)?.ok);
    const failed = (...ks: SiteGateKey[]) => ks.some((k) => f.gates.get(k) && !f.gates.get(k)!.ok);
    /** Under way: doing, or where the build stopped; a step that never began stays to do. */
    const live = (doing: boolean, bad: boolean): StepState => (over ? (doing || bad ? end : 'todo') : doing ? 'doing' : 'todo');
    const chrome: StepState = ok || (f.chrome.length > 0 && f.chrome.every((s) => s.state === 'ready')) ? 'done' : live(f.chrome.some((s) => busySection(s.state)), f.chrome.some((s) => s.state === 'failed'));
    const code: StepState = ok || passed('types', 'bundle') ? 'done' : live(ph === 'check', failed('types', 'bundle'));
    const visit: StepState = ok || passed('pages', 'forms') ? 'done' : live(ph === 'check' && passed('types', 'bundle'), failed('pages', 'forms'));
    // the checks are steps only in a build that runs them (its check phase, a gate's word): a build with none is ready with its last page, and never says it checked
    const checks = f.gates.size > 0 || ph === 'check' || this.at.check !== undefined;
    const start: StepState = ok ? 'done' : live(checks ? passed(...GATES) : list.length > 0 && list.every((p) => p.show === 'built'), false);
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
      ...(checks ? [
        { key: 'code', words: CODE, tool: 'run_gates types, bundle', state: code, sub: code === 'doing' ? { kind: 'gate', name: f.gates.get('types')?.ok ? 'The site builds' : 'The code has no mistakes' } : null } as BuildStep,
        { key: 'check', words: PAGES, tool: 'visit_pages', state: visit, sub: visit === 'doing' ? { kind: 'gate', name: 'Every page and form' } : null } as BuildStep,
      ] : []),
      { key: 'start', words: [`Start ${this.app}`, `Starting ${this.app}`, `Started ${this.app}`], tool: 'start_site', state: start, sub: null, secs: ok ? secs(this.at.check, this.at.end) : undefined },
    ];
  }

  /** Each page node fills with the sections its writers have landed; a page not begun is bare, a made one is whole. */
  protected paint() {
    super.paint();
    const m = this.map;
    if (!m) return;
    const ids = new Set(m.ids());
    for (const p of this.pages) if (ids.has(p.id) && this.draws(p.id)) m.fill(p.id, p.show === 'built' ? null : p.show === 'raw' ? 0 : p.k);
  }
}
