import { bad, mockRoute, notFound, ok } from '../../../../_lib';
import { anotherLook, projectRow } from '@/lib/mock/studio/store';
import { isSite } from '@/lib/mock/studio/site/store';

type Ctx = { params: Promise<{ slug: string }> };

/** "Try another look" before the brief is approved: a LOOK job marked as another, which puts a look with another palette in the brief when it ends (the API's `POST :slug/brief/look`). A website's design is not made in the prototype. */
export const POST = mockRoute(async (_: Request, { params }: Ctx) => {
  const { slug } = await params;
  if (isSite(slug)) return bad('There is no design to change yet');
  if (!projectRow(slug)) return notFound('No such project');
  const r = anotherLook(slug);
  return typeof r === 'string' ? bad(r) : ok(r);
});
