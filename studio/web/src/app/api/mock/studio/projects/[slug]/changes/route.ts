import { NOT_A_TARGET, bad, mockRoute, notFound, ok, refused, targetOf } from '../../../_lib';
import { assetsOf } from '@/lib/mock/studio/asset-routes';
import { isRefusal, parseKeys } from '@/lib/mock/studio/assets';
import { projectRow, requestChange } from '@/lib/mock/studio/store';
import { isSite, requestSiteChange } from '@/lib/mock/studio/site/store';

type Ctx = { params: Promise<{ slug: string }> };

/** A change to the running app or site in the person's words (a CHANGE job); an app's takes `assets`: keys of the project's images, as the API's does. */
export const POST = mockRoute(async (req: Request, { params }: Ctx) => {
  const { slug } = await params;
  if (!isSite(slug) && !projectRow(slug)) return notFound('No such project');
  const { prompt, page, assets, target: asked } = (await req.json().catch(() => ({}))) as { prompt?: string; page?: string; assets?: unknown; target?: unknown };
  if (!prompt || prompt.trim().length < 3) return bad('Describe the change you want');
  const target = targetOf(asked);
  if (target === null) return bad(NOT_A_TARGET);
  if (isSite(slug)) {
    const r = requestSiteChange(slug, prompt.trim(), page ?? null, target);
    return typeof r === 'string' ? bad(r) : ok(r, 201);
  }
  const keys = parseKeys(assetsOf(slug)!.bag, slug, assets);
  if (isRefusal(keys)) return refused(keys);
  const r = requestChange(slug, prompt.trim(), page ?? null, keys, target);
  return typeof r === 'string' ? bad(r) : ok(r, 201);
});
