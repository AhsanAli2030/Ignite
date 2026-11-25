'use client';

import { Suspense, use } from 'react';
import { WorkspaceFrame } from '@/components/studio/frame/workspace-frame';

/** A project's one workspace: `?view=brief|build|app` (an old `plan` opens Build), `&job=`, `&ask=`, `&sheet=usage|brief` (spec §11.2; `brief`: an app's brief open in its drawer, and alone it means the Brief view). */
export default function ProjectPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  // another project is another frame: its words, its runs and its panes start fresh
  return <Suspense><WorkspaceFrame key={slug} slug={slug} /></Suspense>;
}
