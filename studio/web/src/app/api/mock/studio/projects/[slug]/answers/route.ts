import { answersBodySchema } from 'studio-shared';
import { bad, conflict, mockRoute, notFound, ok } from '../../../_lib';
import { addAnswers, getProject, interviewOf, latestBrief } from '@/lib/mock/studio/store';
import { getSite, isSite, latest as latestSite } from '@/lib/mock/studio/site/store';
import { answersRun } from '@/lib/mock/studio/batch-runs';
import { paceOf } from '@/lib/mock/studio/real-shape';
import { live } from '@/lib/mock/studio/runs';
import { STUDIO_BUSY } from '@/lib/studio/failure';

type Ctx = { params: Promise<{ slug: string }> };

/** What the route says to answers for a round that is not the one waiting (the API's, word for word). */
const ANSWERED = 'These questions were already answered. Reload the page.';
/** What the route says to a website read from its address: it has no interview (the API's, word for word). */
const NO_INTERVIEW = 'This website has no interview: it was read from its address';

/**
 * The answers to an interview's round (an app's, or a website's from the interview: the same plan mode since 2026-11-26), all at once (`AnswersBody`; a question left
 * out is blank, which keeps Studio's pick, and a typed fact's prefill), as the API takes them: kept as the person's message (`addAnswers`, with the round's number),
 * then read in the background (batch-runs.ts `answersRun`: the first round's answers write the plan, a website's typed facts written as code writes them, and end the
 * interview or ask a follow-up round; the follow-up's always end it). Only the latest round's answers are taken. It answers at once with the project (`thinking`,
 * interview `working`); the page follows the read at :slug/interview/events. 400 for answers that don't fit; 409 while Studio is busy, and when these questions are
 * not the round waiting for its answers; 404 for a website read from its address.
 */
export const POST = mockRoute(async (req: Request, { params }: Ctx) => {
  const { slug } = await params;
  const site = isSite(slug);
  if (site ? !latestSite(slug) : !latestBrief(slug)) return notFound('No such project');
  if (site && latestSite(slug)!.data.source) return notFound(NO_INTERVIEW);
  const parsed = answersBodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return bad('Those answers don’t fit the questions');
  const waiting = interviewOf(slug);
  if (waiting.round?.id !== parsed.data.questionsId) return conflict(waiting.state === 'reading' || waiting.state === 'working' ? STUDIO_BUSY : ANSWERED);
  if (live(slug)) return conflict(STUDIO_BUSY);   // (a change written into the brief is being read)
  // kept, then read: nothing is awaited between the checks and the run's start, so two sends of one round never both keep their answers
  addAnswers(slug, parsed.data, waiting.round.questions, waiting.round.batch);
  void answersRun(slug, { pace: paceOf(slug) });
  return ok(site ? getSite(slug) : getProject(slug));
});
