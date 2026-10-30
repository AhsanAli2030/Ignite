import { isBlocked, lint } from 'studio-shared';
import { bad, notFound, ok } from '../../../../_lib';
import { approveBrief, latestBrief, startJob } from '@/lib/mock/studio/store';

type Ctx = { params: Promise<{ slug: string }> };

/** Freeze the working Brief and queue a build from it. */
export async function POST(_: Request, { params }: Ctx) {
  const { slug } = await params;
  const cur = latestBrief(slug);
  if (!cur) return notFound('No such project');
  if (isBlocked(lint(cur.data))) return bad('Resolve the blocking items in the brief first');
  approveBrief(slug);
  return ok({ brief: latestBrief(slug), job: startJob(slug) }, 201);
}
