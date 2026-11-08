'use client';

import { Suspense, use } from 'react';
import { WorkspaceFrame } from '@/components/studio/frame/workspace-frame';

/** A project's one workspace: `?view=brief|plan|build|app`, `&job=`, `&ask=`, `&sheet=usage` (spec §11.2). */
export default function ProjectPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  // another project is another frame: its words, its runs and its panes start fresh
  return <Suspense><WorkspaceFrame key={slug} slug={slug} /></Suspense>;
}
