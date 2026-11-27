'use client';

import { Seg, SegItem } from '@/components/kiln/seg';
import { useWorkTabs } from '../workspace/follow-work';
import { DetailSeg } from './detail-seg';

export type Tab = 'chat' | 'panel';

/** Below 760px the conversation and the panel are two tabs, with Simple/Technical beside them (shell.css `.s-tabs`). */
export function PhoneTabs({ tab, onTab, panel, only }: { tab: Tab; onTab: (t: Tab) => void; panel: string; /** The view shows no conversation (Build): no tabs, only Simple/Technical. */ only?: boolean }) {
  const work = useWorkTabs();   // a dot on the tab that is not showing while work goes on there (its line above the bar says what)
  const chat = tab !== 'chat' && work.includes('chat'), pane = tab !== 'panel' && work.includes('panel');
  return (
    <div className="s-tabs">
      {only ? <span /> : (
        <Seg label="Show">
          <SegItem pressed={tab === 'chat'} live={chat} aria-label={chat ? 'Conversation, work is going on here' : undefined} onClick={() => onTab('chat')}>Conversation</SegItem>
          <SegItem pressed={tab === 'panel'} live={pane} aria-label={pane ? `${panel}, work is going on here` : undefined} onClick={() => onTab('panel')}>{panel}</SegItem>
        </Seg>
      )}
      <DetailSeg bare />
    </div>
  );
}
