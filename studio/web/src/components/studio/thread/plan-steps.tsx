'use client';

/**
 * Where an app's interview is, in plan mode (docs/superpowers/specs/2026-11-24-plan-mode-interview-and-film-design.md C2, C4): one plain line at the top of the
 * conversation, kept there as it scrolls, with a thin bar under it that fills as the plan is made. Studio asks first, then plans:
 *   Step 1 of 4 · Reading your idea   ·   Step 2 of 4 · Answer 3 questions   ·   Step 3 of 4 · Writing the plan   ·   Step 4 of 4 · Ready to approve
 * The follow-up is a step of its own only once a follow-up round exists (being written, waiting, or answered: "Step 4 of 5 · Answer 2 more questions"); a read
 * that stopped says where it stopped. Everything is read from the host's state (batch-host.ts `BatchState`): where the interview stands, the run being read and
 * what it is writing, and the rounds asked and answered. A step back is held a moment before it shows (`useSteady`): a run read again does not make the line
 * jump back a step and on again. A step that completes shows so for a moment (`usePassed`: its words with a check that pops, the bar filled to its end) before
 * the line moves on to the next, whose live dot comes in (docs/superpowers/specs/2026-11-27-studio-motion-and-variety-design.md §3.3); the bar fills by
 * `scaleX`. Reduced motion: the line moves on at once and the bar does not glide (Kiln's own).
 *
 * The line is pinned with `s-plan` (./plan-steps.css): the conversation's follow of what is live (thread.tsx) leaves it out (`data-plan-steps`), and the rail's
 * rest on an open question keeps the question clear of it.
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Icon } from '@/components/kiln/icon';
import { Mark, type StepState } from '@/components/kiln/steps';
import type { Project } from '@/lib/mock/studio/schemas';
import { reducedMotion } from '@/lib/reduced-motion';
import type { BatchState } from './batch-host';
import './plan-steps.css';

/** "1 question", "3 questions": a count the way a person says it. */
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

type Plan = { reading: StepState; questions: StepState; follow: StepState | null; writing: StepState; ready: StepState; asked: number; followed: number };

/** The line: which step of how many, what it says, whether it stopped there (`passed`: a step that has just been done, shown so a moment), and how much of the bar is filled (0 to 1). */
export type PlanLine = { at: number; of: number; words: string; state: 'doing' | 'stopped' | 'done' | 'passed'; filled: number };

/**
 * The line, from where the interview stands (`planOf`). None for an interview from before plan mode (legacy: it reads everything at once and is wrapped up by
 * Finish the brief), nor once the brief is approved (the build has its own steps). The step is the first one not done; its words say what the person does
 * now ("Answer 3 questions") or what Studio does ("Writing the plan"), and the bar is filled to the middle of it (the whole bar once the plan is ready).
 */
export function planLineOf(b: Pick<BatchState, 'state' | 'run' | 'rounds' | 'answered' | 'round'>, approved = false): PlanLine | null {
  if (b.state === 'legacy' || approved) return null;
  const p = planOf(b);
  const asking = b.state === 'asking';
  const stopped = (s: StepState) => s === 'stopped';
  const steps: { state: StepState; words: string; stoppedWords: string }[] = [
    { state: p.reading, words: 'Reading your idea', stoppedWords: 'Stopped while reading your idea' },
    { state: p.questions, words: asking && p.asked ? `Answer ${count(p.asked, 'question', 'questions')}` : 'Writing your questions', stoppedWords: 'Stopped while writing your questions' },
    { state: p.writing, words: 'Writing the plan', stoppedWords: 'Stopped while writing the plan' },
  ];
  if (p.follow) steps.push({ state: p.follow, words: asking && p.followed ? `Answer ${count(p.followed, 'more question', 'more questions')}` : b.answered.some((x) => x.round.batch >= 2) ? 'Finishing the plan' : 'Writing more questions', stoppedWords: 'Stopped while finishing the plan' });
  steps.push({ state: p.ready, words: 'Ready to approve', stoppedWords: 'Ready to approve' });
  const i = Math.max(0, steps.findIndex((s) => s.state !== 'done'));
  const last = i === steps.length - 1, s = steps[i];
  return { at: i + 1, of: steps.length, words: stopped(s.state) ? s.stoppedWords : s.words, state: stopped(s.state) ? 'stopped' : last ? 'done' : 'doing', filled: last ? 1 : (i + 0.5) / steps.length };
}

/**
 * Each step's state. The first round (`batch` 1) is the questions; a second is the follow-up, which the first round's answers can open once they have
 * written the plan: so the follow-up comes after Writing the plan in the row, and reading its answers (which finish the plan) is the follow-up's own
 * work. Nothing in the row ever goes back to to-do. A run being read (its
 * questions arriving) moves the row on before the round is saved; a change asked for once the interview is done changes nothing here.
 */
function planOf(b: Pick<BatchState, 'state' | 'run' | 'rounds' | 'answered' | 'round'>): Plan {
  const run = b.run && b.run.kind !== 'change' ? b.run : null;
  const first = b.rounds.find((r) => r.batch <= 1) ?? null, second = b.rounds.find((r) => r.batch >= 2) ?? null;
  const lastAnswered = b.answered.at(-1)?.round.batch ?? 0;
  // the questions arriving now: the first round's (a read of the description) or the follow-up's (a read of the first round's answers)
  const arriving = run?.arriving.length ?? 0;
  const firstArriving = run?.kind === 'read' && arriving > 0;
  const followArriving = run?.kind === 'answers' && arriving > 0 && lastAnswered <= 1;
  const asked = first?.questions.length ?? (firstArriving ? arriving : 0);
  const followed = second?.questions.length ?? (followArriving ? arriving : 0);
  const follow = !!second || followArriving;
  const todo: Plan = { reading: 'todo', questions: 'todo', follow: follow ? 'todo' : null, writing: 'todo', ready: 'todo', asked, followed };
  const at = (p: Partial<Plan>): Plan => ({ ...todo, ...p });
  switch (b.state) {
    case 'done':
      return at({ reading: 'done', questions: 'done', follow: follow ? 'done' : null, writing: 'done', ready: 'doing' });
    case 'asking':
      return b.round && b.round.batch >= 2
        ? at({ reading: 'done', questions: 'done', writing: 'done', follow: 'doing' })
        : at({ reading: 'done', questions: 'doing' });
    case 'working':
      // the answers are read: the follow-up's finish the plan; the first round's write it, and may then ask the follow-up (its questions arriving)
      if (lastAnswered >= 2 || followArriving) return at({ reading: 'done', questions: 'done', writing: 'done', follow: 'doing' });
      return at({ reading: 'done', questions: 'done', writing: 'doing' });
    case 'stalled':
      // stopped where it was: reading the idea (nothing answered yet), or writing the plan from the answers
      if (!b.answered.length) return at({ reading: 'stopped' });
      return lastAnswered >= 2
        ? at({ reading: 'done', questions: 'done', writing: 'done', follow: 'stopped' })
        : at({ reading: 'done', questions: 'done', writing: 'stopped' });
    default:
      // reading the description (a new project's, Try again, words added): the round arriving moves on to the questions (a read that asks nothing goes
      // from here to done once its plan is saved)
      return firstArriving ? at({ reading: 'done', questions: 'doing' }) : at({ reading: 'doing' });
  }
}

/** How long a step back waits before the line shows it (`useSteady`). */
const BACK_MS = 1500;
const sameLine = (a: PlanLine | null, b: PlanLine | null) => a === b || (!!a && !!b && a.at === b.at && a.of === b.of && a.words === b.words && a.state === b.state && a.filled === b.filled);
/**
 * The line as it is shown: what `planLineOf` says, but a step back (an earlier step than the one shown) is held `BACK_MS` first. A run read again (its stream
 * picked up anew, its questions arriving once more) moves the state back for a moment and on again, and the line and its bar keep still through it instead of
 * jumping back a step and forward. A step back that lasts shows; one from a step that stopped (Try again), or to one that stops, shows at once.
 */
function useSteady(line: PlanLine | null): PlanLine | null {
  const [shown, setShown] = useState(line);
  const back = !!line && !!shown && line.at < shown.at && shown.state !== 'stopped' && line.state !== 'stopped';
  if (!back && !sameLine(line, shown)) setShown(line);   // (derived as it renders: anything but a step back is the line at once)
  const latest = useRef(line);
  useEffect(() => { latest.current = line; });
  useEffect(() => {
    if (!back) return;
    const t = setTimeout(() => setShown(latest.current), BACK_MS);
    return () => clearTimeout(t);
  }, [back]);
  return back ? shown : line;
}

/** How long a step that has just been done is shown so, before the line moves on. */
const PASS_MS = 700;
/**
 * The line as it is shown, with a step done shown so a moment: when the line moves on from a step it was doing, it says that step's words with a check (and
 * the bar filled to that step's end) for `PASS_MS`, then the next step's. Under reduced motion it moves on at once.
 */
function usePassed(line: PlanLine | null): PlanLine | null {
  const [was, setWas] = useState(line);
  const [passed, setPassed] = useState<PlanLine | null>(null);
  if (!sameLine(was, line)) {
    setWas(line);
    setPassed(was && line && line.at > was.at && was.state === 'doing' && !reducedMotion() ? { ...was, state: 'passed', filled: was.at / was.of } : null);
  }
  useEffect(() => {
    if (!passed) return;
    const t = setTimeout(() => setPassed(null), PASS_MS);
    return () => clearTimeout(t);
  }, [passed]);
  return passed ?? line;
}

/** The line itself, pinned at the top of the app's conversation while the brief is drafted (see the header). */
export function PlanSteps({ batch: b, project: p }: { batch: BatchState; project: Project | undefined }) {
  const approved = !!p?.briefApproved || (!!p && p.status !== 'DRAFTING');
  const line = usePassed(useSteady(planLineOf(b, approved)));
  if (!line) return null;
  return (
    <div className="s-plan" data-plan-steps="">
      <PlanLineView line={line} />
    </div>
  );
}

/**
 * Kiln's plan line (`k-planline`, parts/ask.css): "Step 2 of 4 · Answer 3 questions" over a thin bar, led by its mark: the live dot while a step is under way, a
 * check that pops once one is done (the last, Ready to approve, in success), a grey square where it stopped. Also the gallery's specimens.
 */
export function PlanLineView({ line }: { line: PlanLine }) {
  const done = line.state === 'done' || line.state === 'passed';
  return (
    <div className="k-planline" data-s={line.state}>
      <p className="k-planline__words">
        <span key={`${line.at}:${line.state}`} className="k-planline__mark" aria-hidden="true">{done ? <Icon name="check" size="sm" /> : <Mark s={line.state === 'stopped' ? 'stopped' : 'live'} />}</span>
        <span className="k-planline__step">Step <span className="k-num">{line.at}</span> of <span className="k-num">{line.of}</span></span>
        <span className="k-planline__sep" aria-hidden="true">·</span>
        <span className="k-planline__now">{line.words}</span>
      </p>
      <div className="k-planline__bar" role="progressbar" aria-label="Your progress" aria-valuemin={0} aria-valuemax={line.of} aria-valuenow={line.state === 'done' ? line.of : line.state === 'passed' ? line.at : line.at - 1} aria-valuetext={`Step ${line.at} of ${line.of}: ${line.words}`}>
        <span className="k-planline__fill" style={{ '--filled': line.filled } as CSSProperties} />
      </div>
    </div>
  );
}
