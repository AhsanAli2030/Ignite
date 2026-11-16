import { NOT_A_TARGET, bad, mockRoute, notFound, ok, targetOf } from '../../../../_lib';
import { editSpec, projectRow } from '@/lib/mock/studio/store';
import { editPlan, isSite } from '@/lib/mock/studio/site/store';

type Ctx = { params: Promise<{ slug: string }> };

/** A change to the plan in the person's words: a Plan (SPEC) job that edits it. */
export const POST = mockRoute(async (req: Request, { params }: Ctx) => {
  const { slug } = await params;
  if (!isSite(slug) && !projectRow(slug)) return notFound('No such project');
  const { prompt, target: asked } = (await req.json().catch(() => ({}))) as { prompt?: string; target?: unknown };
  if (!prompt || prompt.trim().length < 4) return bad('Describe the change you want');
  const target = targetOf(asked);
  if (target === null) return bad(NOT_A_TARGET);
  const r = isSite(slug) ? editPlan(slug, prompt.trim(), false, target) : editSpec(slug, prompt.trim(), false, target);
  return typeof r === 'string' ? bad(r) : ok(r, 201);
});
