import { answersBodySchema, applyPatch } from 'studio-shared';
import { bad, mockRoute, notFound, ok } from '../../../_lib';
import { addMessage, db, getProject, latestBrief, patchBrief } from '@/lib/mock/studio/store';
import { answersTurn } from '@/lib/mock/studio/interviewer';

type Ctx = { params: Promise<{ slug: string }> };

/** The answers to an app interview's round: recorded, and the interview ends. */
export const POST = mockRoute(async (req: Request, { params }: Ctx) => {
  const { slug } = await params;
  const brief = latestBrief(slug);
  if (!brief) return notFound('No such project');
  const parsed = answersBodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return bad('Those answers don’t fit the questions');
  const messages = db().messages[slug] ?? [];
  const asked = messages[messages.length - 1];
  if (asked?.id !== parsed.data.questionsId || asked.form?.kind !== 'questions') return bad('These questions were already answered. Reload the page.');
  const { questions, batch } = asked.form;
  addMessage(slug, { role: 'PERSON', text: 'Answers', dimension: null, suggestions: [], label: null, about: null, form: { kind: 'answers', batch, questionsId: asked.id, answers: parsed.data.answers, note: parsed.data.note } });
  const turn = answersTurn(brief.data, questions, parsed.data, applyPatch);

  // the mock records the answers at once; the real API does it in the background, followed live
  if (turn.patches.length) patchBrief(slug, turn.patches);
  const summary = latestBrief(slug)!.data.app.oneLiner;
  addMessage(slug, { role: 'STUDIO', text: summary, dimension: null, suggestions: [], label: null, about: null, form: { kind: 'done', summary, decided: [] } });
  return ok(getProject(slug));
});
