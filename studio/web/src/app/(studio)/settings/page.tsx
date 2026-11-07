import type { Metadata } from 'next';
import { PageHead } from '@/components/studio/frame/page-head';
import { SettingsView } from '@/components/studio/settings/settings-view';

export const metadata: Metadata = { title: 'Settings' };

/** Settings (settings.html; spec §11.2): the page head, then the admin's settings. Admins reach it from Home's account menu. */
export default function SettingsPage() {
  return (
    <>
      <PageHead />
      <SettingsView />
    </>
  );
}
