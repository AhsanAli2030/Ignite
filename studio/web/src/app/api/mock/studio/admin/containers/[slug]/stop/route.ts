import { mockRoute, ok, sleep } from '../../../../_lib';
import { containers, projectRow } from '@/lib/mock/studio/store';
import { siteRow } from '@/lib/mock/studio/site/store';

type Ctx = { params: Promise<{ slug: string }> };

/** Like studio/api admin `containers/:slug/stop`: the preview goes (the project is asleep until opened), and the list that is left comes back. */
export const POST = mockRoute(async (_: Request, { params }: Ctx) => {
  const { slug } = await params;
  await sleep(500);
  const row = projectRow(slug), site = siteRow(slug);
  if (row) row.previewAwake = false;
  if (site) site.awake = false;
  return ok(containers());
});
