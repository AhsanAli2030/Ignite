import { NextResponse } from 'next/server';
import { bad, notFound, ok } from '../../../../../_lib';
import { assetFile, isSite, patchAsset, removeAsset } from '@/lib/mock/studio/site/store';

type Ctx = { params: Promise<{ slug: string; key: string }> };

export async function GET(_: Request, { params }: Ctx) {
  const { slug, key } = await params;
  const f = isSite(slug) ? assetFile(slug, key) : null;
  if (!f) return notFound('No such image');
  if ('redirect' in f) return NextResponse.redirect(f.redirect);
  return new Response(new Blob([f.bytes as BlobPart]), { headers: { 'content-type': f.mime, 'cache-control': 'no-store' } });
}

export async function PATCH(req: Request, { params }: Ctx) {
  const { slug, key } = await params;
  const body = (await req.json().catch(() => ({}))) as { label?: string; alt?: string; kind?: 'logo' | 'photo' };
  if (body.kind && body.kind !== 'logo' && body.kind !== 'photo') return bad('An image is a logo or a photo');
  const a = isSite(slug) ? patchAsset(slug, key, body) : null;
  return a ? ok({ ...a, url: `/api/mock/studio/projects/${slug}/site/assets/${a.key}` }) : notFound('No such image');
}

export async function DELETE(_: Request, { params }: Ctx) {
  const { slug, key } = await params;
  return isSite(slug) && removeAsset(slug, key) ? ok({ ok: true }) : notFound('No such image');
}
