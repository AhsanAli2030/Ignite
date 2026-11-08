import { mockRoute, ok } from '../../../../_lib';
import { hasPlan, planFor, projectRow } from '@/lib/mock/studio/store';
import type { SpecModelView } from '@/lib/studio/api';

type Ctx = { params: Promise<{ slug: string }> };

/** The data part of the plan (null before a plan has passed): what the Plan view draws when no run is streaming. */
export const GET = mockRoute(async (_: Request, { params }: Ctx) => {
  const { slug } = await params;
  if (!projectRow(slug) || !hasPlan(slug)) return ok(null);
  const { model, screens, look, direction, seed } = planFor(slug)!;
  const view: SpecModelView = {
    ...model, hasFrontend: true, look, lookDirection: direction.summary, direction, screens,
    pages: screens.pages.map((p) => ({ id: p.id, title: p.title, path: p.path, roles: p.roles ?? null, surface: p.surface, param: p.path.includes('[') })),
    seed,
  };
  return ok(view);
});
