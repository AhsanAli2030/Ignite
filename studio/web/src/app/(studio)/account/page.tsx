import type { Metadata } from 'next';
import { PageHead } from '@/components/studio/frame/page-head';
import { ConnectionNote } from '@/components/studio/states/connection';
import { AccountView } from '@/components/studio/account/account-view';

export const metadata: Metadata = { title: 'Your account' };

/** Your account: who you are, how you sign in, your projects and what they have spent. */
export default function AccountPage() {
  return (
    <>
      <PageHead />
      <ConnectionNote />
      <AccountView />
    </>
  );
}
