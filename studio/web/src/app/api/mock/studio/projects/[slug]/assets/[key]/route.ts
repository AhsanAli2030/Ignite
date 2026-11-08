import { NextResponse } from 'next/server';
import { mockRoute, notFound, ok, refused } from '../../../../_lib';
import { assetsOf } from '@/lib/mock/studio/asset-routes';
import { isRefusal, patchAsset, removeAsset } from '@/lib/mock/studio/assets';

type Ctx = { params: Promise<{ slug: string; key: string }> };

export const GET = mockRoute(async (_: Request, { params }: Ctx) => {
  const { slug, key } = await params;
  const f = assetsOf(slug)?.file(key);
  if (!f) return notFound('No such image');
  if ('redirect' in f) return NextResponse.redirect(f.redirect);
  // as the API serves it (projects.controller.ts): an SVG can't run anything here, and the browser takes it for what its bytes say
  return new Response(new Blob([f.bytes as BlobPart]), { headers: {
    'content-type': f.mime, 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox", 'x-content-type-options': 'nosniff', 'cache-control': 'private, no-cache',
  } });
});

export const PATCH = mockRoute(async (req: Request, { params }: Ctx) => {
  const { slug, key } = await params;
  const held = assetsOf(slug);
  if (!held) return notFound('No such image');
  const r = patchAsset(held.bag, slug, key, (await req.json().catch(() => ({}))) as { label?: string; alt?: string; kind?: 'logo' | 'photo' });
  if (isRefusal(r)) return refused(r);
  held.touch();
  return ok(r);
});

/** 409 when a page, the plan or the look still shows the image. */
export const DELETE = mockRoute(async (_: Request, { params }: Ctx) => {
  const { slug, key } = await params;
  const held = assetsOf(slug);
  if (!held) return notFound('No such image');
  const r = removeAsset(held.bag, slug, key, held.blocked);
  if (isRefusal(r)) return refused(r);
  held.touch();
  return ok(r);
});
