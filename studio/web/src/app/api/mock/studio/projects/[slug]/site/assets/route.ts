import { bad, notFound, ok } from '../../../../_lib';
import { addAsset, isSite } from '@/lib/mock/studio/site/store';

type Ctx = { params: Promise<{ slug: string }> };

/** Uploads a logo or photo (multipart: file, kind, label, alt). */
export async function POST(req: Request, { params }: Ctx) {
  const { slug } = await params;
  if (!isSite(slug)) return notFound('Not a website');
  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!form || !(file instanceof File)) return bad('Choose an image to upload');
  const kind = form.get('kind') === 'logo' ? 'logo' : 'photo';
  const r = addAsset(slug, { name: file.name, type: file.type, bytes: new Uint8Array(await file.arrayBuffer()) }, { kind, label: String(form.get('label') ?? ''), alt: String(form.get('alt') ?? '') });
  return typeof r === 'string' ? bad(r) : ok({ ...r, url: `/api/mock/studio/projects/${slug}/site/assets/${r.key}` }, 201);
}
