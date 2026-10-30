'use client';

import { use } from 'react';
import { ProjectFrame } from '@/components/studio/shell/project-frame';

export default function ProjectLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  return <ProjectFrame slug={slug}>{children}</ProjectFrame>;
}
