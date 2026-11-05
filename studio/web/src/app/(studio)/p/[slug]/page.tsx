'use client';

import { Suspense, use } from 'react';
import { WorkspaceFrame } from '@/components/studio/frame/workspace-frame';

/** A project's one workspace: `?view=brief|plan|build|app`, `&job=`, `&ask=`, `&sheet=usage` (spec §11.2). */
export default function ProjectPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  return <Suspense><WorkspaceFrame slug={slug} /></Suspense>;
}
