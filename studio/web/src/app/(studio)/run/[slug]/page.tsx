import type { Metadata } from 'next';
import { RuntimeView } from '@/components/studio/runtime/runtime-view';

export const metadata: Metadata = { title: 'Running in your browser' };

/** A generated app or website running in this browser (components/studio/runtime). Served cross-origin isolated (next.config.ts). */
export default async function RunPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <RuntimeView slug={slug} />;
}
