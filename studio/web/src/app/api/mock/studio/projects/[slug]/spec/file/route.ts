import { SPEC_FILE_ABSENT } from 'studio-shared';
import { bad, mockRoute, notFound, ok } from '../../../../_lib';
import { db, specAt } from '@/lib/mock/studio/store';
import { specFile } from '@/lib/mock/studio/spec';

type Ctx = { params: Promise<{ slug: string }> };

/** One file of a version (`?version=N`, else the latest), as the API answers: the same 404 sentences. */
export const GET = mockRoute(async (req: Request, { params }: Ctx) => {
  const { slug } = await params;
  const q = new URL(req.url).searchParams;
  const p = q.get('path');
  if (!p) return bad('Which file?');
  if (!db().briefs[slug]) return notFound('No such project');
  const at = specAt(slug, q.get('version'));
  if ('status' in at) return at.status === 400 ? bad(at.message) : notFound(at.message);
  if (!at.versions.length && !at.current) return notFound('No spec yet');
  const content = specFile(slug, at.folder.files, p);
  return content === null ? notFound(SPEC_FILE_ABSENT) : ok({ path: p, version: at.version, content });
});
