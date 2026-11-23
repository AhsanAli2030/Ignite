import { bad, mockRoute, ok } from '../_lib';
import { projectStatus } from '@/lib/mock/studio/schemas';
import { setPace } from '@/lib/mock/studio/real-shape';
import { abandon } from '@/lib/mock/studio/runs';
import { forgetProject, setPreviewIdle, setScenario } from '@/lib/mock/studio/store';
import { setArchiveFails, setCrowd, setEmpty } from '@/lib/mock/studio/home-tiles';
import { isSite, rememberOrigin, setSiteIdle, setSiteScenario } from '@/lib/mock/studio/site/store';

/**
 * Served at /api/mock/studio/_scenario (the folder is %5Fscenario: a leading underscore would make it a private folder). For tests only: POST { slug, status, play?, from?, at?, changes?, finished? } puts an app in that status (`{ slug, idle }` alone only changes its preview: up and idle, or up and running, as Settings lists it), with the jobs it implies (`play`: a stage under way runs to its end instead of holding; a build starts `from` seconds into its run; `at`: a build holds that many seconds into its run; `changes`: a live Harbour has live.html's changes; a website takes the same, `changes` being Atelier Tejo's one, and `noForms`: a website with none, `rekey`: its second page keyed `pressKit` in the plan at /press-kit, `longNames`: a page and a form named too long for a node). `DRAFTING` puts Harbour (and Marrow & Grain) partway through the interview, as interview-v2 draws it: some of the brief, two questions held open, the next question asked with what each answer would do (Harbour's is the first of six, one of each kind of control: choice, number, multi, confirm, scale, words; interview-script.ts; `pace` plays each turn at the real interviewer's length); `finished`: the whole interview instead (the full brief, the closing line). `forget`: `{ slug, forget: true }` alone puts away an app a test made (one the seed has stays). `stop`: `cost` or `time`: a FAILED app's build was stopped by that limit instead of failing on a page. `crowd`: `{ crowd: 40 }` alone adds that many projects to Home's list (0 takes them away) and `{ archiveFails: true }` alone makes an archive fail and `{ empty: true }` alone serves an empty list, a new person (home-tiles.ts). `reset`: `{ reset: true }` alone puts every project back as the seed has it (the demo launcher, public/home-demo.html). `oneRun` (BUILDING): the plan and its build in one run, as Approve starts them. `onePlan`: Harbour's plan has had no edit (by default its plan was changed once, so its spec has two versions to compare once the plan is ready). `look` (an app): `ready`, `stale` or `preparing`, the look and the demo rows made before Approve (store.ts `setLook`); `again`: a ready look and another being made; `fails`: a ready look whose next other look comes to nothing. It exists only when the web
 * app runs in mock mode (NEXT_PUBLIC_STUDIO_MOCK=1): every handler under /api/mock is wrapped in `mockRoute` (../_lib), which answers a plain 404 in any other build.
 */
export const POST = mockRoute(async (req: Request) => {
  rememberOrigin(req.url);
  const { slug, status, idle, play, from, at, changes, noForms, rekey, longNames, finished, stop, onePlan, oneRun, pace, forget, crowd, archiveFails, empty, reset, look } = (await req.json().catch(() => ({}))) as { look?: string; oneRun?: boolean; reset?: boolean; crowd?: number; archiveFails?: boolean; empty?: boolean; pace?: string; forget?: boolean; slug?: string; status?: string; idle?: boolean; play?: boolean; from?: number; at?: number; changes?: boolean; noForms?: boolean; rekey?: boolean; longNames?: boolean; finished?: boolean; stop?: string; onePlan?: boolean };
  if (reset === true) {   // everything as the seed has it: each store here keeps its state on globalThis under a `__studio…` key (runs under way and the first read's pace are left as they are)
    for (const k of Object.keys(globalThis)) if (k.startsWith('__studio') && k !== '__studioRuns' && k !== '__studioFirstRead') delete (globalThis as Record<string, unknown>)[k];
    return ok({ reset: true });
  }
  if (crowd !== undefined || archiveFails !== undefined || empty !== undefined) {   // Home's list: `crowd` more projects (0 takes them away), an archive that fails, a list with nothing in it (home-tiles.ts); alone, they change nothing else
    if (crowd !== undefined) setCrowd(Number(crowd));
    if (archiveFails !== undefined) setArchiveFails(!!archiveFails);
    if (empty !== undefined) setEmpty(!!empty);
    return ok({ crowd: crowd ?? null, archiveFails: archiveFails ?? null, empty: empty ?? null });
  }
  if (slug && forget === true) {   // a project a test made is put away, so the next spec finds the projects as the seed has them
    abandon(slug);
    setPace(slug, undefined);
    return forgetProject(slug) ? ok({ slug }) : bad('Only a project made since the seed can be put away');
  }
  if (slug && status === undefined && typeof idle === 'boolean') {
    const r = isSite(slug) ? setSiteIdle(slug, idle) : setPreviewIdle(slug, idle);
    return typeof r === 'string' ? bad(r) : ok(r);
  }
  const parsed = projectStatus.safeParse(status);
  if (!slug || !parsed.success) return bad(`Send { slug, status } with a status from ${projectStatus.options.join(', ')}`);
  abandon(slug);   // a run of the interview still going would write into the project as it is put back
  setPace(slug, pace === 'real' || pace === 'slow' ? pace : undefined);   // the interview at the real interviewer's shape and speed (real-shape.ts); any other call puts it back
  const r = isSite(slug)
    ? setSiteScenario(slug, parsed.data, { play: !!play, from: Number(from) || 0, changes: !!changes, at: at == null ? undefined : Number(at), noForms: !!noForms, rekey: !!rekey, longNames: !!longNames, finished: !!finished })
    : setScenario(slug, parsed.data, !!play, Number(from) || 0, !!changes, at == null ? undefined : Number(at), !!finished, stop === 'cost' || stop === 'time' ? stop : undefined, !!onePlan, !!oneRun, look === 'ready' || look === 'stale' || look === 'preparing' || look === 'again' || look === 'fails' ? look : undefined);
  return typeof r === 'string' ? bad(r) : ok(r);
});
