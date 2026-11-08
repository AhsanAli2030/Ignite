import { mockRoute, notFound, ok } from '../../../_lib';
import { findJob, jobView } from '@/lib/mock/studio/store';
import type { JobQa } from '@/lib/studio/api';

type Ctx = { params: Promise<{ id: string }> };

/** The check of every page as every role that runs after a build is ready: a passed build has been visited, others have no check. */
export const GET = mockRoute(async (_: Request, { params }: Ctx) => {
  const { id } = await params;
  const j = findJob(id);
  if (!j) return notFound('No such build');
  const job = jobView(j);
  const qa: JobQa = j.kind === 'BUILD' && job.status === 'PASSED'
    ? { status: 'done', visits: 24, seconds: 41, issues: [{ level: 'warn', who: 'Physio', page: '/appointments', what: 'The week scrolls sideways under 400px' }] }
    : { status: 'none' };
  return ok(qa);
});
