import type { Metadata } from 'next';
import { PageHead } from '@/components/studio/frame/page-head';
import { ConnectionNote } from '@/components/studio/states/connection';
import { UsersView } from '@/components/studio/account/users-view';

export const metadata: Metadata = { title: 'Users' };

/** Users (admins): everyone who uses Studio. */
export default function UsersPage() {
  return (
    <>
      <PageHead />
      <ConnectionNote />
      <UsersView />
    </>
  );
}
