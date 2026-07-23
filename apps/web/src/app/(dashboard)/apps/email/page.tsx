/**
 * Email — interactive template module (mock seam).
 * Folder rail + message list + reading pane, with compose & reply.
 * Data via /api/mock/email.
 */

import { EmailView } from './email-view';

export default function EmailPage() {
  return (
    <div className="flex h-[calc(100vh-6rem)] flex-col px-4 py-6 sm:px-6">
      <div className="mb-4">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-faint">Apps · Mail</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Email</h1>
      </div>
      <div className="min-h-0 flex-1">
        <EmailView />
      </div>
    </div>
  );
}
