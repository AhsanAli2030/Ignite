'use client';

/**
 * The Follow switch in the head of a pane that follows the work (the brief, the Plan and the Build): the App view's "Follow Studio" switch, for the same choice on the
 * canvas. On by default, remembered per browser. Off, the view stays where the person has it and a line at the pane's edge says where the work is (follow-work.ts). After the
 * person's own scroll it reads "Paused", and is one press from on.
 */
import { useRef } from 'react';
import { tip } from '@/components/kiln/tooltip-attrs';
import { flipFollow, useFollowState } from './follow-work';
import './follow-switch.css';

const PANE = '.k-briefpanel';
const TIP = 'Move the view to what Studio is making', PAUSED = 'You moved the view, so it paused. Press to follow again';

export function FollowSwitch() {
  const me = useRef<HTMLSpanElement>(null);
  const state = useFollowState(() => me.current?.closest(PANE));
  return (
    <span ref={me} className="k-deviceframe__switch s-follow" onClick={() => flipFollow(me.current?.closest(PANE), state)}>
      <button type="button" className="k-switch" role="switch" aria-checked={state === 'on'} aria-label={state === 'paused' ? 'Follow the work, paused' : 'Follow the work'} {...tip(state === 'paused' ? PAUSED : TIP)} />
      <span className="k-deviceframe__switch-label" aria-hidden="true">{state === 'paused' ? 'Paused' : 'Follow'}</span>
    </span>
  );
}
