'use client';

/**
 * "Try another look" on the brief's card: asking for one, whether one is being made, and saying so when it comes to nothing. A look being
 * made again is the card's to show (the old swatches are not the new look's), and Approve waits for it (the API refuses it meanwhile).
 */
import { useEffect, useRef } from 'react';
import { toast } from '@/components/kiln/toast';
import { actionFailed } from '@/lib/studio/failure';
import { useAnotherLook, useJobs } from '@/lib/studio/api';
import { isLookAgain, lookAgainOf } from '@/lib/studio/brief-prep';

/** What the person is told when a run came to nothing: the card is as it was. */
export const LOOK_AGAIN_FAILED = 'Another look couldn’t be made. The look you had is kept.';

export function useLookAgain(slug: string, enabled: boolean) {
  const jobs = useJobs(slug, enabled).data;
  const asked = useAnotherLook(slug);
  const newest = jobs?.filter(isLookAgain).sort((a, b) => b.number - a.number)[0];
  // this page asked for a run or saw one begin, and has not been told how it ended: a failure is said once, and one that was already there when the page opened is not news
  const waiting = useRef(false);
  useEffect(() => {
    if (!newest) return;
    if (newest.status === 'QUEUED' || newest.status === 'RUNNING') { waiting.current = true; return; }
    if (!waiting.current) return;
    waiting.current = false;
    if (newest.status === 'FAILED') toast.error(LOOK_AGAIN_FAILED);
  }, [newest?.id, newest?.status]);   // eslint-disable-line react-hooks/exhaustive-deps -- the run's id and its status are what matter
  const making = lookAgainOf(jobs) || asked.isPending;
  return {
    making,
    /** Asks for another look; nothing while one is being made. A refusal is said in the API's own words. */
    ask: () => {
      if (making) return;
      waiting.current = true;
      asked.mutate(undefined, { onError: (e) => { waiting.current = false; toast.error(actionFailed(e, 'Another look couldn’t start.')); } });
    },
  };
}
