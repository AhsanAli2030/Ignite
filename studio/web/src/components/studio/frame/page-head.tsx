'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Icon } from '@/components/kiln/icon';
import { tip } from '@/components/kiln/tooltip-attrs';
import { useDetailShortcut } from '@/lib/studio/detail';
import { AccountMenu } from './account-menu';
import { DetailSeg } from './detail-seg';
import './frame.css';

/** The slim head of Home and Settings (home-page.js `head()`): the wordmark; Simple/Technical and the account. */
export function PageHead() {
  const path = usePathname();
  const router = useRouter();
  useDetailShortcut();
  return (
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
        <DetailSeg className="k-topbar__detail" />
        <AccountMenu />
      </div>
    </header>
  );
}
