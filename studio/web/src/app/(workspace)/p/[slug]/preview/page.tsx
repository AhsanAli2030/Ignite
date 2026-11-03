'use client';

/** The Preview: the running app and a chat with Studio, side by side (components/studio/workspace). */
import { use } from 'react';
import { Workspace } from '@/components/studio/workspace/workspace';

export default function PreviewPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  return <Workspace slug={slug} />;
}
