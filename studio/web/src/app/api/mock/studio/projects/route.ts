import { bad, mockRoute, ok } from '../_lib';
import { createProject, listProjects } from '@/lib/mock/studio/store';
import { createSite, listSites, rememberOrigin } from '@/lib/mock/studio/site/store';

export const GET = mockRoute(async (req: Request) => {
  rememberOrigin(req.url);
  return ok([...listProjects(), ...listSites()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
});

export const POST = mockRoute(async (req: Request) => {
  rememberOrigin(req.url);
  const { line, depth, kind } = (await req.json().catch(() => ({}))) as { line?: string; depth?: string; kind?: string };
  if (!line || line.trim().length < 8) return bad('Say a little more about what you want to build');
  return ok(kind === 'SITE' ? createSite(line, depth) : createProject(line), 201);
});
