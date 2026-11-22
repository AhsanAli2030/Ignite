import { PatchConflict, PatchInvalid, REMOVE_CONFLICT, coverage, lint, parseBriefPatches, questionsLeft, refusal, type Brief, type BriefPatch } from 'studio-shared';
import { bad, conflict, mockRoute, notFound, ok } from '../../../_lib';
import { answeredCount, db, lookAfter, patchBrief } from '@/lib/mock/studio/store';
import { isSite, patchSiteBrief, siteBriefView } from '@/lib/mock/studio/site/store';
import { held, openStep, stepsLeft } from '@/lib/mock/studio/interview-script';
import type { SiteBrief } from 'studio-shared';

type Ctx = { params: Promise<{ slug: string }> };

const view = (slug: string, version?: number) => {
  const all = db().briefs[slug];
  if (!all) return null;
  const cur = version ? all.find((v) => v.version === version) ?? all[all.length - 1] : all[all.length - 1];
  const at = cur === all[all.length - 1] && !cur.approvedAt ? openStep(db().messages[slug]) : null;   // the scripted interview's coverage is held under the approval line (interview-script.ts)
  const total = held(at, cur.coverage), left = questionsLeft(cur.data, answeredCount(slug));
  return { ...cur, coverage: total, detail: { ...coverage(cur.data), total: held(at, coverage(cur.data).total) }, lint: lint(cur.data), left: cur.approvedAt ? null : at === null ? left : Math.max(left, stepsLeft(at)), versions: all.map((v) => ({ version: v.version, coverage: v.coverage, approvedAt: v.approvedAt, createdAt: v.createdAt })) };
};

/** The API's answers to a change that does not apply, in its words (studio-shared): a removal that found nothing is a 409; patches that are not patches, and a change the schema refuses, are 400s of their own sentences. */
const refused = (e: unknown) => (e instanceof PatchConflict ? conflict(REMOVE_CONFLICT) : e instanceof PatchInvalid ? bad(e.message) : bad(refusal(e)));

export const GET = mockRoute(async (req: Request, { params }: Ctx) => {
  const { slug } = await params;
  const v = new URL(req.url).searchParams.get('version');
  const out = isSite(slug) ? siteBriefView(slug, v ? Number(v) : undefined) : view(slug, v ? Number(v) : undefined);
  return out ? ok(out) : notFound('No such project');
});

export const PATCH = mockRoute(async (req: Request, { params }: Ctx) => {
  const { slug } = await params;
  const site = isSite(slug);
  if (!site && !db().briefs[slug]) return notFound('No such project');
  const body = (await req.json().catch(() => ({}))) as { patches?: unknown; data?: unknown };
  try {
    // the API's own checks of the body, so a bad patch is the same 400 here
    const change = body.patches !== undefined ? parseBriefPatches(body.patches) : body.data !== undefined ? { data: body.data } : null;
    if (!change) return bad('Send patches or data');
    if (site) return ok(patchSiteBrief(slug, change as BriefPatch[] | { data: SiteBrief }));
    patchBrief(slug, change as BriefPatch[] | { data: Brief });
  } catch (e) {
    return refused(e);
  }
  lookAfter(slug);   // an edit that changes what the look is made from gets it made again (the API's `lookAfter`)
  return ok(view(slug));
});
