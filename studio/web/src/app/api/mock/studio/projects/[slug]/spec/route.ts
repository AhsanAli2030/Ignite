import { notFound, ok } from '../../../_lib';
import { db, jobsFor } from '@/lib/mock/studio/store';
import { specTree } from '@/lib/mock/studio/spec';

type Ctx = { params: Promise<{ slug: string }> };

/** The spec folder of the latest passed build (null until one passes). */
export async function GET(_: Request, { params }: Ctx) {
  const { slug } = await params;
  const versions = db().briefs[slug];
  if (!versions) return notFound('No such project');
  const passed = jobsFor(slug).filter((j) => j.status === 'PASSED' && j.kind !== 'CHANGE');
  if (!passed.length) return ok({ tree: null, builds: [] });
  const brief = versions.find((v) => v.version === passed[0].briefVersion) ?? versions[versions.length - 1];
  return ok({ tree: specTree(slug, brief.data), builds: passed.map((j) => ({ jobId: j.id, number: j.number, briefVersion: j.briefVersion, endedAt: j.endedAt })) });
}
