'use client';

/**
 * Approve the Brief and go and watch it built: the run starts at once, so the Build tab is opened straight away, with
 * what it reads seeded first (the new Spec job, the project approved) so its lock and empty states never flash.
 */
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { keys, useApproveBrief } from '@/lib/studio/api';
import type { Job, Project } from '@/lib/mock/studio/schemas';

export function useApproveAndBuild(slug: string): { approve: () => Promise<void>; pending: boolean } {
  const router = useRouter();
  const qc = useQueryClient();
  const mutation = useApproveBrief(slug);
  const approve = async () => {
    try {
      const r = await mutation.mutateAsync();
      qc.setQueryData<Job[]>(keys.jobs(slug), (old) => [r.job, ...(old ?? []).filter((j) => j.id !== r.job.id)]);
      qc.setQueryData<Project>(keys.project(slug), (p) => (p ? { ...p, briefApproved: true, status: 'SPECCING' } : p));
      router.push(`/p/${slug}/spec`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'The brief couldn’t be approved');
    }
  };
  return { approve, pending: mutation.isPending };
}
