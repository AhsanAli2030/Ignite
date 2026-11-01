/**
 * A change's events folded into what the Preview's side panel shows while it works: which step it is
 * on, the pages it touched (so the preview can open them), the live line, and its answer.
 */
import type { StoredJobEvent } from 'studio-shared';

export const CHANGE_STEPS = ['Reading your request', 'Changing the pages', 'Checking everything', 'Updating your app', 'Live'] as const;

export type ChangeState = {
  /** Index into CHANGE_STEPS. */
  step: number;
  activity: string | null;
  pages: { id: string; title: string; path?: string }[];
  reply: string | null;
  needsSpec: string | null;
  /** It answered without changing the app. */
  unchanged: boolean;
  done: boolean;
  ok: boolean;
};

export function foldChange(events: StoredJobEvent[]): ChangeState {
  const s: ChangeState = { step: 0, activity: null, pages: [], reply: null, needsSpec: null, unchanged: false, done: false, ok: false };
  for (const e of events) {
    switch (e.type) {
      case 'activity':
        s.activity = e.text;
        // the live line says where it is before the phase does (a phase lands when its command ends)
        if (/^Reviewing/.test(e.text)) s.step = Math.max(s.step, 2);
        else if (/^Assembling/.test(e.text)) s.step = Math.max(s.step, 3);
        else if (s.step < 1 && !/^Reading|^Studying/.test(e.text)) s.step = 1;
        break;
      case 'build.page':
        if (e.op === 'put' && !s.pages.some((p) => p.id === e.id)) s.pages.push({ id: e.id, title: e.title ?? e.id, path: e.path });
        s.step = Math.max(s.step, 1);
        break;
      case 'build.design':
        if (!s.pages.some((p) => p.id === '#look')) s.pages.push({ id: '#look', title: 'The look' });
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
        s.needsSpec = e.needsSpec ?? null;
        s.unchanged = !!e.unchanged;
        break;
      case 'done':
        s.done = true;
        s.ok = e.ok;
        if (e.ok) s.step = 4;
        break;
    }
  }
  return s;
}
