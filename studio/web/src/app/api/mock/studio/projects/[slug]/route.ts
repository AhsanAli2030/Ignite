import { conflict, mockRoute, notFound, ok } from '../../_lib';
import { getProject, listProjects, projectRow, seenProject } from '@/lib/mock/studio/store';
import { getSite, listSites, rememberOrigin, seenSite, siteRow } from '@/lib/mock/studio/site/store';
import { live, reading } from '@/lib/mock/studio/runs';
import { archiveCrowd, archiveFails, crowdOf, isCrowd } from '@/lib/mock/studio/home-tiles';

type Ctx = { params: Promise<{ slug: string }> };

export const GET = mockRoute(async (req: Request, { params }: Ctx) => {
  rememberOrigin(req.url);
  const { slug } = await params;
  seenSite(slug);
  seenProject(slug);
  const p = getSite(slug) ?? getProject(slug);
  // Studio is reading while its opening, a turn or an app's answers goes on (an edit is not a wait: it has no thought line). An app says so itself, with where its
  // interview stands and why a read stopped (store.ts `projectView`)
  return p ? ok(reading(live(slug)) ? { ...p, thinking: true } : p) : notFound('No such project');
});

export const PATCH = mockRoute(async (req: Request, { params }: Ctx) => {
  const { slug } = await params;
  const crowd = isCrowd(slug);
  const row = siteRow(slug) ?? projectRow(slug);
  if (!row && !crowd) return notFound('No such project');
  const body = (await req.json()) as { name?: string; archived?: boolean };
  if (typeof body.archived === 'boolean' && archiveFails()) return conflict('Studio is busy with this project. Try again in a moment.');   // for tests (_scenario `archiveFails`)
  if (crowd) {   // a project of the long list (home-tiles.ts): only the list knows it
    if (typeof body.archived === 'boolean') archiveCrowd(slug, body.archived);
    return ok(crowdOf([...listProjects(), ...listSites()]).find((p) => p.slug === slug));
  }
  if (!row) return notFound('No such project');
  if (body.name) row.name = body.name;
  if (typeof body.archived === 'boolean') row.archived = body.archived;
  return ok(getSite(slug) ?? getProject(slug));
});
