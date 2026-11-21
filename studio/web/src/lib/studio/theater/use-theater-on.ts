'use client';

/**
 * Whether the Build tab shows the theater: an app whose Brief was approved and built in one run, on the Build tab,
 * unless the person asked for the details (`?view=details`). The page and the project's frame both ask, so the frame
 * can give the stage the whole width.
 */
import { usePathname, useSearchParams } from 'next/navigation';
import { useJobs, useProject } from '@/lib/studio/api';
import { oneRunOf } from '@/lib/studio/one-run';

export function useTheaterOn(slug: string): boolean {
  const path = usePathname();
  const q = useSearchParams();
  const { data: p } = useProject(slug);
  const { data: jobs } = useJobs(slug);
  if (!p || p.kind === 'SITE' || !path.endsWith('/spec')) return false;
  if (q.get('view') === 'details' || q.get('theater') === 'debug') return false;
  return oneRunOf(jobs?.find((j) => j.kind === 'SPEC'), jobs).on;
}
