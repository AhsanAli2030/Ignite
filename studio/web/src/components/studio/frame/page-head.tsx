'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Icon } from '@/components/kiln/icon';
import { tip } from '@/components/kiln/tooltip-attrs';
import { useDetailShortcut } from '@/lib/studio/detail';
import { AccountMenu } from './account-menu';
import { PageCommandMenu } from './command-menu';
import { DetailSeg } from './detail-seg';
import './frame.css';

/** The slim head of Home and Settings (home-page.js `head()`): the wordmark; Search (⌘K, the page's command menu), Simple/Technical and the account. */
export function PageHead() {
  const path = usePathname();
  const router = useRouter();
  useDetailShortcut();
  const [cmdk, setCmdk] = useState(false);
  // ⌘K opens the command menu, as in a workspace (workspace-frame.tsx)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); setCmdk((o) => !o); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
  return (
    <>
    <header className="k-topbar k-topbar--phone s-page-head">
      <div className="k-topbar__left">
        {path !== '/' && (
          <button type="button" className="k-iconbtn" aria-label="Home" {...tip('Home')} onClick={() => router.push('/')}>
            <Icon name="caret-left" />
          </button>
        )}
        <Link className="s-wordmark" href="/">Studio</Link>
      </div>
      <span />
      <div className="k-topbar__right">
        <button type="button" className="k-iconbtn" aria-label="Search" {...tip('Search', '⌘K')} onClick={() => setCmdk(true)}>
          <Icon name="magnifying-glass" />
        </button>
        <DetailSeg className="k-topbar__detail" />
        <AccountMenu onSearch={() => setCmdk(true)} />
      </div>
    </header>
    <PageCommandMenu open={cmdk} onClose={() => setCmdk(false)} />
    </>
  );
}
