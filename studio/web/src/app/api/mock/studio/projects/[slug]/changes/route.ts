import { bad, notFound, ok } from '../../../_lib';
import { isSite, requestSiteChange } from '@/lib/mock/studio/site/store';

type Ctx = { params: Promise<{ slug: string }> };

/** A change to the running site in the person's words (a CHANGE job). */
export async function POST(req: Request, { params }: Ctx) {
  const { slug } = await params;
  if (!isSite(slug)) return notFound('Changes to apps aren’t part of this prototype');
  const { prompt, page } = (await req.json().catch(() => ({}))) as { prompt?: string; page?: string };
  if (!prompt || prompt.trim().length < 3) return bad('Describe the change you want');
  const r = requestSiteChange(slug, prompt.trim(), page ?? null);
  return typeof r === 'string' ? bad(r) : ok(r, 201);
}
