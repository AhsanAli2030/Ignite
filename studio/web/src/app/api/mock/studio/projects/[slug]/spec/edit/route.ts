import { bad, notFound, ok } from '../../../../_lib';
import { editPlan, isSite } from '@/lib/mock/studio/site/store';

type Ctx = { params: Promise<{ slug: string }> };

/** A change to the plan in the person's words: a Plan (SPEC) job that edits it. */
export async function POST(req: Request, { params }: Ctx) {
  const { slug } = await params;
  if (!isSite(slug)) return notFound('The app Spec stage isn’t part of this prototype');
  const { prompt } = (await req.json().catch(() => ({}))) as { prompt?: string };
  if (!prompt || prompt.trim().length < 4) return bad('Describe the change you want');
  const r = editPlan(slug, prompt.trim());
  return typeof r === 'string' ? bad(r) : ok(r, 201);
}
