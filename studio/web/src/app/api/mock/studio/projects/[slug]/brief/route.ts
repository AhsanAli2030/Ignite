import { PatchConflict, PatchInvalid, REMOVE_CONFLICT, coverage, lint, parseBriefPatches, refusal, type Brief, type BriefPatch } from 'studio-shared';
import { bad, conflict, mockRoute, notFound, ok } from '../../../_lib';
import { db, lookAfter, patchBrief } from '@/lib/mock/studio/store';
import { isSite, patchSiteBrief, siteBriefView, siteLookAfter } from '@/lib/mock/studio/site/store';
import type { SiteBrief } from 'studio-shared';

type Ctx = { params: Promise<{ slug: string }> };

/**
 * An app's brief as the API answers it (`briefView`): a version, its coverage in detail and its lint. `left` (the questions the interview has left) is always null for
 * an app: its interview reads the description and asks at most two rounds, whose questions are on their messages. A website's view still counts them (site/store.ts).
 */
const view = (slug: string, version?: number) => {
  const all = db().briefs[slug];
  if (!all) return null;
  const cur = version ? all.find((v) => v.version === version) ?? all[all.length - 1] : all[all.length - 1];
  return { ...cur, detail: coverage(cur.data), lint: lint(cur.data), left: null, versions: all.map((v) => ({ version: v.version, coverage: v.coverage, approvedAt: v.approvedAt, createdAt: v.createdAt })) };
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
    if (site) {
      const out = patchSiteBrief(slug, change as BriefPatch[] | { data: SiteBrief });
      siteLookAfter(slug);   // a website's design is made again when the edit changed what it is made from
      return ok(out);
    }
    patchBrief(slug, change as BriefPatch[] | { data: Brief });
  } catch (e) {
    return refused(e);
  }
  lookAfter(slug);   // an edit that changes what the look is made from gets it made again (the API's `lookAfter`)
  return ok(view(slug));
});
