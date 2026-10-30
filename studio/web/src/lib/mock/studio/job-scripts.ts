/**
 * Recorded Builder runs, as the event stream a real job emits (studio-shared JobEvent). Each event
 * has an offset in seconds from the job's start; the mock replays them against the wall clock, so
 * a reload picks the stream up where it was. The pacing is a compressed version of a real run.
 */
import type { Brief, JobEvent } from 'studio-shared';

export type Scripted = [offset: number, event: JobEvent];


/** `real`: the app exists and runs on `webPort` (Tidemark). Otherwise the run is a rehearsal: same
 *  events, but it ends `simulated`, with no ports, because nothing was generated. */
export function passingRun(app: string, docs: string[], webPort: number, brief?: Brief, real = false): Scripted[] {
  // File names, counts and the review note come from the project's own Brief when there is one.
  const flows = brief?.lifecycles.map((l) => l.record) ?? ['visit', 'invoice'];
  const first = brief?.screens.find((s) => s.kind === 'dashboard')?.title ?? 'Today';
  const summary = brief
    ? `All gates green. ${brief.screens.length} screens, ${brief.records.length} records, ${brief.lifecycles.length} lifecycle${brief.lifecycles.length === 1 ? '' : 's'}, 3 scenarios of demo data.`
    : 'All gates green. 11 screens, 6 records, 2 lifecycles, 3 scenarios of demo data.';
  const n = docs.length * 2;
  return [
    [0, { type: 'phase', phase: 'manifest', label: 'Writing manifest, workflows and seed' }],
    [1, { type: 'note', text: 'Read the approved brief and three golden specs for the house format' }],
    ...docs.map((d, i): Scripted => [3 + i * 2, { type: 'file', path: d, kind: 'doc', bytes: 2400 + ((i * 1733) % 9000) }]),
    [4 + docs.length * 2, { type: 'usage', turns: 9, costUsd: 0.62 }],
    [6 + docs.length * 2, { type: 'phase', phase: 'manifest', label: 'Writing manifest, workflows and seed' }],
    [8 + docs.length * 2, { type: 'file', path: `${app}.manifest.json`, kind: 'manifest', bytes: 48210 }],
    ...flows.slice(0, 3).map((f, i): Scripted => [11 + n + i * 0.5, { type: 'file', path: `workflows/${f.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}.workflow.json`, kind: 'workflow', bytes: 3380 + i * 1370 }]),
    [14 + docs.length * 2, { type: 'file', path: 'seed/scenarios.json', kind: 'seed', bytes: 22840 }],
    [15 + docs.length * 2, { type: 'usage', turns: 21, costUsd: 1.48 }],
    [17 + docs.length * 2, { type: 'phase', phase: 'check', label: 'Checking' }],
    [20 + docs.length * 2, { type: 'gate', gate: 'check', ok: false, errors: 3, warnings: 11, detail: 'aggregate "via" must name the relation back to the parent; enum list in a where filter; registration step uses $row' }],
    [22 + docs.length * 2, { type: 'note', text: 'Fixed 3 check errors: aggregate via, one where per enum value, $principal in registration' }],
    [26 + docs.length * 2, { type: 'gate', gate: 'check', ok: true, errors: 0, warnings: 9 }],
    [27 + docs.length * 2, { type: 'usage', turns: 30, costUsd: 2.11 }],
    [28 + docs.length * 2, { type: 'phase', phase: 'seed', label: 'Generating and seeding' }],
    [34 + docs.length * 2, { type: 'gate', gate: 'seed', ok: true, errors: 0, warnings: 0, detail: '3 scenarios · 286 steps replayed' }],
    [35 + docs.length * 2, { type: 'phase', phase: 'start', label: 'Starting the app' }],
    [39 + docs.length * 2, { type: 'note', text: real ? `Web on :${webPort} · API on :${webPort + 1}` : 'Rehearsal: the Builder isn’t connected yet, so nothing is started' }],
    [51 + docs.length * 2, { type: 'gate', gate: 'run', ok: true, errors: 0, warnings: 2, detail: '64 page visits' }],
    [70 + docs.length * 2, { type: 'phase', phase: 'review', label: 'Visual review' }],
    [73 + docs.length * 2, { type: 'note', text: `Tightened the ${first} page: the most urgent list first, secondary figures in a side column; larger primary buttons` }],
    [76 + docs.length * 2, { type: 'usage', turns: 41, costUsd: 3.06 }],
    [78 + docs.length * 2, { type: 'phase', phase: 'done', label: 'Done' }],
    [78 + docs.length * 2, real
      ? { type: 'done', ok: true, summary, webPort, apiPort: webPort + 1, gaps: ['C12 periodPicker — the diary uses a typed date range', 'D17 background sweeps — the day-before reminder is a manual action'] }
      : { type: 'done', ok: true, simulated: true, summary: `Simulated build. ${summary.replace('All gates green. ', '')} No app was generated: the Builder isn’t connected yet.`, gaps: [] }],
  ];
}

export function failingRun(app: string): Scripted[] {
  return [
    [0, { type: 'phase', phase: 'manifest', label: 'Writing manifest, workflows and seed' }],
    [2, { type: 'file', path: 'SPEC.md', kind: 'doc', bytes: 6120 }],
    [3, { type: 'file', path: 'data-model.md', kind: 'doc', bytes: 3900 }],
    [5, { type: 'phase', phase: 'manifest', label: 'Writing manifest, workflows and seed' }],
    [7, { type: 'file', path: `${app}.manifest.json`, kind: 'manifest', bytes: 30110 }],
    [9, { type: 'phase', phase: 'check', label: 'Checking' }],
    [11, { type: 'gate', gate: 'check', ok: true, errors: 0, warnings: 6 }],
    [12, { type: 'phase', phase: 'seed', label: 'Generating and seeding' }],
    [16, { type: 'gate', gate: 'seed', ok: true, errors: 0, warnings: 0, detail: '2 scenarios · 140 steps replayed' }],
    [22, { type: 'gate', gate: 'run', ok: true, errors: 0, warnings: 1, detail: '31 page visits' }],
    [29, { type: 'note', text: 'Gate round 3 of 3 used; stopping and recording the remaining issues' }],
    [30, { type: 'usage', turns: 60, costUsd: 4.4 }],
    [30, { type: 'done', ok: false, summary: 'Stopped: the app didn’t start after 3 fix rounds.', gaps: [] }],
  ];
}

export const DOCS = ['README.md', 'SPEC.md', 'modules/01-front-desk.md', 'modules/02-diary.md', 'modules/03-billing.md', 'data-model.md', 'access.md', 'flows.md', 'design.md', 'elements.md'];

export const scriptLength = (s: Scripted[]) => s[s.length - 1][0];
