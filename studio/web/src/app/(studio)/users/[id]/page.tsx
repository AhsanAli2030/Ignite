import type { Metadata } from 'next';
import { PageHead } from '@/components/studio/frame/page-head';
import { ConnectionNote } from '@/components/studio/states/connection';
import { UserView } from '@/components/studio/account/account-view';

export const metadata: Metadata = { title: 'User' };

/** One person (admins): their profile, projects and spend, and their access. */
export default async function UserPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <>
      <PageHead />
      <ConnectionNote />
      <UserView id={id} />
    </>
  );
}
