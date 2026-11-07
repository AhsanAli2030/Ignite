import { PatchConflict, REMOVE_CONFLICT, coverage, lint, type Brief, type BriefPatch } from 'studio-shared';
import { bad, conflict, notFound, ok } from '../../../_lib';
import { db, patchBrief } from '@/lib/mock/studio/store';
import { isSite, patchSiteBrief, siteBriefView } from '@/lib/mock/studio/site/store';
import type { SiteBrief } from 'studio-shared';

type Ctx = { params: Promise<{ slug: string }> };

const view = (slug: string, version?: number) => {
  const all = db().briefs[slug];
  if (!all) return null;
  const cur = version ? all.find((v) => v.version === version) ?? all[all.length - 1] : all[all.length - 1];
  return { ...cur, detail: coverage(cur.data), lint: lint(cur.data), versions: all.map((v) => ({ version: v.version, coverage: v.coverage, approvedAt: v.approvedAt, createdAt: v.createdAt })) };
};

/** The API's answers to a change that does not apply: a removal that found nothing is a 409, the rest 400. */
const refused = (e: unknown) => (e instanceof PatchConflict ? conflict(REMOVE_CONFLICT) : bad(e instanceof Error ? e.message : 'That change doesn’t fit the brief'));

export async function GET(req: Request, { params }: Ctx) {
  const { slug } = await params;
  const v = new URL(req.url).searchParams.get('version');
  const out = isSite(slug) ? siteBriefView(slug, v ? Number(v) : undefined) : view(slug, v ? Number(v) : undefined);
  return out ? ok(out) : notFound('No such project');
}

export async function PATCH(req: Request, { params }: Ctx) {
  const { slug } = await params;
  if (isSite(slug)) {
    const body = (await req.json()) as { patches?: BriefPatch[]; data?: SiteBrief };
    try {
      return ok(body.patches ? patchSiteBrief(slug, body.patches) : body.data ? patchSiteBrief(slug, { data: body.data }) : null);
    } catch (e) {
      return refused(e);
    }
  }
  if (!db().briefs[slug]) return notFound('No such project');
  const body = (await req.json()) as { patches?: BriefPatch[]; data?: Brief };
  try {
    if (body.patches) patchBrief(slug, body.patches);
    else if (body.data) patchBrief(slug, { data: body.data });
    else return bad('Send patches or data');
  } catch (e) {
    return refused(e);
  }
  return ok(view(slug));
}
