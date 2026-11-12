import { mockRoute, notFound, ok } from '../../_lib';
import { getProject, projectRow, seenProject } from '@/lib/mock/studio/store';
import { getSite, rememberOrigin, seenSite, siteRow } from '@/lib/mock/studio/site/store';
import { live } from '@/lib/mock/studio/runs';

type Ctx = { params: Promise<{ slug: string }> };

export const GET = mockRoute(async (req: Request, { params }: Ctx) => {
  rememberOrigin(req.url);
  const { slug } = await params;
  seenSite(slug);
  seenProject(slug);
  const p = getSite(slug) ?? getProject(slug);
  // Studio is reading while its opening or a turn goes on (an edit is not a wait: it has no thought line)
  const run = live(slug);
  return p ? ok(run === 'opening' || run === 'turn' ? { ...p, thinking: true } : p) : notFound('No such project');
});

export const PATCH = mockRoute(async (req: Request, { params }: Ctx) => {
  const { slug } = await params;
  const row = siteRow(slug) ?? projectRow(slug);
  if (!row) return notFound('No such project');
  const body = (await req.json()) as { name?: string; archived?: boolean };
  if (body.name) row.name = body.name;
  if (typeof body.archived === 'boolean') row.archived = body.archived;
  return ok(getSite(slug) ?? getProject(slug));
});
