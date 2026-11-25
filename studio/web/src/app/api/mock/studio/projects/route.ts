import { bad, mockRoute, ok } from '../_lib';
import { createProject, getProject, listProjects } from '@/lib/mock/studio/store';
import { createSite, createSiteFromUrl, listSites, rememberOrigin } from '@/lib/mock/studio/site/store';
import { crowdOf, listIsEmpty } from '@/lib/mock/studio/home-tiles';
import { setPace } from '@/lib/mock/studio/real-shape';
import { opening } from '@/lib/mock/studio/turns';
import { openRun } from '@/lib/mock/studio/batch-runs';
import { KNOWN_IDEA } from '@/lib/mock/studio/interview-script';

export const GET = mockRoute(async (req: Request) => {
  rememberOrigin(req.url);
  if (listIsEmpty()) return ok([]);   // a new person (`_scenario { empty: true }`)
  const own = [...listProjects(), ...listSites()];
  return ok([...own, ...crowdOf(own)].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
});

export const POST = mockRoute(async (req: Request) => {
  rememberOrigin(req.url);
  const { line, depth, kind, pace, source } = (await req.json().catch(() => ({}))) as { line?: string; depth?: string; kind?: string; pace?: string; source?: { url?: string; request?: string; permission?: boolean } };
  // a website from a URL: no interview, Studio reads that site first (an Explore job)
  if (kind === 'SITE' && source) {
    const r = createSiteFromUrl(source, depth);
    return typeof r === 'string' ? bad(r) : ok(r, 201);
  }
  if (!line || line.trim().length < 8) return bad('Say a little more about what you want to build');
  // for tests: `pace` has Studio read the idea at the real interviewer's shape and speed (real-shape.ts); an idea it reads whole (`KNOWN_IDEA`) is always read so
  // (the film of a whole brief is what it is for). A slug a project made before and put away had one: it is not this project's
  const read = pace === 'real' || pace === 'slow' ? pace : kind !== 'SITE' && KNOWN_IDEA.test(line) ? 'real' : undefined;
  if (kind === 'SITE') {
    // a website: its first question is there at once, or (with a pace) Studio reads the idea and asks it, one question a turn
    let p = createSite(line, depth);
    setPace(p.slug, read);
    if (read) {
      opening(p.slug, read);
      p = { ...p, thinking: true };
    }
    return ok(p, 201);
  }
  // an app: Studio reads the description in plan mode, in the background (the API's `InterviewService.read`), and the page follows the read: it answers at once,
  // Studio reading (`thinking`, interview `reading`)
  const p = createProject(line);
  setPace(p.slug, read);
  void openRun(p.slug, { pace: read });
  return ok(getProject(p.slug) ?? p, 201);
});
