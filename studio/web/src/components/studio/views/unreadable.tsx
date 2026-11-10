import { Notice, NoticeSlot } from '@/components/kiln/notice';
import './unreadable.css';

/**
 * A website's plan did not read (an event that doesn't fit it): one sentence over the map, which shows the brief's pages meanwhile
 * (the last good thing stays visible). It unfolds when it arrives, as Kiln's NoticeSlot does.
 */
export function Unreadable({ open }: { open: boolean }) {
  return (
    <div className="s-unread">
      <NoticeSlot open={open}><Notice kind="warning" className="s-unread__notice">The plan didn’t read, so the map shows the brief’s pages.</Notice></NoticeSlot>
    </div>
  );
}
