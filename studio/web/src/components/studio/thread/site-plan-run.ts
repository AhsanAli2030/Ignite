/**
 * One website Plan job told on the map and in the thread (site-plan.html; studio/design/screens/assets/plan-site.js): its events,
 * in order, become the steps the thread shows and the calls the map takes. The pages are written one after another (heat on the
 * one being made, its sections one by one, then the cool), what the site collects (its forms) fills last, then the pages wear
 * the look one after another, then each page is laid out, then the check. One piece fires at a time. A look that lands before
 * the pages waits for them, so the steps tick in the order the thread lists them. A change in words (or another look) starts
 * from the plan as it was (the first `site.plan`, before the design phase) and re-plans only what it touched.
 *
 * It is a PlanRun (plan-run.ts) that reads a website's events: the pieces, the map, Cinder and the queue are the same; what
 * differs is which event fires which piece. Events that were already there when the stream opened are applied at once, with
 * no motion; the rest play. No React here: the host (plan.tsx) re-renders on `subscribe`.
 */
import type { SitePlan, StoredJobEvent } from 'studio-shared';
import type { MapData, MapLook, PieceState } from '@/components/studio/map/types';
import { siteEdit, type SiteEdit } from '@/lib/studio/site-plan';
import { lookFromSite } from '@/lib/studio/map/from-site';
import { PlanRun, type Board, type RunStep } from './plan-run';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const PAGES: RunStep['words'] = ['Write every page and its words', 'Writing every page and its words', 'Wrote every page and its words'];
const LOOK: RunStep['words'] = ['Choose a look', 'Choosing a look', 'Chose a look'];
const RELOOK: RunStep['words'] = ['Choose another look', 'Choosing another look', 'Chose another look'];
const LAY: RunStep['words'] = ['Lay out each page', 'Laying out each page', 'Laid out each page'];
const CHECK: RunStep['words'] = ['Check the plan', 'Checking the plan', 'Checked the plan'];
const CHANGE: RunStep['words'] = ['Change the plan', 'Changing the plan', 'Changed the plan'];

export class SitePlanRun extends PlanRun {
  /** The plan as the events brought it, last. */
  plan: SitePlan | null = null;
  /** The checker said the plan can't be built. */
  checkFailed = false;

  private designing = false;
  private origin: SitePlan | null = null;
  private was: SitePlan | null = null;
  private drawn = new Set<string>();
  private composing = new Set<string>();
  private laid = new Set<string>();
  private contentDone = false;
  private looked = false;

  constructor(id: string, prompt: string | null | undefined, board: Board, from: Record<string, PieceState> = {}, worn: Record<string, MapLook> = {}, onChange?: () => void) {
    super(id, prompt, board, from, worn, onChange);
    const todo = (key: RunStep['key'], words: RunStep['words'], tool: string): RunStep => ({ key, words, tool, state: 'todo', sub: null });
    this.steps = this.kind === 'first' ? [todo('pages', PAGES, 'write_pages'), todo('look', LOOK, 'art_direct'), todo('lay', LAY, 'compose'), todo('check', CHECK, 'check_plan')]
      : this.kind === 'look' ? [todo('relook', RELOOK, 'art_direct'), todo('check', CHECK, 'check_plan')]
      : [todo('edit', CHANGE, 'edit_section'), todo('check', CHECK, 'check_plan')];
  }

  /** Pages have arrived (an event that brought some). */
  get hasPages() { return this.events.some((e) => e.type === 'site.plan' && e.plan.pages.length > 0); }

  /** The pages, in the map's order, with any the plan has that the map does not know yet. */
  pageIds(): string[] {
    const nodes = this.board.data()?.nodes.map((n) => n.id) ?? [];
    return [...new Set([...nodes, ...(this.plan?.pages.map((p) => p.key) ?? [])])];
  }
  private records(): string[] {
    const d: MapData | null = this.board.data();
    return [...new Set([...(d?.records.map((r) => `rec:${r.id}`) ?? []), ...(this.plan?.forms.map((f) => `rec:${f.key}`) ?? [])])];
  }

  protected take(e: StoredJobEvent, instant: boolean): void | Promise<void> {
    if (this.halted && e.type !== 'error' && e.type !== 'done') return;
    if (!instant) this.watched = true;
    switch (e.type) {
      case 'phase':
        if (e.phase === 'design') this.designing = true;
        else if (e.phase === 'check') { this.settleLay(true); this.go('check'); }
        return;
      case 'site.plan': return this.planArrives(e.plan, instant);
      case 'site.look': return this.lookArrives(e, instant);
      case 'build.agent': return this.agent(e, instant);
      case 'spec.check': {
        const s = this.step('check');
        if (!s) return;
        s.t1 = this.at(e);
        if (e.ok) { this.settleLay(true); this.finish('check'); } else { s.state = 'failed'; this.checkFailed = true; this.emit(); }
        return;
      }
      case 'error': this.error = e.message; if (e.message === 'Cancelled by you') this.cancelled = true; return;
      case 'done': return this.end(e.ok, e.summary, instant);
    }
  }

  /* ---------------- the plan: pages written, or a change made ---------------- */
  private async planArrives(plan: SitePlan, instant: boolean) {
    this.plan = plan;
    if (this.kind !== 'first' && !this.designing) {   // what a change starts from: the plan as it was, made, with no motion
      this.origin ??= plan;
      this.was = plan;
      for (const id of [...this.pageIds(), ...this.records()]) this.made(id);
      this.emit();
      return;
    }
    if (this.kind === 'first') return this.write(plan, instant);
    if (this.kind === 'edit') return this.change(plan, instant);
    // another look: the layout the composers add is not drawn
  }

  /** Each page not drawn yet, in the plan's order: its sections one by one, then the cool. */
  private async write(plan: SitePlan, instant: boolean) {
    for (const page of plan.pages) {
      if (this.drawn.has(page.key)) continue;
      this.drawn.add(page.key);
      const n = Math.max(this.drawn.size, this.board.data()?.nodes.length ?? 0);
      this.go('pages', { name: page.title, i: this.drawn.size, n });
      if (instant) { this.made(page.key); continue; }
      this.fill(page.key, 0); this.set(page.key, 'firing'); this.work(page.key);
      for (let j = 0; j < page.sections.length; j++) { await sleep(j ? 150 : 220); if (this.halted) return; this.fill(page.key, j + 1); }
      await sleep(240); if (this.halted) return;
      this.fill(page.key, null); this.set(page.key, 'planned'); this.landed();
    }
  }

  /** A change in words: the pages it touched fire together, the section it rewrote hot, then they cool. */
  private async change(plan: SitePlan, instant: boolean) {
    const edit: SiteEdit | null = siteEdit(this.origin, plan), step = this.step('edit');
    const since = siteEdit(this.was, plan);
    this.was = plan;
    if (!edit || !step) return;
    step.words = edit.words; step.tool = edit.tool;
    this.go('edit');
    const ids = since?.pages ?? [];
    if (instant) { for (const id of ids) this.made(id); return; }
    if (!ids.length) return;
    ids.forEach((id) => this.set(id, 'firing'));
    const sec = since?.section;
    if (sec) this.map?.hot(sec.page, sec.index);
    this.work(ids[ids.length - 1]);
    await sleep(1500);
    if (this.halted) return;
    ids.forEach((id) => this.set(id, 'planned'));
    this.landed();
  }

  /* ---------------- the look ---------------- */
  private async lookArrives(e: Extract<StoredJobEvent, { type: 'site.look' }>, instant: boolean) {
    const L = lookFromSite(e.look);
    if (this.kind !== 'first' && !this.designing) {   // the look the pages already wear
      if (L) for (const id of this.pageIds()) this.wear(id, L);
      this.looked = true;
      this.emit();
      return;
    }
    const k = this.kind === 'look' ? 'relook' : 'look', s = this.step(k);
    if (s) s.t1 = this.at(e);
    if (!L) { this.finish(k); this.looked = true; return; }
    if (this.kind === 'first' && !this.contentDone) { this.pendingLook = L; return; }   // it waits for the pages
    await this.ripple(L, k, instant);
    this.looked = true;
    this.layNow();
  }

  /* ---------------- the agents ---------------- */
  private async agent(e: Extract<StoredJobEvent, { type: 'build.agent' }>, instant: boolean) {
    const at = this.at(e);
    if (e.id.startsWith('compose-')) return this.composer(e, instant);
    if (e.id === 'content') {
      const s = this.step(this.kind === 'first' ? 'pages' : 'edit');
      if (!s) return;
      if (e.state === 'working') { s.t0 ??= at; this.go(s.key); }
      else if (e.state === 'failed') { s.state = 'failed'; this.emit(); }
      else if (e.state === 'done') { s.t1 = at; if (this.kind === 'first') return this.pagesDone(instant); }
    } else if (e.id === 'look') {
      const s = this.step(this.kind === 'look' ? 'relook' : 'look');
      if (!s) return;
      if (e.state === 'working') { s.t0 ??= at; if (this.kind === 'look') this.go('relook'); }
      else if (e.state === 'failed') { s.state = 'failed'; this.emit(); }
    }
  }

  /** The words are all written: what the site collects fills (its forms, one by one), then a look that was waiting is worn. */
  private async pagesDone(instant: boolean) {
    this.contentDone = true;
    for (const key of this.records()) {
      if (this.pieces[key] === 'planned') continue;
      if (instant) { this.made(key); continue; }
      const rows = this.parts(key);
      this.fill(key, 0); this.set(key, 'firing'); this.work(key);
      for (let i = 0; i < rows; i++) { await sleep(i ? 100 : 160); if (this.halted) return; this.fill(key, i + 1); }
      await sleep(200); if (this.halted) return;
      this.fill(key, null); this.set(key, 'planned'); this.landed();
    }
    const s = this.step('pages');
    if (s) { s.sub = null; this.finish('pages'); }
    if (this.pendingLook) {
      const L = this.pendingLook;
      this.pendingLook = null;
      await this.ripple(L, 'look', instant);
    }
    this.looked = true;
    this.layNow();
  }

  /** A page's composer: its layout is decided (the page lights a moment), one after another. */
  private async composer(e: Extract<StoredJobEvent, { type: 'build.agent' }>, instant: boolean) {
    const key = e.id.slice('compose-'.length), at = this.at(e);
    const s = this.step('lay');
    if (!s) return;
    s.t0 ??= at;
    if (e.state === 'working') {
      this.composing.add(key);
      this.layNow(e.label.replace(/^Layout: /, ''));
      return;
    }
    this.composing.delete(key);
    this.laid.add(key);
    s.t1 = at;
    if (!instant && this.pieces[key] === 'planned' && this.looked) {
      this.set(key, 'firing');
      await sleep(110);
      if (this.halted) return;
      this.set(key, 'planned');
    }
    this.settleLay();
  }

  /** Laying out goes live once the pages and the look are done: the page being laid out, and how far along. */
  private layNow(name?: string) {
    if (!this.contentDone || !this.looked || !this.composing.size) { this.settleLay(); return; }
    const key = [...this.composing][0];
    const title = name ?? this.plan?.pages.find((p) => p.key === key)?.title ?? '';
    this.go('lay', { name: title, i: Math.min(this.laid.size + 1, this.pageIds().length), n: this.pageIds().length });
  }

  /** Laying out is over when no composer is working and the pages and the look are done (or the check begins). */
  private settleLay(force = false) {
    const s = this.step('lay');
    if (!s || s.state === 'done') return;
    if (this.composing.size || (!force && !(this.contentDone && this.looked && this.laid.size))) return;
    s.sub = null;
    if (this.laid.size) s.tool = `compose ×${this.laid.size}`;
    if (s.state === 'doing' || this.laid.size) this.finish('lay');
  }
}
