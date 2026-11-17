'use client';

import { Seg, SegItem } from '@/components/kiln/seg';
import { useWorkTabs } from '../workspace/follow-work';
import { DetailSeg } from './detail-seg';

export type Tab = 'chat' | 'panel';

/** Below 760px the conversation and the panel are two tabs, with Simple/Technical beside them (shell.css `.s-tabs`). */
export function PhoneTabs({ tab, onTab, panel }: { tab: Tab; onTab: (t: Tab) => void; panel: string }) {
  const work = useWorkTabs();   // a dot on the tab that is not showing while work goes on there (its line above the bar says what)
  return (
    <div className="s-tabs">
      <Seg label="Show">
        <SegItem pressed={tab === 'chat'} live={tab !== 'chat' && work.includes('chat')} onClick={() => onTab('chat')}>Conversation</SegItem>
        <SegItem pressed={tab === 'panel'} live={tab !== 'panel' && work.includes('panel')} onClick={() => onTab('panel')}>{panel}</SegItem>
      </Seg>
      <DetailSeg bare />
    </div>
  );
}
