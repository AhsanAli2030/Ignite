import { bad, mockRoute, ok } from '../_lib';
import { projectStatus } from '@/lib/mock/studio/schemas';
import { setPace } from '@/lib/mock/studio/real-shape';
import { abandon } from '@/lib/mock/studio/runs';
import { forgetProject, getProject, setPreviewIdle, setScenario } from '@/lib/mock/studio/store';
import { batchScenario, type InterviewScenario } from '@/lib/mock/studio/batch-runs';
import { setArchiveFails, setCrowd, setEmpty } from '@/lib/mock/studio/home-tiles';
import { getSite, isSite, rememberOrigin, setSiteIdle, setSiteScenario } from '@/lib/mock/studio/site/store';

/**
 * Served at /api/mock/studio/_scenario (the folder is %5Fscenario: a leading underscore would make it a private folder). For tests only: POST { slug, status, play?, from?, at?, changes?, finished? } puts an app in that status (`{ slug, idle }` alone only changes its preview: up and idle, or up and running, as Settings lists it), with the jobs it implies (`play`: a stage under way runs to its end instead of holding; a build starts `from` seconds into its run; `at`: a build holds that many seconds into its run; `changes`: a live Harbour has live.html's changes; a website takes the same, `changes` being Atelier Tejo's one, and `noForms`: a website with none, `rekey`: its second page keyed `pressKit` in the plan at /press-kit, `longNames`: a page and a form named too long for a node). `DRAFTING` puts Harbour's interview (plan mode: store.ts `setScenario`) where `interview` says: `asking` (the default: its round of three questions waits, Studio's picks in the brief), `done` (the round answered, the interview over: what `finished` means too), `reading` (Studio reads its description now, at `pace`; with `fail` the read stops after its first write) or `stalled` (the read stopped, with the API's reason), and `followUp` makes the first round's answers ask a follow-up round of two before the interview ends (any app; any other call puts it back); Marrow & Grain, a website, partway through its older interview (one question a turn), as interview-v2 draws it (some of the brief, two questions held open, the next question asked with what each answer would do; `pace` plays each turn at the real interviewer's length), and with `finished` the whole of it; with `interview`, a website of the seed (Marrow & Grain is the one written for it) is interviewed in plan mode instead (docs/superpowers/specs/2026-11-26-websites-plan-mode-and-film-design.md §3; site/plan-mode.ts `siteInterviewAt`): `reading` (Studio reads its description now, at `pace`: the read-back, the site and the pages it proposes in the film's order, then round 1 of four tabs, the look's feel and how much it moves with Studio's picks, the Email prefilled with the account's and, for a place people visit, the Address), `asking` (that round waits, what Studio understood in the brief), `done` (the round answered, the plan written and the interview over: Approve and build starts the website's one run, its plan and its build) or `stalled` (the read stopped, with the API's reason: Try again reads again); `followUp` makes its first round's answers ask a follow-up round (the voice and what convinces a visitor, beside any fact the first round had no room for), whose answers always finish it, and a new website from Home (POST /projects with kind SITE) is read the same way. Another app keeps its conversation (`interview: 'stalled'` gives it a stalled read's reason, `reading` starts its read). `forget`: `{ slug, forget: true }` alone puts away an app a test made (one the seed has stays). `stop`: `cost` or `time`: a FAILED app's build was stopped by that limit instead of failing on a page. `crowd`: `{ crowd: 40 }` alone adds that many projects to Home's list (0 takes them away) and `{ archiveFails: true }` alone makes an archive fail and `{ empty: true }` alone serves an empty list, a new person (home-tiles.ts). `reset`: `{ reset: true }` alone puts every project back as the seed has it (the demo launcher, public/home-demo.html). `oneRun` (BUILDING): the plan and its build in one run, as Approve starts them (a website's: its writers a section each, spread over the pages; with `prepared` its site map made before Approve, so the build starts at once; with `stack` all its writers on the first page that has work, the board's old pile-up). `onePlan`: Harbour's plan has had no edit (by default its plan was changed once, so its spec has two versions to compare once the plan is ready). `look` (an app): `ready`, `stale` or `preparing`, the look and the demo rows made before Approve (store.ts `setLook`); `again`: a ready look and another being made; `fails`: a ready look whose next other look comes to nothing. It exists only when the web
 * app runs in mock mode (NEXT_PUBLIC_STUDIO_MOCK=1): every handler under /api/mock is wrapped in `mockRoute` (../_lib), which answers a plain 404 in any other build.
 */
export const POST = mockRoute(async (req: Request) => {
  rememberOrigin(req.url);
  const { slug, status, idle, play, from, at, changes, noForms, rekey, longNames, finished, stop, onePlan, oneRun, pace, forget, crowd, archiveFails, empty, reset, look, interview, fail, followUp, prepared, stack } = (await req.json().catch(() => ({}))) as { prepared?: boolean; stack?: boolean; followUp?: boolean; look?: string; oneRun?: boolean; reset?: boolean; crowd?: number; archiveFails?: boolean; empty?: boolean; pace?: string; forget?: boolean; slug?: string; status?: string; idle?: boolean; play?: boolean; from?: number; at?: number; changes?: boolean; noForms?: boolean; rekey?: boolean; longNames?: boolean; finished?: boolean; stop?: string; onePlan?: boolean; interview?: string; fail?: boolean };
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
  const paced = pace === 'real' || pace === 'slow' ? pace : undefined;
  setPace(slug, paced);   // the interview at the real interviewer's shape and speed (real-shape.ts); any other call puts it back
  const at_ = interview === 'reading' || interview === 'asking' || interview === 'done' || interview === 'stalled' ? (interview as InterviewScenario) : undefined;
  if (isSite(slug)) {
    // a website's interview in plan mode where `interview` says (DRAFTING only); without it, the older one (one question a turn) as before
    const state: InterviewScenario | null = parsed.data === 'DRAFTING' ? at_ ?? null : null;
    const r = setSiteScenario(slug, parsed.data, { play: !!play, from: Number(from) || 0, changes: !!changes, at: at == null ? undefined : Number(at), noForms: !!noForms, rekey: !!rekey, longNames: !!longNames, finished: !!finished, interview: state ?? undefined, oneRun: !!oneRun, prepared: !!prepared, stack: !!stack });
    if (typeof r === 'string') return bad(r);
    batchScenario(slug, state, { pace: paced, fail: !!fail, followUp: followUp === true });
    return ok(getSite(slug) ?? r);
  }
  // an app's interview: where a drafting one stands (`asking` unless told; `finished` is `done`); any other status's is done
  const state: InterviewScenario | null = parsed.data === 'DRAFTING' ? at_ ?? (finished ? 'done' : 'asking') : null;
  const r = setScenario(slug, parsed.data, !!play, Number(from) || 0, !!changes, at == null ? undefined : Number(at), !!finished, stop === 'cost' || stop === 'time' ? stop : undefined, !!onePlan, !!oneRun, look === 'ready' || look === 'stale' || look === 'preparing' || look === 'again' || look === 'fails' ? look : undefined, state ?? undefined);
  if (typeof r === 'string') return bad(r);
  batchScenario(slug, state, { pace: paced, fail: !!fail, followUp: followUp === true });
  return ok(getProject(slug) ?? r);
});
