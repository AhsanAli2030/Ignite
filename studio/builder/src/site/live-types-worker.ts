/**
 * The live compiler in a thread of its own (live-types.ts `LiveTypesClient` starts it): a site's TypeScript LanguageService, so a file's type check never
 * holds the Build's other writers, their streams or its timers (the check is synchronous, a few hundred ms a file, seconds for the first). One message in,
 * one answer out, in order: `warm`, `check` (a file with this text: its problems, the text forgotten after), `checkAll` (every file of the site as it is on
 * disk now: what the final pass's types gate reads).
 */
import { LiveTypes } from './live-types.ts';

declare const self: Worker;

type Ask =
  | { id: number; op: 'init'; root: string }
  | { id: number; op: 'warm' }
  | { id: number; op: 'check'; rel: string; code: string }
  | { id: number; op: 'checkAll' };

let types: LiveTypes | null = null;

self.onmessage = (e: MessageEvent<Ask>) => {
  const a = e.data;
  try {
    if (a.op === 'init') { types = new LiveTypes(a.root); self.postMessage({ id: a.id, ok: true }); return; }
    if (!types) throw new Error('not started');
    if (a.op === 'warm') { types.warm(); self.postMessage({ id: a.id, ok: true }); return; }
    if (a.op === 'check') {
      const errors = types.check(a.rel, a.code);
      types.forget(a.rel);
      self.postMessage({ id: a.id, ok: true, errors });
      return;
    }
    self.postMessage({ id: a.id, ok: true, all: types.checkAll() });
  } catch (err) {
    self.postMessage({ id: a.id, ok: false, error: (err as Error).message });
  }
};
