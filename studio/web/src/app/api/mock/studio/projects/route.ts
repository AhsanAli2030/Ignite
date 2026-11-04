import { bad, ok } from '../_lib';
import { createProject, listProjects } from '@/lib/mock/studio/store';
import { createSite, createSiteFromUrl, listSites, rememberOrigin } from '@/lib/mock/studio/site/store';

export async function GET(req: Request) {
  rememberOrigin(req.url);
  return ok([...listProjects(), ...listSites()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
}

export async function POST(req: Request) {
  rememberOrigin(req.url);
  const { line, depth, kind, source } = (await req.json().catch(() => ({}))) as { line?: string; depth?: string; kind?: string; source?: { url?: string; request?: string; permission?: boolean } };
  if (kind === 'SITE' && source) {
    const r = createSiteFromUrl(source, depth);
    return typeof r === 'string' ? bad(r) : ok(r, 201);
  }
  if (!line || line.trim().length < 8) return bad('Say a little more about what you want to build');
  return ok(kind === 'SITE' ? createSite(line, depth) : createProject(line), 201);
}
