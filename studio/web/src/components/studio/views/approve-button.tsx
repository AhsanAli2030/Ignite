'use client';

/**
 * An app's Approve and build (and a website's from the interview), in the canvas head beside the Brief button (the conversation keeps to one line that the plan is ready). Shown once the brief can
 * be built (`p.briefReady`, while it is drafted); held (`batch-host.ts` `approveHold`: dimmed, in the tab order, its tooltip saying why, ⌘↵ too) while a round
 * waits for its answers, Studio writes, a change asked for is being made, or a new look is being made: the server would refuse it then. Pressed (or ⌘↵ from
 * anywhere on the page) it approves the brief and the build takes the screen (`enterBuild`: the Build view at once, the conversation sliding away as the canvas
 * widens); its words turn to a check and "Approved" meanwhile. A refusal says why in a toast (`approveFailed`: a 409 says the brief moved on, or that Studio is
 * reading) and the button is the person's again. When the plan becomes ready while the person is on the page, the button arrives rather than appearing, in the
 * same beat as the conversation's ready line typing in (docs/superpowers/specs/2026-11-27-studio-motion-and-variety-design.md §3.3): it grows in (a scale from
 * 96% and a fade, never its width), the head's other buttons glide over to make its room, and a soft ring goes out from it once (`data-arrive`, brief-view.css;
 * a fade under reduced motion).
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from '@/components/kiln/icon';
import { Kbds } from '@/components/kiln/kbd';
import { toast } from '@/components/kiln/toast';
import { tip } from '@/components/kiln/tooltip-attrs';
import { useWorkspace } from '@/components/studio/frame/workspace-frame';
import { useInterview } from '@/components/studio/thread/interview';
import { approveHold, planMode } from '@/components/studio/thread/batch-host';
import { useApproveBrief, useJobs } from '@/lib/studio/api';
import { lookAgainOf } from '@/lib/studio/brief-prep';
import { approveFailed } from '@/lib/studio/failure';
import { reducedMotion } from '@/lib/reduced-motion';

/** How long the button's arrival lasts (its growth, then its ring: brief-view.css). */
const ARRIVE_MS = 1800;

export function ApproveButton({ slug }: { slug: string }) {
  const { project: p, enterBuild } = useWorkspace();
  const { batch } = useInterview();
  const approve = useApproveBrief(slug);
  const { data: jobs } = useJobs(slug, !!p?.briefReady);
  const busy = approve.isPending || approve.isSuccess;
  // (approved, it says so until the Build view takes its place: the project is seeded as approved a moment before the view changes)
  // an app's, and a website's from the interview (plan mode, since 2026-11-26: its Approve starts the one run, the plan and the build at once)
  const shown = !!p && planMode(p) && (busy || (p.status === 'DRAFTING' && p.briefReady && !p.briefApproved));
  const held = approveHold(batch, lookAgainOf(jobs));
  // the plan became ready while the person is here: the button arrives (`data-arrive`, brief-view.css: it grows in, its neighbours making room, then a soft
  // ring goes out from it once). A page that opens with it there shows it at once
  const [was, setWas] = useState(shown);
  const [arrive, setArrive] = useState(false);
  if (shown !== was) { setWas(shown); setArrive(shown); }
  useEffect(() => {
    if (!arrive) return;
    const t = setTimeout(() => setArrive(false), ARRIVE_MS);
    return () => clearTimeout(t);
  }, [arrive]);
  // its room is taken at once (it is never drawn narrower than it is): the buttons before it in the head, back to the part that gives up the room (the
  // head's flexible state), glide over from where they were, on `translate` (a press's scale is their `transform`)
  const btn = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const el = btn.current, head = el?.parentElement;
    if (!arrive || !el || !head || reducedMotion()) return;
    const room = el.offsetWidth + (parseFloat(getComputedStyle(head).columnGap) || 0);
    for (let n = el.previousElementSibling; n instanceof HTMLElement && parseFloat(getComputedStyle(n).flexGrow) === 0; n = n.previousElementSibling) {
      n.animate([{ translate: `${room}px 0` }, { translate: '0 0' }], { duration: 280, easing: 'cubic-bezier(.23, 1, .32, 1)' });
    }
  }, [arrive]);
  const go = () => {
    if (!shown || held || busy) return;
    approve.mutate(undefined, { onSuccess: (r) => enterBuild({ job: r.job, project: { briefApproved: true, status: 'SPECCING' } }), onError: (e) => toast.error(approveFailed(e)) });
  };
  // ⌘↵ approves from anywhere on the page while the button can be pressed (a round that waits has the chord for Send answers: the button is held then)
  const latest = useRef(go);
  useEffect(() => { latest.current = go; });
  const live = shown && !held && !busy;
  useEffect(() => {
    if (!live) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !e.repeat && !e.defaultPrevented && !e.isComposing) { e.preventDefault(); latest.current(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [live]);
  if (!shown) return null;
  return (
    <button
      ref={btn} type="button" className="k-btn k-btn--primary k-btn--sm s-brief-approve" aria-disabled={held || busy ? true : undefined} aria-busy={approve.isPending || undefined}
      data-held={held ? '' : undefined} data-arrive={arrive ? '' : undefined} {...tip(held)} onClick={go}
    >
      <span className="k-btn__label">
        {busy ? <><Icon name="check" size="sm" />Approved</> : <>Approve and build{!held && <> <Kbds keys={['⌘', '↵']} hint /></>}</>}
      </span>
    </button>
  );
}
