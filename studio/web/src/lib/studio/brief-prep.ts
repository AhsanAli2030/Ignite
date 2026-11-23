/**
 * What was prepared for a Brief before Approve, in states a page can show: its look (ready, being designed, made for
 * an earlier version, or not yet) and its demo rows (ready for this version or not).
 */
import { LOOK_REQUEST, demoKey, lookKey, type Brief, type DesignTokens } from 'studio-shared';
import type { Job } from '@/lib/mock/studio/schemas';

export type LookState = { kind: 'ready'; tokens: DesignTokens } | { kind: 'preparing' } | { kind: 'stale' } | { kind: 'none' };

const active = (j: Job) => j.status === 'RUNNING' || j.status === 'QUEUED';
/** The LOOK jobs the person asked for ("Try another look" before Approve): the look the Brief has is the one being replaced. */
export const isLookAgain = (j: Job) => j.kind === 'LOOK' && j.prompt === LOOK_REQUEST;
/** Another look is being made. */
export const lookAgainOf = (jobs?: Job[]) => !!jobs?.some((j) => isLookAgain(j) && active(j));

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
