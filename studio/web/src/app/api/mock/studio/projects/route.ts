import { bad, mockRoute, ok } from '../_lib';
import { createProject, listProjects } from '@/lib/mock/studio/store';
import { createSite, createSiteFromUrl, listSites, rememberOrigin } from '@/lib/mock/studio/site/store';
import { crowdOf, listIsEmpty } from '@/lib/mock/studio/home-tiles';
import { setPace } from '@/lib/mock/studio/real-shape';
import { opening } from '@/lib/mock/studio/turns';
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
  let p = kind === 'SITE' ? createSite(line, depth) : createProject(line);
  // for tests: `pace` has Studio read the idea at the real interviewer's shape and speed (real-shape.ts), asking its first question when it has; without, the question is there at once
  // (a slug a project made before and put away had one: it is not this project's). An idea it reads whole (`KNOWN_IDEA`) is always read so: it writes the skeleton as it does
  const read = pace === 'real' || pace === 'slow' ? pace : kind !== 'SITE' && KNOWN_IDEA.test(line) ? 'real' : undefined;
  setPace(p.slug, read);
  if (read) {
    opening(p.slug, read);
    p = { ...p, thinking: true };
  }
  return ok(p, 201);
});
