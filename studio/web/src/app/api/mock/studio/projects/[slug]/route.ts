import { notFound, ok } from '../../_lib';
import { getProject, projectRow } from '@/lib/mock/studio/store';

type Ctx = { params: Promise<{ slug: string }> };

export async function GET(_: Request, { params }: Ctx) {
  const p = getProject((await params).slug);
  return p ? ok(p) : notFound('No such project');
}

export async function PATCH(req: Request, { params }: Ctx) {
  const { slug } = await params;
  const row = projectRow(slug);
  if (!row) return notFound('No such project');
  const body = (await req.json()) as { name?: string; archived?: boolean };
  if (body.name) row.name = body.name;
  if (typeof body.archived === 'boolean') row.archived = body.archived;
  return ok(getProject(slug));
}
