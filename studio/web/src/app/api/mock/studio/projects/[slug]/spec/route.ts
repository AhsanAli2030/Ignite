import { bad, mockRoute, notFound, ok } from '../../../_lib';
import { db, jobsFor, specAt } from '@/lib/mock/studio/store';

type Ctx = { params: Promise<{ slug: string }> };

/** The spec folder of one version (`?version=N`; else the spec as a run that stopped left it, else the latest version), every version, and the run that stopped (`current`); null until a job has run. Answers as the API does. */
export const GET = mockRoute(async (req: Request, { params }: Ctx) => {
  const { slug } = await params;
  if (!db().briefs[slug]) return notFound('No such project');
  const at = specAt(slug, new URL(req.url).searchParams.get('version'));
  if ('status' in at) return at.status === 400 ? bad(at.message) : notFound(at.message);
  if (!at.versions.length && !at.current) return ok({ tree: null, builds: [], versions: [], version: null, current: null });
  const passed = jobsFor(slug).filter((j) => j.status === 'PASSED');
  return ok({ tree: at.folder.tree, builds: passed.map((j) => ({ jobId: j.id, number: j.number, briefVersion: j.briefVersion, endedAt: j.endedAt })), versions: at.versions, version: at.version, current: at.current });
});
