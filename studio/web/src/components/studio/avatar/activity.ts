/**
 * What the agents are doing, in the avatar's terms: pure folds from what a job has reported, so a page opened or
 * reloaded mid-run shows the right pose and sentence straight away.
 */
import type { LaneState, StepVerb } from 'studio-shared';
import type { ChangeState } from '@/components/studio/preview/change-state';
import type { AvatarState } from './agent-avatar';

export type Activity = { state: AvatarState; text: string };

/** One agent's lane: only a working lane acts anything out. */
export function laneAvatar(key: string, state: LaneState): AvatarState | null {
  if (state !== 'working') return null;
  if (key === 'look' || key === 'eye') return 'designing';
  if (key === 'fixer') return 'fixing';
  // an app's run: the checker, the demo data, and the site map's planner and mappers
  if (key === 'check' || key === 'checker') return 'checking';
  if (key === 'seed') return 'building';
  if (key === 'screens' || key.startsWith('map-')) return 'exploring';
  if (key === 'reader' || key === 'request' || key === 'labeller') return 'reading';
  if (key.startsWith('compose')) return 'building';
  return 'writing';
}

type PlanLane = { state: LaneState; text?: string; label?: string };

/** The Plan: the art director first (it finishes soonest), then the words, then the layouts, then the checks. */
export function planActivity(lanes: Record<string, PlanLane>, checking: boolean): Activity {
  if (checking) return { state: 'checking', text: 'Checking the plan' };
  if (lanes.look?.state === 'working') return { state: 'designing', text: lanes.look.text || 'Choosing colours and type' };
  if (lanes.content?.state === 'working') return { state: 'writing', text: lanes.content.text || 'Writing the pages' };
  const composing = Object.entries(lanes).find(([k, l]) => k.startsWith('compose') && l.state === 'working')?.[1];
  if (composing) return { state: 'building', text: composing.label ? composing.label.replace(/^Layout: /, 'Laying out ') : 'Laying out the pages' };
  return { state: 'thinking', text: 'Reading the brief' };
}

type BuildSection = { title: string; state: string };
type BuildPage = { title: string; state: string; sections: BuildSection[] };

/** The Build: what the run is on now, from its phases, writers and checks. */
export function buildActivity(v: { phase: string | null; pages: BuildPage[]; chrome: BuildSection[]; fixing: boolean }): Activity {
  if (v.fixing || v.pages.some((p) => p.state === 'fixing' || p.sections.some((s) => s.state === 'fixing'))) return { state: 'fixing', text: 'Fixing what the checks found' };
  if (v.phase === 'check') return { state: 'checking', text: 'Checking every page and form' };
  if (v.phase === 'scaffold') return { state: 'building', text: 'Setting up the site' };
  if (v.phase === 'pages') {
    const section = [...v.chrome, ...v.pages.flatMap((p) => p.sections)].find((s) => s.state === 'writing');
    const page = v.pages.find((p) => p.state === 'writing' || p.sections.some((s) => s.state === 'writing'));
    return { state: 'writing', text: section ? `Writing ${section.title}` : page ? `Writing ${page.title}` : 'Writing the pages' };
  }
  return { state: 'thinking', text: 'Getting ready' };
}

const VERB: Record<StepVerb, AvatarState> = {
  read: 'reading', edit: 'writing', add: 'writing', remove: 'writing', text: 'writing', menu: 'writing', data: 'writing', answer: 'writing',
  look: 'designing', check: 'checking', update: 'building',
};

/** A change in the Preview: the step it is on, or thinking until it has one. */
export function changeActivity(state: ChangeState | null): Activity {
  const step = [...(state?.beats ?? [])].reverse().find((b) => b.kind === 'step' && b.step.state === 'run');
  return step && step.kind === 'step' ? { state: VERB[step.step.verb], text: step.step.label } : { state: 'thinking', text: 'Thinking it through' };
}
