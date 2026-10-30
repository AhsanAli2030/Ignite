import { ok } from '../../_lib';
import { db } from '@/lib/mock/studio/store';
import type { Settings } from '@/lib/mock/studio/schemas';

export async function GET() {
  return ok(db().settings);
}

export async function PATCH(req: Request) {
  const body = (await req.json()) as Partial<Pick<Settings, 'limits' | 'concurrency'>>;
  const s = db().settings;
  if (body.limits) s.limits = { ...s.limits, ...body.limits };
  if (body.concurrency) s.concurrency = body.concurrency;
  return ok(s);
}
