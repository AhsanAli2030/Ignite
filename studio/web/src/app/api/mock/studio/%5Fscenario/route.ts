import { bad, notFound, ok } from '../_lib';
import { projectStatus } from '@/lib/mock/studio/schemas';
import { setPreviewIdle, setScenario } from '@/lib/mock/studio/store';
import { isSite, rememberOrigin, setSiteIdle, setSiteScenario } from '@/lib/mock/studio/site/store';

/**
 * Served at /api/mock/studio/_scenario (the folder is %5Fscenario: a leading underscore would make it a private folder). For tests only: POST { slug, status, play?, from?, at?, changes?, finished? } puts an app in that status (`{ slug, idle }` alone only changes its preview: up and idle, or up and running, as Settings lists it), with the jobs it implies (`play`: a stage under way runs to its end instead of holding; a build starts `from` seconds into its run; `at`: a build holds that many seconds into its run; `changes`: a live Harbour has live.html's changes; a website takes the same, `changes` being Atelier Tejo's one, and `noForms`: a website with none, `rekey`: its second page keyed `pressKit` in the plan at /press-kit, `longNames`: a page and a form named too long for a node). `DRAFTING` puts Harbour (and Marrow & Grain) partway through the interview, as interview-v2 draws it: some of the brief, two questions held open, the next question asked with what each answer would do; `finished`: the whole interview instead (the full brief, the closing line). `stop`: `cost` or `time`: a FAILED app's build was stopped by that limit instead of failing on a page. `onePlan`: Harbour's plan has had no edit (by default its plan was changed once, so its spec has two versions to compare once the plan is ready). It exists only when the web
 * app runs in mock mode (NEXT_PUBLIC_STUDIO_MOCK=1); in any other build it is a 404, like a route that isn't there.
 */
export async function POST(req: Request) {
  if (process.env.NEXT_PUBLIC_STUDIO_MOCK !== '1') return notFound();
  rememberOrigin(req.url);
  const { slug, status, idle, play, from, at, changes, noForms, rekey, longNames, finished, stop, onePlan } = (await req.json().catch(() => ({}))) as { slug?: string; status?: string; idle?: boolean; play?: boolean; from?: number; at?: number; changes?: boolean; noForms?: boolean; rekey?: boolean; longNames?: boolean; finished?: boolean; stop?: string; onePlan?: boolean };
  if (slug && status === undefined && typeof idle === 'boolean') {
    const r = isSite(slug) ? setSiteIdle(slug, idle) : setPreviewIdle(slug, idle);
    return typeof r === 'string' ? bad(r) : ok(r);
  }
  const parsed = projectStatus.safeParse(status);
  if (!slug || !parsed.success) return bad(`Send { slug, status } with a status from ${projectStatus.options.join(', ')}`);
  const r = isSite(slug)
    ? setSiteScenario(slug, parsed.data, { play: !!play, from: Number(from) || 0, changes: !!changes, at: at == null ? undefined : Number(at), noForms: !!noForms, rekey: !!rekey, longNames: !!longNames, finished: !!finished })
    : setScenario(slug, parsed.data, !!play, Number(from) || 0, !!changes, at == null ? undefined : Number(at), !!finished, stop === 'cost' || stop === 'time' ? stop : undefined, !!onePlan);
  return typeof r === 'string' ? bad(r) : ok(r);
}
