import { bad, mockRoute, notFound, ok, refused } from '../../../_lib';
import { assetsOf } from '@/lib/mock/studio/asset-routes';
import { addAsset, isRefusal, listOf } from '@/lib/mock/studio/assets';

type Ctx = { params: Promise<{ slug: string }> };

/** The project's images, for an app and a website alike. */
export const GET = mockRoute(async (_: Request, { params }: Ctx) => {
  const { slug } = await params;
  const held = assetsOf(slug);
  return held ? ok(listOf(held.bag, slug)) : notFound('No such project');
});

/** Uploads an image (multipart: file, kind, label, alt). */
export const POST = mockRoute(async (req: Request, { params }: Ctx) => {
  const { slug } = await params;
  const held = assetsOf(slug);
  if (!held) return notFound('No such project');
  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!form || !(file instanceof File)) return bad('Choose an image to upload');
  const kind = form.get('kind') === 'logo' ? 'logo' : 'photo';
  const r = addAsset(held.bag, slug, { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) }, { kind, label: String(form.get('label') ?? ''), alt: String(form.get('alt') ?? '') }, held.kind);
  if (isRefusal(r)) return refused(r);
  held.touch();
  return ok(r, 201);
});
