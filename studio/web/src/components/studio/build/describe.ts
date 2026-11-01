/**
 * Turns a job's event stream into what the Build screen shows: phases with their events, the
 * latest result per gate, usage and the outcome.
 */
import { PHASES, type GateKey, type JobEvent, type PhaseKey, type StoredJobEvent } from 'studio-shared';

export type Of<T extends JobEvent['type']> = Extract<StoredJobEvent, { type: T }>;
export type PhaseState = 'pending' | 'current' | 'done' | 'failed';
export type PhaseView = { key: PhaseKey; label: string; state: PhaseState; events: StoredJobEvent[] };

export const GATES: { key: GateKey; label: string }[] = [
  { key: 'check', label: 'Check' },
  { key: 'seed', label: 'Generate' },
  { key: 'run', label: 'Running' },
];

export const size = (b: number) => (b < 1024 ? `${b} B` : `${(b / 1024).toFixed(1)} KB`);

export function describe(events: StoredJobEvent[], status: string | undefined) {
  const done = events.find((e): e is Of<'done'> => e.type === 'done');
  const error = events.find((e): e is Of<'error'> => e.type === 'error');
  const usage = [...events].reverse().find((e): e is Of<'usage'> => e.type === 'usage');
  const shots = events.filter((e): e is Of<'screenshot'> => e.type === 'screenshot');
  // The live "what Claude is doing" line: the latest activity, while nothing newer has landed.
  const lastReal = [...events].reverse().find((e) => e.type !== 'usage');
  const activity = !done && lastReal?.type === 'activity' ? lastReal.text : null;
  const gates = new Map<GateKey, Of<'gate'>>();
  for (const e of events) if (e.type === 'gate') gates.set(e.gate, e);

  const reached: PhaseKey[] = [];
  const byPhase = new Map<PhaseKey, StoredJobEvent[]>();
  let cur: PhaseKey | null = null;
  for (const e of events) {
    if (e.type === 'phase') {
      cur = e.phase;
      if (!reached.includes(cur)) reached.push(cur);
      continue;
    }
    if (!cur || e.type === 'usage' || e.type === 'screenshot' || e.type === 'done' || e.type === 'activity') continue;
    if (e.type === 'error') continue; // the outcome block above the timeline says it once
    byPhase.set(cur, [...(byPhase.get(cur) ?? []), e]);
  }

  const finishedOk = done?.ok === true;
  const stopped = status === 'FAILED' || status === 'CANCELLED' || (done && !done.ok);
  const last = reached[reached.length - 1];
  // The visual-review round is optional (Settings): show it only when this build ran one.
  const phases: PhaseView[] = PHASES.filter((p) => p.key !== 'queued' && (p.key !== 'review' || reached.includes('review'))).map((p) => {
    const at = reached.indexOf(p.key);
    let state: PhaseState = 'pending';
    if (at !== -1 && (p.key !== last || finishedOk)) state = 'done';
    if (p.key === last && !finishedOk) state = stopped ? 'failed' : 'current';
    return { key: p.key, label: p.label, state, events: byPhase.get(p.key) ?? [] };
  });

  return { done, error, usage, shots, gates, phases, activity, started: events.length > 0 };
}
