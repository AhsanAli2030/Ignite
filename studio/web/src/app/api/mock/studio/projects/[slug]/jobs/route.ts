import { notFound, ok } from '../../../_lib';
import { getProject, jobsFor } from '@/lib/mock/studio/store';

type Ctx = { params: Promise<{ slug: string }> };

export async function GET(_: Request, { params }: Ctx) {
  const { slug } = await params;
  return getProject(slug) ? ok(jobsFor(slug)) : notFound('No such project');
}
