'use client';

import { useRouter } from 'next/navigation';
import { Icon } from '@/components/kiln/icon';
import { Seg, SegItem } from '@/components/kiln/seg';
import { tip } from '@/components/kiln/tooltip-attrs';
import { liveView, viewLabel, viewLocks, VIEWS } from '@/lib/studio/views';
import { AccountMenu } from './account-menu';
import { DetailSeg } from './detail-seg';
import { LayoutMenu } from './layout-menu';
import { ProjectSwitcher } from './project-switcher';
import { Versions } from './versions';
import { useWorkspace } from './workspace-frame';

/**
 * Kiln TopBar (shell.js `topbar()`): All projects, the project switcher and, while the app runs, its Versions; the views, centred, locked ones with their reason
 * and an ember dot where Studio works; Search, Simple/Technical, Layout and the account.
 */
export function TopBar({ onSearch }: { onSearch: () => void }) {
  const { project: p, slug, view, setView, toggleSwap } = useWorkspace();
  const router = useRouter();
  const locks = p ? viewLocks(p) : {};
  const live = p ? liveView(p) : null;
  return (
    <header className="k-topbar k-topbar--phone">
      <div className="k-topbar__left">
        <button type="button" className="k-iconbtn" aria-label="All projects" {...tip('All projects')} onClick={() => router.push('/')}>
          <Icon name="caret-left" />
        </button>
        <ProjectSwitcher slug={slug} />
        {p && (p.status === 'LIVE' || p.status === 'STOPPED') && <Versions />}   {/* an app's and a website's: every build and change, to go back to */}
      </div>
      <Seg label="View">
        {VIEWS.map((v) => (
          <SegItem key={v} pressed={v === view} locked={locks[v]} live={live === v} onClick={() => v !== view && setView(v)}>
            {viewLabel(p ?? { kind: 'APP' }, v)}
          </SegItem>
        ))}
      </Seg>
      <div className="k-topbar__right">
        <button type="button" className="k-iconbtn" aria-label="Search" {...tip('Search', '⌘K')} onClick={onSearch}>
          <Icon name="magnifying-glass" />
        </button>
        <DetailSeg className="k-topbar__detail" />
        <LayoutMenu onSwap={toggleSwap} without={view === 'build' ? 'chat' : undefined} />
        <AccountMenu workspace={{ onSearch, onSwap: toggleSwap }} />
      </div>
    </header>
  );
}
