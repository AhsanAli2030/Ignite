import { coverage, lint, type Brief, type BriefPatch } from 'studio-shared';
import { bad, notFound, ok } from '../../../_lib';
import { db, patchBrief } from '@/lib/mock/studio/store';

type Ctx = { params: Promise<{ slug: string }> };

const view = (slug: string, version?: number) => {
  const all = db().briefs[slug];
  if (!all) return null;
  const cur = version ? all.find((v) => v.version === version) ?? all[all.length - 1] : all[all.length - 1];
  return { ...cur, detail: coverage(cur.data), lint: lint(cur.data), versions: all.map((v) => ({ version: v.version, coverage: v.coverage, approvedAt: v.approvedAt, createdAt: v.createdAt })) };
};

export async function GET(req: Request, { params }: Ctx) {
  const { slug } = await params;
  const v = new URL(req.url).searchParams.get('version');
  const out = view(slug, v ? Number(v) : undefined);
  return out ? ok(out) : notFound('No such project');
}

export async function PATCH(req: Request, { params }: Ctx) {
  const { slug } = await params;
  if (!db().briefs[slug]) return notFound('No such project');
  const body = (await req.json()) as { patches?: BriefPatch[]; data?: Brief };
  try {
    if (body.patches) patchBrief(slug, body.patches);
    else if (body.data) patchBrief(slug, { data: body.data });
    else return bad('Send patches or data');
  } catch (e) {
    return bad(e instanceof Error ? e.message : 'That change doesn’t fit the brief');
  }
  return ok(view(slug));
}
