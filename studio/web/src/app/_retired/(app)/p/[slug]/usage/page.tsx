'use client';

import { use } from 'react';
import { EmptyNote, Ghost } from '@/components/studio/primitives';
import { UsageBoard } from '@/components/studio/usage/usage-view';
import { useProject, useUsage } from '@/lib/studio/api';

export default function UsagePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const { data, isLoading, error } = useUsage(slug);
  const { data: project } = useProject(slug);

  if (isLoading) {
    return (
      <div className="space-y-8">
        <Ghost className="h-16 w-56" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Ghost key={i} className="h-24" />)}</div>
        <Ghost className="h-7 w-full" />
      </div>
    );
  }
  if (error || !data) return <EmptyNote title="Usage couldn’t be loaded.">Check that the Studio API is running, then reload the page.</EmptyNote>;
  if (!data.entries.length) {
    return (
      <EmptyNote title="Nothing spent yet.">
        Every model call is counted here from the interview’s first answer on — tokens in and out, and what they would cost on the Anthropic API.
      </EmptyNote>
    );
  }
  return <UsageBoard u={data} site={project?.kind === 'SITE'} />;
}
