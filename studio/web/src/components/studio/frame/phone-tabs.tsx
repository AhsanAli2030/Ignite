'use client';

import { Seg, SegItem } from '@/components/kiln/seg';
import { DetailSeg } from './detail-seg';

export type Tab = 'chat' | 'panel';

/** Below 760px the conversation and the panel are two tabs, with Simple/Technical beside them (shell.css `.s-tabs`). */
export function PhoneTabs({ tab, onTab, panel }: { tab: Tab; onTab: (t: Tab) => void; panel: string }) {
  return (
    <div className="s-tabs">
      <Seg label="Show">
        <SegItem pressed={tab === 'chat'} onClick={() => onTab('chat')}>Conversation</SegItem>
        <SegItem pressed={tab === 'panel'} onClick={() => onTab('panel')}>{panel}</SegItem>
      </Seg>
      <DetailSeg bare />
    </div>
  );
}
