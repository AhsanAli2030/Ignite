import { bad, notFound, ok } from '../_lib';
import { projectStatus } from '@/lib/mock/studio/schemas';
import { setScenario } from '@/lib/mock/studio/store';
import { rememberOrigin } from '@/lib/mock/studio/site/store';

/**
 * Served at /api/mock/studio/_scenario (the folder is %5Fscenario: a leading underscore would make it a private folder). For tests only: POST { slug, status } puts an app in that status, with the jobs it implies. It exists only when the web
 * app runs in mock mode (NEXT_PUBLIC_STUDIO_MOCK=1); in any other build it is a 404, like a route that isn't there.
 */
export async function POST(req: Request) {
  if (process.env.NEXT_PUBLIC_STUDIO_MOCK !== '1') return notFound();
  rememberOrigin(req.url);
  const { slug, status } = (await req.json().catch(() => ({}))) as { slug?: string; status?: string };
  const parsed = projectStatus.safeParse(status);
  if (!slug || !parsed.success) return bad(`Send { slug, status } with a status from ${projectStatus.options.join(', ')}`);
  const r = setScenario(slug, parsed.data);
  return typeof r === 'string' ? bad(r) : ok(r);
}
