/**
 * A change's events folded into what the Preview's chat shows while it works and after: the agent's steps and
 * words in the order they came, the page it is on now (the preview follows it), what reached the running app,
 * the pictures before and after, its answer. A change from an older runner has no steps: it falls back to
 * the five fixed ones (CHANGE_STEPS), moved on by its activity lines.
 */
import type { StepPage, StepVerb, StoredJobEvent } from 'studio-shared';

export const CHANGE_STEPS = ['Reading your request', 'Changing the pages', 'Checking everything', 'Updating your app', 'Live'] as const;

export type Step = { id: string; verb: StepVerb; label: string; page?: StepPage; state: 'run' | 'ok' | 'fail'; detail?: string };
/** The turn as it reads: what the agent said and did, in order (a step appears where it started). */
export type Beat = { kind: 'say'; text: string } | { kind: 'step'; step: Step };
export type Shot = { page: string; title: string; path?: string; before?: string; after?: string };

export type ChangeState = {
  /** Index into CHANGE_STEPS (the fallback for runners without steps). */
  step: number;
  activity: string | null;
  pages: { id: string; title: string; path?: string }[];
  beats: Beat[];
  /** The page the agent is working on now, and the step that made it so (a new key = a new place to go). */
  focus: { page: StepPage; key: string } | null;
  /** The running app caught up `count` times; `pages` the last time ('*': every page). */
  live: { count: number; pages: string[] };
  shots: Shot[];
  reply: string | null;
  title: string | null;
  needsSpec: string | null;
  /** It answered without changing the app. */
  unchanged: boolean;
  done: boolean;
  ok: boolean;
};

export function foldChange(events: StoredJobEvent[]): ChangeState {
  const s: ChangeState = {
    step: 0, activity: null, pages: [], beats: [], focus: null, live: { count: 0, pages: [] }, shots: [],
    reply: null, title: null, needsSpec: null, unchanged: false, done: false, ok: false,
  };
  const steps = new Map<string, Step>();
  const shots = new Map<string, Shot>();
  const touched = (p: { id: string; title?: string; path?: string }) => {
    const at = s.pages.findIndex((x) => x.id === p.id);
    if (at === -1) s.pages.push({ id: p.id, title: p.title ?? p.id, path: p.path });
    else if (p.path && !s.pages[at].path) s.pages[at] = { ...s.pages[at], path: p.path };
  };
  for (const e of events) {
    switch (e.type) {
      case 'say':
        if (e.text.trim()) s.beats.push({ kind: 'say', text: e.text.trim() });
        break;
      case 'step': {
        const prev = steps.get(e.id);
        const next: Step = { id: e.id, verb: e.verb, label: e.label, page: e.page ?? prev?.page, state: e.state, detail: e.detail };
        steps.set(e.id, next);
        if (!prev) s.beats.push({ kind: 'step', step: next });
        else s.beats = s.beats.map((b) => (b.kind === 'step' && b.step.id === e.id ? { kind: 'step', step: next } : b));
        if (e.page && e.state === 'run') s.focus = { page: e.page, key: `${e.id}:${e.seq}` };
        if (e.page && e.state === 'ok' && e.verb !== 'read') touched(e.page);
        s.activity = e.state === 'run' ? e.label : s.activity;
        s.step = Math.max(s.step, e.verb === 'update' ? 3 : e.verb === 'check' ? 2 : 1);
        break;
      }
      case 'live':
        s.live = { count: s.live.count + 1, pages: e.pages };
        break;
      case 'change.shot': {
        const sh = shots.get(e.page) ?? { page: e.page, title: e.title ?? e.page, path: e.path };
        sh[e.when] = e.url;
        shots.set(e.page, sh);
        break;
      }
      case 'activity':
        s.activity = e.text;
        // the live line says where it is before the phase does (a phase lands when its command ends)
        if (/^Reviewing/.test(e.text)) s.step = Math.max(s.step, 2);
        else if (/^Assembling|^Updating/.test(e.text)) s.step = Math.max(s.step, 3);
        else if (s.step < 1 && !/^Reading|^Studying/.test(e.text)) s.step = 1;
        break;
      case 'build.page':
        if (e.op === 'put') touched({ id: e.id, title: e.title, path: e.path });
        s.step = Math.max(s.step, 1);
        break;
      case 'build.design':
        touched({ id: '#look', title: 'The look' });
        s.step = Math.max(s.step, 1);
        break;
      case 'phase':
        if (e.phase === 'check') s.step = Math.max(s.step, 2);
        if (e.phase === 'seed') s.step = Math.max(s.step, 3);
        s.activity = null;
        break;
      case 'gate':
        if (e.gate === 'check') s.step = Math.max(s.step, 2);
        if (e.gate === 'seed') s.step = Math.max(s.step, 3);
        break;
      case 'reply':
        s.reply = e.text;
        s.title = e.title ?? null;
        s.needsSpec = e.needsSpec ?? null;
        s.unchanged = !!e.unchanged;
        break;
      case 'done':
        s.done = true;
        s.ok = e.ok;
        s.focus = null;
        if (e.ok) s.step = 4;
        break;
    }
  }
  s.shots = [...shots.values()].filter((x) => x.before && x.after);
  return s;
}

/** A route with its params as wildcards, so /orders/42 finds the /orders/[id] page. */
export function pageAt<T extends { path: string }>(pages: T[], at: string | null | undefined): T | null {
  if (!at) return null;
  const bare = at.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  const exact = pages.find((p) => p.path === bare);
  if (exact) return exact;
  const pattern = (route: string) =>
    new RegExp(`^${route.split('/').map((seg) => (/^\[.+\]$/.test(seg) ? '[^/]+' : seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('/')}$`);
  return pages.find((p) => p.path.includes('[') && pattern(p.path).test(bare)) ?? null;
}
