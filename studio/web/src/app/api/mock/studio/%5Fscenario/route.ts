import { bad, notFound, ok } from '../_lib';
import { projectStatus } from '@/lib/mock/studio/schemas';
import { setScenario } from '@/lib/mock/studio/store';
import { rememberOrigin } from '@/lib/mock/studio/site/store';

/**
 * Served at /api/mock/studio/_scenario (the folder is %5Fscenario: a leading underscore would make it a private folder). For tests only: POST { slug, status, play?, from?, at?, changes? } puts an app in that status, with the jobs it implies (`play`: a stage under way runs to its end instead of holding; a build starts `from` seconds into its run; `at`: a build holds that many seconds into its run; `changes`: a live Harbour has live.html's changes). It exists only when the web
 * app runs in mock mode (NEXT_PUBLIC_STUDIO_MOCK=1); in any other build it is a 404, like a route that isn't there.
 */
export async function POST(req: Request) {
  if (process.env.NEXT_PUBLIC_STUDIO_MOCK !== '1') return notFound();
  rememberOrigin(req.url);
  const { slug, status, play, from, at, changes } = (await req.json().catch(() => ({}))) as { slug?: string; status?: string; play?: boolean; from?: number; at?: number; changes?: boolean };
  const parsed = projectStatus.safeParse(status);
  if (!slug || !parsed.success) return bad(`Send { slug, status } with a status from ${projectStatus.options.join(', ')}`);
  const r = setScenario(slug, parsed.data, !!play, Number(from) || 0, !!changes, at == null ? undefined : Number(at));
  return typeof r === 'string' ? bad(r) : ok(r);
}
