import { bad, notFound, ok } from '../../../../_lib';
import { db, jobsFor } from '@/lib/mock/studio/store';
import { specFile } from '@/lib/mock/studio/spec';

type Ctx = { params: Promise<{ slug: string }> };

export async function GET(req: Request, { params }: Ctx) {
  const { slug } = await params;
  const p = new URL(req.url).searchParams.get('path');
  if (!p) return bad('Which file?');
  const versions = db().briefs[slug];
  const passed = jobsFor(slug).find((j) => j.status === 'PASSED' && j.kind !== 'CHANGE');
  if (!versions || !passed) return notFound('No spec yet');
  const brief = versions.find((v) => v.version === passed.briefVersion) ?? versions[versions.length - 1];
  const content = specFile(slug, brief.data, p);
  return content === null ? notFound('No such file') : ok({ path: p, content });
}
