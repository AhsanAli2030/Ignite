/**
 * What was prepared for a Brief before Approve, in states a page can show: its look (ready, being designed, made for
 * an earlier version, or not yet) and its demo rows (ready for this version or not); and, for an app's approval card, the
 * whole of what the build will start from (`prepStateOf`).
 */
import { LOOK_REQUEST, MAP_REQUEST, demoKey, lookKey, type Brief, type DesignTokens } from 'studio-shared';
import type { Job } from '@/lib/mock/studio/schemas';
import { compileSkeleton } from './skeleton';

export type LookState = { kind: 'ready'; tokens: DesignTokens } | { kind: 'preparing' } | { kind: 'stale' } | { kind: 'none' };

const active = (j: Job) => j.status === 'RUNNING' || j.status === 'QUEUED';
/** The LOOK jobs the person asked for ("Try another look" before Approve): the look the Brief has is the one being replaced. */
export const isLookAgain = (j: Job) => j.kind === 'LOOK' && j.prompt === LOOK_REQUEST;
/** Another look is being made. */
export const lookAgainOf = (jobs?: Job[]) => !!jobs?.some((j) => isLookAgain(j) && active(j));
/**
 * A website's design is being made: a LOOK job at work, but not one whose design is made and that now plans the site map (MAP_REQUEST, in its `plan`
 * phase): the design is in the Brief by then, and the Brief is read again as that phase begins.
 */
export const designingSite = (jobs?: Job[]) => !!jobs?.some((j) => j.kind === 'LOOK' && active(j) && !(j.prompt === MAP_REQUEST && j.phase === 'plan'));

/** A look being made again is `preparing` though the Brief still has the old one: that one is not the look it will wear. */
export function lookStateOf(b: Brief, jobs?: Job[]): LookState {
  const preparing = !!jobs?.some((j) => j.kind === 'LOOK' && active(j));
  if (b.look && b.look.key === lookKey(b) && !lookAgainOf(jobs)) return { kind: 'ready', tokens: b.look.tokens as DesignTokens };
  if (preparing) return { kind: 'preparing' };
  return b.look ? { kind: 'stale' } : { kind: 'none' };
}

export type DemoState = { ready: boolean; rows: number; people: number };

export function demoStateOf(b: Brief): DemoState {
  const seed = b.demo.seed;
  const ready = !!seed && (!seed.briefKey || seed.briefKey === demoKey(b));
  return { ready, rows: seed?.rows ?? 0, people: seed?.people || seed?.logins.length || b.demo.personas.length };
}

/** One thing the build starts from, as the approval card lists it: what it is (`label`), how far it is in a few words (`words`), and whether it is there yet. */
export type PrepItem = { key: 'data' | 'workflows' | 'look' | 'demo'; label: string; words: string; ready: boolean };

const counted = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** What Approve makes itself, for a Brief whose part was not made before it (no skeleton, or a look job that stopped or never ran). */
const DESIGNED_AFTER = 'Designed after you approve', MADE_AFTER = 'Made after you approve';

/**
 * What is ready for an app's build before Approve, in the order the build uses it (docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md C5): the data
 * model and the workflows its skeleton compiles to (compiled here, as Approve will: `compileSkeleton`; "checked" once the look job's data check passed for the demo rows
 * that fit it), then the look and the demo rows, which the look job makes in the background while the person answers or reads ("Being designed", "Being made"). What is
 * still being made is not ready: a page draws it as to come, never as work under way (a step drawn live would read as Studio working in the thread). A part nothing is
 * making is made by the build itself, after Approve.
 */
export function prepStateOf(b: Brief, jobs?: Job[]): PrepItem[] {
  const c = compileSkeleton(b), look = lookStateOf(b, jobs), demo = demoStateOf(b);
  const making = look.kind === 'preparing';   // one job makes the look and the demo rows
  const checked = demo.ready && !!b.demo.seed?.checked?.ok;
  return [
    { key: 'data', label: 'Data model', ready: !!c?.ok, words: c?.ok ? `${counted(c.entities.length, 'table')}${checked ? ' · checked' : ''}` : DESIGNED_AFTER },
    { key: 'workflows', label: 'Workflows', ready: !!c?.ok, words: c?.ok ? counted(c.workflows.length, 'workflow') : DESIGNED_AFTER },
    { key: 'look', label: 'Look', ready: look.kind === 'ready', words: look.kind === 'ready' ? 'Ready' : making ? 'Being designed' : DESIGNED_AFTER },
    {
      key: 'demo', label: 'Demo data', ready: demo.ready,
      words: demo.ready ? `${counted(demo.rows, 'row')}${demo.people ? ` · ${counted(demo.people, 'person', 'people')}` : ''}` : making ? 'Being made' : MADE_AFTER,
    },
  ];
}
